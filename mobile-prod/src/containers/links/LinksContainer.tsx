/**
 * Блок «Связи» для записи self: связанное, убрать связь, связать с другой записью (окно выбора с поиском).
 * Новой записи (ещё не сохранена) блока нет
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { LINK_LIMIT, describeRef, linkCandidates, linkRows, type LinkData, type LinkFilter, type LinkRow } from '@/adapters/links';
import { useStore } from '@/lib/store';
import type { LinkRef } from '@/lib/types';
import { LinkPickerSheet, LinksSection } from '@/screens/links';
import { fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { useClock, useInsets } from '../common';
import { openRef } from './open';

const styles = StyleSheet.create({
  compact: { minHeight: 44, justifyContent: 'center' },
  compactRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  compactLabel: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19 },
  disabled: { opacity: 0.4 },
});

/** Что нужно блоку из хранилища — те же ссылки на списки, лишних перерисовок нет */
export function useLinkData(): LinkData {
  return useStore(
    useShallow((s) => ({ tasks: s.tasks, watch: s.watch, wishes: s.wishes, topics: s.topics, ideas: s.ideas, links: s.links, users: s.users, meId: s.me?.id ?? '' })),
  );
}

/** compact — вместо блока одна кнопка «Связать с записью»; disabled действует только на неё */
type Props = { self: LinkRef; style?: StyleProp<ViewStyle>; compact?: boolean; disabled?: boolean };

export function LinksContainer({ self, style, compact = false, disabled = false }: Props) {
  const { c } = useTheme();
  const data = useLinkData();
  const clock = useClock();
  const insets = useInsets();
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LinkFilter>('all');
  const rows = useMemo(() => linkRows(self, data), [self, data]);
  const selfTitle = useMemo(() => describeRef(self, data)?.title, [self, data]);
  const candidates = useMemo(
    () => (picking ? linkCandidates(self, data, query, clock.today, LINK_LIMIT, filter) : []),
    [picking, self, data, query, clock.today, filter],
  );

  const onUnlink = useCallback((r: LinkRow) => r.linkId && useStore.getState().unlink(r.linkId), []);
  const onOpen = useCallback((r: LinkRow) => openRef(r.ref), []);
  const onAdd = useCallback(() => {
    setQuery('');
    setFilter('all');
    setPicking(true);
  }, []);
  const onPick = useCallback(
    (r: LinkRow) => {
      useStore.getState().linkItems(self, r.ref);
      setPicking(false);
    },
    [self],
  );
  const onClose = useCallback(() => setPicking(false), []);

  // Android «назад» поверх шторки дела: сначала закрыть выбор записи, а не саму шторку
  useEffect(() => {
    if (!compact || !picking) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPicking(false);
      return true;
    });
    return () => sub.remove();
  }, [compact, picking]);

  return (
    <>
      {compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onAdd}
          style={[styles.compact, disabled && styles.disabled, style]}
        >
          <View style={styles.compactRow}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path
                d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
                stroke={c.accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            <Text style={[styles.compactLabel, { color: c.accent }]}>Связать с записью</Text>
          </View>
        </Pressable>
      ) : (
        <LinksSection rows={rows} onOpen={onOpen} onUnlink={onUnlink} onAdd={onAdd} style={style} />
      )}
      <LinkPickerSheet
        visible={picking}
        selfTitle={selfTitle}
        selfType={self.type}
        query={query}
        filter={filter}
        rows={candidates}
        bottomInset={insets.bottom}
        onQuery={setQuery}
        onFilter={setFilter}
        onPick={onPick}
        onClose={onClose}
      />
    </>
  );
}
