/**
 * Выбор записи для связи: поле поиска и список дел, фильмов, хотелок и заметок (другого типа, ещё не связанных).
 * Отдельное окно (Modal) — клавиатура поднимает его целиком, как InputSheet
 */
import { createDensityStyles } from '@/ui/density';
import { Fragment, memo, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { LINK_LIMIT, type LinkFilter, type LinkRow } from '@/adapters/links';
import { BottomSheet, Icon, fonts, size as S, useInputColors, useTheme } from '@/ui';
import { LinkRowView } from './LinkRowView';

export type LinkPickerSheetProps = {
  visible: boolean;
  query: string;
  rows: readonly LinkRow[];
  bottomInset?: number;
  onQuery: (q: string) => void;
  onPick: (row: LinkRow) => void;
  onClose: () => void;
  /** Исходная запись: название в шапке; её тип в фильтрах не показываем */
  selfTitle?: string;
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

/** Видно до семи строк, дальше список прокручивается */
const MAX_LIST = S.row * 7;
/** Место под шапку, поиск, фильтры и отступы окна */
const CHROME = 232;

export const LinkPickerSheet = memo(function LinkPickerSheet({ visible, query, rows, bottomInset = 0, onQuery, onPick, onClose, selfTitle, selfType, filter = 'all', onFilter }: LinkPickerSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  const { height } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(0);
  const list = useRef<ScrollView>(null);
  useEffect(() => {
    if (!visible) return undefined;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
      setKeyboard(0);
    };
  }, [visible]);
  // Новый запрос или фильтр — список с начала
  useEffect(() => {
    list.current?.scrollTo({ y: 0, animated: false });
  }, [query, filter]);
  const maxHeight = Math.max(S.row * 2, Math.min(MAX_LIST, height - keyboard - bottomInset - CHROME));
  const search = query.trim();
  const groups = search
    ? GROUPS.map((g) => ({ title: g.title, rows: rows.filter((r) => r.match === g.match) })).filter((g) => g.rows.length)
    : [{ title: '', rows }];
  const section = filter === 'all' ? '' : ` в разделе «${FILTERS.find((f) => f.id === filter)?.label}»`;
  return (
    <Modal transparent visible={visible} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <BottomSheet visible onClose={onClose} bottomInset={bottomInset}>
          <View>
            <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
              Связать с записью
            </Text>
            {selfTitle ? (
              <Text numberOfLines={1} style={[styles.hint, { color: c.muted }]}>
                {selfTitle}
              </Text>
            ) : null}
          </View>
          <View>
          <TextInput
            value={query}
            onChangeText={onQuery}
            autoFocus
            placeholder="Название или описание"
            placeholderTextColor={c.muted}
            returnKeyType="search"
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            accessibilityLabel="Поиск записи"
            style={[styles.input, { borderColor: c.hair, backgroundColor: c.alt, color: c.text }]}
          />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Очистить поиск" onPress={() => onQuery('')} style={styles.clear}>
                <Icon name="close" size={14} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
          {onFilter ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.filters} contentContainerStyle={styles.chips}>
              {FILTERS.filter((f) => f.id !== selfType).map((f) => {
                const on = f.id === filter;
                return (
                  <Pressable
                    key={f.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Фильтр: ${f.label}`}
                    accessibilityState={{ selected: on }}
                    hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => onFilter(f.id)}
                    style={[styles.chip, { backgroundColor: on ? c.text : c.alt }]}
                  >
                    <Text style={[styles.hint, { color: on ? c.panel : c.text }]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          <ScrollView ref={list} nestedScrollEnabled keyboardShouldPersistTaps="handled" style={[styles.list, { maxHeight, borderColor: c.hair }]}>
            {rows.length ? (
              <>
                {groups.map((g) => (
                  <Fragment key={g.title}>
                    {g.title ? (
                      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.hint, styles.group, { color: c.muted, backgroundColor: c.alt }]}>
                        {`${g.title} · ${g.rows.length}`}
                      </Text>
                    ) : null}
                    {g.rows.map((r) => (
                      <LinkRowView key={r.key} row={r} pressLabel="Связать с" onPress={() => onPick(r)} />
                    ))}
                  </Fragment>
                ))}
                {rows.length >= LINK_LIMIT ? (
                  <Text style={[styles.hint, styles.group, { color: c.muted }]}>{`Показано: ${rows.length}. Если нужной записи нет, уточните поиск.`}</Text>
                ) : null}
              </>
            ) : (
              <View style={[styles.empty, { backgroundColor: c.panel }]}>
                <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.emptyText, { color: c.muted }]}>
                  {search ? `По запросу «${search}»${section} ничего не найдено` : `Нет записей для связи${section}`}
                </Text>
              </View>
            )}
          </ScrollView>
        </BottomSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  fill: { flex: 1 },
  hint: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  emptyText: { textAlign: 'center' },
  input: { height: hit(44), borderWidth: S.hairline, borderRadius: 10, paddingLeft: px(12), paddingRight: px(44), fontFamily: fonts.sans400, fontSize: 15 },
  title: { fontFamily: fonts.sans500, fontSize: 17, lineHeight: 22 },
  clear: { position: 'absolute', right: 0, top: 0, width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  filters: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: px(6) },
  chip: { minHeight: 36, paddingHorizontal: px(10), borderRadius: 10, justifyContent: 'center' },
  group: { paddingHorizontal: px(12), paddingVertical: px(6) },
  list: { flexGrow: 0, flexShrink: 1, borderWidth: S.hairline, borderRadius: 10, overflow: 'hidden' },
  empty: { minHeight: hit(S.row), paddingHorizontal: px(12), paddingVertical: px(12), alignItems: 'center', justifyContent: 'center' },
}));
