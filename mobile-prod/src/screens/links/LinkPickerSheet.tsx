/**
 * Выбор записи для связи: поле поиска и список дел, фильмов, хотелок и заметок (другого типа, ещё не связанных).
 * Отдельный экран поверх (Modal): список сжимается над клавиатурой
 */
import { createDensityStyles } from '@/ui/density';
import { Fragment, memo, useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { LINK_LIMIT, type LinkFilter, type LinkRow } from '@/adapters/links';
import { Icon, fonts, useTheme } from '@/ui';
import { FindTabs, FoundHead, SearchField } from './Found';
import { LinkRowView } from './LinkRowView';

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

const FILTERS: readonly { id: LinkFilter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'task', label: 'Дела' },
  { id: 'note', label: 'Заметки' },
  { id: 'wish', label: 'Хочу' },
  { id: 'watch', label: 'Смотреть' },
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
  const section = filter === 'all' ? '' : ` в разделе «${FILTERS.find((f) => f.id === filter)?.label}»`;
  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.fill, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View accessibilityViewIsModal style={[styles.page, { paddingTop: topInset }]}>
          <View style={styles.bar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onClose} style={styles.back}>
              <Icon name="back" size={23} color={c.text} />
            </Pressable>
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: c.text }]}>Связать с записью</Text>
          </View>
          {selfTitle ? (
            <View style={[styles.self, { backgroundColor: c.alt }]}>
              <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
                <Path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke={c.muted} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
              <View style={styles.selfText}>
                {selfKind ? <Text style={[styles.meta, { color: c.muted }]}>{selfKind}</Text> : null}
                <Text numberOfLines={2} style={[styles.selfTitle, { color: c.text }]}>{selfTitle}</Text>
              </View>
            </View>
          ) : null}
          <SearchField value={query} onChange={onQuery} placeholder="Название или описание" label="Поиск записи" />
          {onFilter ? <FindTabs items={FILTERS.filter((f) => f.id !== selfType)} value={filter} onChange={onFilter} /> : null}
          <ScrollView ref={list} keyboardShouldPersistTaps="handled" style={styles.fill} contentContainerStyle={{ paddingBottom: bottomInset + 16 }}>
            {rows.length ? (
              <>
                {groups.map((g) => (
                  <Fragment key={g.title}>
                    {g.title ? <FoundHead title={g.title} extra={String(g.rows.length)} /> : null}
                    {g.rows.map((r) => (
                      <LinkRowView key={r.key} row={r} pressLabel="Связать с" onPress={() => onPick(r)}
                        right={<Pressable accessible={false} importantForAccessibility="no" tabIndex={-1} onPress={() => onPick(r)} style={styles.add}><Icon name="plus" size={18} color={c.accent} /></Pressable>} />
                    ))}
                  </Fragment>
                ))}
                {rows.length >= LINK_LIMIT ? (
                  <Text style={[styles.empty, { color: c.muted }]}>{`Показано: ${rows.length}. Если нужной записи нет, уточните поиск.`}</Text>
                ) : null}
              </>
            ) : (
              <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: c.muted }]}>
                {search ? `По запросу «${search}»${section} ничего не найдено` : `Нет записей для связи${section}`}
              </Text>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  fill: { flex: 1 },
  page: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: px(17) },
  bar: { minHeight: Math.max(44, px(56)), flexDirection: 'row', alignItems: 'center' },
  back: { width: hit(44), height: hit(44), marginLeft: -px(12), alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  self: { flexDirection: 'row', alignItems: 'center', gap: px(10), minHeight: px(57), borderRadius: 9, paddingHorizontal: px(12), paddingVertical: px(8), marginBottom: px(10) },
  selfText: { flex: 1, minWidth: 0 },
  selfTitle: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 21 },
  meta: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  add: { width: hit(44), minHeight: hit(44), marginRight: -px(12), alignItems: 'center', justifyContent: 'center' },
  empty: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, paddingVertical: px(16) },
}));
