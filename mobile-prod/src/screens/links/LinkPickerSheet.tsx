/**
 * Выбор записи для связи: поле поиска и список дел, фильмов, хотелок и заметок (другого типа, ещё не связанных).
 * Отдельный экран поверх (Modal): список сжимается над клавиатурой
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { LINK_LIMIT, type LinkFilter, type LinkRow } from '@/adapters/links';
import { fonts, Icon, IconButton, SectionBox, size as S, space, Tabs, type as T, useTheme } from '@/ui';
import { SearchField } from './Found';
import { LinkRowView } from './LinkRowView';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type LinkPickerSheetProps = {
  visible: boolean;
  query: string;
  rows: readonly LinkRow[];
  topInset?: number;
  bottomInset?: number;
  onQuery: (q: string) => void;
  onPick: (row: LinkRow) => void;
  onClose: () => void;
  /** Исходная запись: название в шапке; её тип в фильтрах не показываем */
  selfTitle?: string;
  selfKind?: string;
  selfType?: LinkFilter;
  filter?: LinkFilter;
  /** Нет — фильтры не показываем */
  onFilter?: (f: LinkFilter) => void;
};

const FILTERS: { key: LinkFilter; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'task', label: 'Дела' },
  { key: 'note', label: 'Заметки' },
  { key: 'wish', label: 'Хочу' },
  { key: 'watch', label: 'Смотреть' },
];

const GROUPS = [
  { match: undefined, title: 'В названии' },
  { match: 'body', title: 'В описании' },
  { match: 'meta', title: 'В подписи' },
] as const;

export const LinkPickerSheet = memo(function LinkPickerSheet({ visible, query, rows, topInset = 0, bottomInset = 0, onQuery, onPick, onClose, selfTitle, selfKind, selfType, filter = 'all', onFilter }: LinkPickerSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const list = useRef<ScrollView>(null);
  // Новый запрос или фильтр — список с начала
  useEffect(() => {
    list.current?.scrollTo({ y: 0, animated: false });
  }, [query, filter]);
  const search = query.trim();
  const groups = search
    ? GROUPS.map((g) => ({ title: g.title, rows: rows.filter((r) => r.match === g.match) })).filter((g) => g.rows.length)
    : [{ title: '', rows }];
  const section = filter === 'all' ? '' : ` в разделе «${FILTERS.find((f) => f.key === filter)?.label}»`;
  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.fill, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View accessibilityViewIsModal style={[styles.page, { paddingTop: topInset }]}>
          <View style={styles.bar}>
            <IconButton icon="back" accessibilityLabel="Назад" onPress={onClose} iconSize={S.iconSmall} />
            <View style={styles.names}>
              {selfTitle ? <Text numberOfLines={1} style={[styles.self, { color: c.muted }]}>{[selfKind, selfTitle].filter(Boolean).join(': ')}</Text> : null}
              <Text accessibilityRole="header" numberOfLines={1} style={[T.innerTitle, { color: c.text }]}>Связать с записью</Text>
            </View>
          </View>
          <SearchField value={query} onChange={onQuery} placeholder="Название или описание" label="Поиск записи" />
          {onFilter ? <Tabs items={FILTERS.filter((f) => f.key !== selfType)} value={filter} onChange={onFilter} /> : null}
          <ScrollView ref={list} keyboardShouldPersistTaps="handled" style={styles.fill} contentContainerStyle={[styles.list, { paddingBottom: bottomInset + 16 }]}>
            {rows.length ? groups.map((g) => (
              <SectionBox key={g.title} title={g.title || 'Записи'} count={String(g.rows.length)}>
                {g.rows.map((r, i) => (
                  <LinkRowView key={r.key} row={r} first={i === 0} pressLabel="Связать с" onPress={() => onPick(r)}
                    right={<Pressable accessible={false} importantForAccessibility="no" tabIndex={-1} onPress={() => onPick(r)} style={styles.add}><Icon name="plus" size={16} color={c.text} /></Pressable>} />
                ))}
              </SectionBox>
            )) : null}
            {!rows.length || rows.length >= LINK_LIMIT ? (
              <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: c.muted }]}>
                {rows.length ? `Показано ${rows.length}, уточните поиск` : search ? `По запросу «${search}»${section} ничего не найдено` : `Нет записей для связи${section}`}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  fill: { flex: 1 },
  page: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: space.side, gap: px(spacing[10]) },
  bar: { marginTop: S.innerTop, marginBottom: px(spacing[4]), minHeight: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  names: { flex: 1, minWidth: 0, gap: spacing[1] },
  self: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 },
  list: { gap: px(spacing[14]) },
  add: { width: hit(controlSize[44]), minHeight: hit(controlSize[44]), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  empty: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, paddingVertical: px(spacing[6]) },
}));
