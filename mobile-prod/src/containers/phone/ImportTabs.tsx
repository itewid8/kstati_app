import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { phoneRoutes } from '@/containers/calendar/usePhone';
import { NoteImportContainer } from '@/containers/notes/NoteImportContainer';
import { PhoneImportContainer } from '@/containers/phone/PhoneImportContainer';
import { useStore } from '@/lib/store';
import { size as S, type as T, useTheme } from '@/ui';
import { spacing, radius } from '@/ui/tokens';

type ImportTab = 'events' | 'notes';
const TABS: { key: ImportTab; label: string; hint: string }[] = [
  { key: 'events', label: 'События', hint: 'События из календаря телефона' },
  { key: 'notes', label: 'Заметки', hint: 'Заметки из файлов и других приложений' },
];

/** Единый «Импорт»: таб монтируется при первом открытии, дальше скрывается без потери формы */
export function ImportTabs({ initial = 'events' }: { initial?: ImportTab }) {
  const { c } = useTheme();
  const [tab, setTab] = useState<ImportTab>(initial);
  const [opened, setOpened] = useState({ events: initial === 'events', notes: initial === 'notes' });

  const select = (key: ImportTab) => {
    setOpened((cur) => (cur[key] ? cur : { ...cur, [key]: true }));
    setTab(key);
  };
  // Системный «назад» и жест: убираем только тот пакет, с которым экран открыли
  useEffect(() => {
    const incoming = useStore.getState().noteInbox;
    return () => {
      const { noteInbox, setNoteInbox } = useStore.getState();
      if (incoming && incoming.notes.length > 1 && noteInbox === incoming) setNoteInbox(null);
    };
  }, []);
  const goBack = () => {
    const { noteInbox, setNoteInbox } = useStore.getState();
    if (noteInbox && noteInbox.notes.length > 1) setNoteInbox(null);
    if (router.canGoBack()) router.back();
    else if (initial === 'notes') router.replace('/ideas');
    else router.replace(phoneRoutes.calendars());
  };
  const tabs = (
    <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: c.border, backgroundColor: c.panel }]}>
      {TABS.map((t, i) => {
        const on = t.key === tab;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.hint}
            onPress={() => select(t.key)}
            style={[styles.tab, i > 0 && { borderLeftWidth: S.border, borderLeftColor: c.border }, on && { backgroundColor: c.text }]}
          >
            <Text style={[on ? T.tabActive : T.tab, { color: on ? c.bg : c.text }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      {opened.events ? (
        <View style={tab === 'events' ? styles.flex : styles.hidden}>
          <PhoneImportContainer tabs={tabs} onBack={goBack} />
        </View>
      ) : null}
      {opened.notes ? (
        <View style={tab === 'notes' ? styles.flex : styles.hidden}>
          <NoteImportContainer tabs={tabs} onBack={goBack} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  tabs: { marginTop: spacing[12], flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border},
  tab: { flex: 1, height: 37, alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
});
