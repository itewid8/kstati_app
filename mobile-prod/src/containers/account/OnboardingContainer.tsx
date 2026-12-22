import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { router } from 'expo-router';
import { syncNow } from '@/lib/sync';
import { DEMO, useStore } from '@/lib/store';
import { BottomNav, fonts, useTheme } from '@/ui';
import { resetTo, signedInOnly, useChrome, useInsets } from '../common';
import { accountRoutes } from './routes';

const create = () => router.push(accountRoutes.createGroup('onboarding'));
const join = () => router.push(accountRoutes.joinGroup('onboarding'));

type S = ReturnType<typeof useStore.getState>;
const pendingEdits = (s: S) => s.outbox.length > 0 || s.quarantine.length > 0;
const noData = (s: S) =>
  !Object.keys(s.revs.groups).length && !Object.keys(s.revs.owners).length &&
  [s.tasks, s.groups, s.wishes, s.watch, s.ideas, s.topics, s.outbox].every((items) => items.length === 0);

export const offlineFirstLoad = (s: S) => !DEMO && s.net === 'offline' && noData(s);

/**
 * Ошибка первой загрузки без связи (повторить / выйти). Первый выбор группы теперь внутри «Домой»:
 * без ошибки — и как только записи или группы появились — уходим на /home
 */
export const OnboardingContainer = signedInOnly(function Onboarding() {
  const insets = useInsets();
  const { c } = useTheme();
  const session = useStore((s) => s.session);
  const offlineEmpty = useStore(offlineFirstLoad);
  const canLogout = useStore((s) => !pendingEdits(s));
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!offlineEmpty) resetTo('/home');
  }, [offlineEmpty]);

  if (offlineEmpty) {
    const retry = async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try { await syncNow(); } finally {
        busyRef.current = false;
        if (useStore.getState().session === session) setBusy(false);
      }
    };
    const logout = () => {
      const s = useStore.getState();
      if (s.session !== session || pendingEdits(s)) return;
      s.logout();
      resetTo('/login');
    };
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Text style={{ color: c.text }}>Не удалось загрузить записи</Text>
        <Pressable accessibilityRole="button" onPress={retry} disabled={busy} style={{ padding: 12, opacity: busy ? 0.5 : 1 }}>
          <Text style={{ color: c.text }}>Повторить</Text>
        </Pressable>
        {canLogout && (
          <Pressable accessibilityRole="button" onPress={logout} style={{ padding: 12 }}>
            <Text style={{ color: c.text }}>Выйти</Text>
          </Pressable>
        )}
      </View>
    );
  }
  return null;
});

type GateTab = 'tasks' | 'watch';

const GATE_TEXT: Record<GateTab, { title: string; text: string }> = {
  tasks: {
    title: 'Дела',
    text: 'Дела живут в группе. Создайте свою или вступите по коду от близких — тогда дела можно будет добавлять через «+» и голосом.',
  },
  watch: {
    title: 'Смотреть',
    text: 'Фильмы и сериалы — общий список группы. Создайте свою или вступите по коду от близких, чтобы собирать, что посмотреть вместе.',
  },
};

/** «+» без группы: добавлять некуда — сначала группа */
const openGroupMenu = () =>
  useStore.getState().setMenu({
    title: 'Сначала нужна группа',
    actions: [
      { label: 'Создать группу', onPress: create },
      { label: 'Войти по коду', onPress: join },
    ],
  });

const gateBtn = { flex: 1, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 } as const;

const GroupGateView = signedInOnly(function GroupGateView({ tab }: { tab: GateTab }) {
  const insets = useInsets();
  const { c } = useTheme();
  const { onNavigate, onRec } = useChrome(tab);
  const t = GATE_TEXT[tab];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: insets.top + 17, paddingHorizontal: 17, gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.sans600, fontSize: 30, color: c.text }}>
          {t.title}
        </Text>
        <Text style={{ fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, color: c.muted }}>{t.text}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={create}
            style={({ pressed }) => [gateBtn, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text numberOfLines={1} style={{ fontFamily: fonts.sans600, fontSize: 15, color: c.bg }}>
              Создать группу
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={join}
            style={({ pressed }) => [gateBtn, { backgroundColor: c.accentSoft, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text numberOfLines={1} style={{ fontFamily: fonts.sans600, fontSize: 15, color: c.accent }}>
              Войти по коду
            </Text>
          </Pressable>
        </View>
      </View>
      <BottomNav
        active={tab}
        onSelect={onNavigate}
        onRec={onRec}
        onAdd={openGroupMenu}
        style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom }}
      />
    </View>
  );
});

/** «Дела» / «Смотреть» без группы: объяснение, создать / вступить и рабочая нижняя панель */
export function GroupGate({ tab }: { tab: GateTab }) {
  return <GroupGateView tab={tab} />;
}
