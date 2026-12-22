import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { matches } from '@/adapters/lists/watch';
import { FRESH_LABEL, GENRE_LABEL, KIND_LABEL, ORIGIN_LABEL, type Freshness, type Genre, type Kind, type Origin, type WatchFilters, type WatchItem, emptyFilters } from '@/lib/types';
import { Icon, fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { Sheet } from './Sheet';

export type FilterKey = keyof WatchFilters;

export const FILTER_META: Record<FilterKey, { title: string; labels: Record<string, string> }> = {
  kind: { title: 'Вид', labels: KIND_LABEL },
  genre: { title: 'Жанры', labels: GENRE_LABEL },
  origin: { title: 'Страна', labels: ORIGIN_LABEL },
  fresh: { title: 'Год выхода', labels: FRESH_LABEL },
};

const only =
  <K extends string>(labels: Record<K, string>) =>
  (values: readonly string[]): K[] =>
    values.filter((v): v is K => v in labels);

/** Те же фильтры с новым набором значений одного поля (незнакомые значения отбрасываются) */
export function withField(f: WatchFilters, key: FilterKey, values: readonly string[]): WatchFilters {
  switch (key) {
    case 'kind':
      return { ...f, kind: only<Kind>(KIND_LABEL)(values) };
    case 'genre':
      return { ...f, genre: only<Genre>(GENRE_LABEL)(values) };
    case 'origin':
      return { ...f, origin: only<Origin>(ORIGIN_LABEL)(values) };
    case 'fresh':
      return { ...f, fresh: only<Freshness>(FRESH_LABEL)(values) };
  }
}

/** Подпись условия с большой буквы; новизна — годами */
export function filterLabel(key: FilterKey, value: string, year: number): string {
  if (key === 'fresh') return value === 'new' ? `${year - 1}–${year}` : `До ${year - 1}`;
  const label = FILTER_META[key].labels[value] ?? value;
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
}

const chunk = (values: readonly string[], n: number): string[][] =>
  Array.from({ length: Math.ceil(values.length / n) }, (_, i) => values.slice(i * n, (i + 1) * n));

/** Короткие жанры — в три столбца в этом порядке, остальные — в два */
const GENRES = Object.keys(GENRE_LABEL) as Genre[];
const SHORT_GENRES: Genre[] = ['comedy', 'drama', 'action', 'thriller', 'detective', 'horror'];

const SECTIONS: readonly { key: FilterKey; rows: string[][] }[] = [
  { key: 'kind', rows: chunk(Object.keys(KIND_LABEL), 3) },
  { key: 'genre', rows: [...chunk(SHORT_GENRES, 3), ...chunk(GENRES.filter((g) => !SHORT_GENRES.includes(g)), 2)] },
  { key: 'origin', rows: chunk(Object.keys(ORIGIN_LABEL), 2) },
  { key: 'fresh', rows: [['new', 'old']] },
];

/** Все фильтры «Смотреть»: правится черновик, применяет его только «Показать» */
export function FilterSheet({
  visible,
  filters,
  items,
  year,
  onApply,
  onClose,
}: {
  visible: boolean;
  filters: WatchFilters;
  /** Все записи текущей группы, включая историю */
  items: readonly WatchItem[];
  year: number;
  onApply: (f: WatchFilters) => void;
  onClose: () => void;
}) {
  const { c, dark } = useTheme();
  const optionBg = dark ? c.alt : '#E8E7DF';
  const [draft, setDraft] = useState(filters);
  // Новый черновик — при каждом открытии, до первого кадра
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(filters);
  }

  const count = useMemo(() => items.filter((w) => matches(w, draft, year)).length, [items, draft, year]);
  const active = SECTIONS.some(({ key }) => draft[key].length > 0);

  const toggle = (key: FilterKey, v: string) =>
    setDraft((d) => {
      const cur: readonly string[] = d[key];
      return withField(d, key, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
    });
  const apply = () => {
    // Во время анимации закрытия черновик уже отменён
    if (!visible || !count) return;
    onApply(draft);
    onClose();
  };

  const footer = (
    <View style={[styles.footer, { borderTopColor: c.hair }]}>
      {!count && active ? (
        <Text style={[styles.empty, { color: c.muted }]}>Ничего не найдено. Снимите часть фильтров.</Text>
      ) : null}
      <View style={[styles.row, { gap: 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !active }}
          disabled={!active}
          onPress={() => setDraft(emptyFilters)}
          style={[styles.action, { flex: 38, backgroundColor: c.alt, opacity: active ? 1 : 0.5 }]}
        >
          <Text style={[styles.actionText, { color: active ? c.text : c.muted }]}>Сбросить</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !count }}
          disabled={!count}
          onPress={apply}
          style={[styles.action, { flex: 62, backgroundColor: count ? c.text : c.alt }]}
        >
          <Text style={[styles.actionText, { color: count ? c.bg : c.muted }]}>{count ? `Показать · ${count}` : 'Нет совпадений'}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <Sheet visible={visible} onClose={onClose} compact footer={footer}>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
            Фильтры
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
            <Icon name="close" size={20} color={c.text} />
          </Pressable>
        </View>
        {SECTIONS.map(({ key, rows }, i) => {
          const chosen: readonly string[] = draft[key];
          return (
            <View key={key} style={[styles.section, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hair }]}>
              <Text style={[styles.label, { color: c.muted }]}>{FILTER_META[key].title}</Text>
              {rows.map((row) => (
                <View key={row.join()} style={styles.row}>
                  {row.map((v) => {
                    const on = chosen.includes(v);
                    return (
                      <Pressable
                        key={v}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        onPress={() => toggle(key, v)}
                        style={[styles.option, { backgroundColor: on ? c.text : optionBg }]}
                      >
                        <Text style={[styles.optionText, { color: on ? c.bg : c.text }]}>{filterLabel(key, v, year)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 17 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.sans600, fontSize: 22 },
  close: { width: 44, height: 44, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  section: { paddingVertical: 8, gap: 5 },
  label: { fontFamily: fonts.sans400, fontSize: 13, marginBottom: 3 },
  row: { flexDirection: 'row', gap: 5 },
  option: { flex: 1, minHeight: 44, borderRadius: 7, paddingHorizontal: 4, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  optionText: { fontFamily: fonts.sans400, fontSize: 13, textAlign: 'center' },
  footer: { paddingHorizontal: 17, paddingTop: 10, paddingBottom: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  empty: { fontFamily: fonts.sans400, fontSize: 13, textAlign: 'center' },
  action: { height: 46, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontFamily: fonts.sans500, fontSize: 13 },
});
