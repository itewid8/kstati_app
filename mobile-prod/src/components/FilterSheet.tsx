import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { matches } from '@/adapters/lists/watch';
import { FRESH_LABEL, GENRE_LABEL, KIND_LABEL, ORIGIN_LABEL, type Freshness, type Genre, type Kind, type Origin, type WatchFilters, type WatchItem, emptyFilters } from '@/lib/types';
import { SheetHead, size as S, space, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { Sheet } from './Sheet';
import { spacing, controlSize, radius } from '@/ui/tokens';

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
  const { c } = useTheme();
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
        <Text style={[T.rowMeta, styles.empty, { color: c.muted }]}>ничего не найдено</Text>
      ) : null}
      <View style={[styles.row, { gap: spacing[8] }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !active }}
          disabled={!active}
          onPress={() => setDraft(emptyFilters)}
          style={[styles.action, { flex: 38, borderColor: c.border, backgroundColor: c.panel, opacity: active ? 1 : 0.5 }]}
        >
          <Text style={[T.action, { color: active ? c.text : c.muted }]}>Сбросить</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !count }}
          disabled={!count}
          onPress={apply}
          style={[styles.action, { flex: 62, borderColor: count ? c.text : c.hairStrong, backgroundColor: count ? c.text : c.panel }]}
        >
          <Text style={[T.action, { color: count ? c.bg : c.muted }]}>{count ? `Показать · ${count}` : 'Нет совпадений'}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <Sheet visible={visible} onClose={onClose} compact footer={footer}>
      <View style={styles.body}>
        <SheetHead title="Фильтры" onClose={onClose} />
        {SECTIONS.map(({ key, rows }) => {
          const chosen: readonly string[] = draft[key];
          return (
            <View key={key} style={styles.section}>
              <Text style={[T.section, { color: c.muted }]}>{FILTER_META[key].title}</Text>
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
                        style={[styles.option, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }]}
                      >
                        <Text style={[T.small, styles.optionText, { color: on ? c.bg : c.text }]}>{filterLabel(key, v, year)}</Text>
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
  body: { paddingHorizontal: space.side, gap: spacing[6] },
  section: { paddingVertical: spacing[6], gap: spacing[5] },
  row: { flexDirection: 'row', gap: spacing[5] },
  option: { flex: 1, minHeight: controlSize[40], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[4], paddingVertical: spacing[6], alignItems: 'center', justifyContent: 'center' },
  optionText: { textAlign: 'center' },
  footer: { paddingHorizontal: space.side, paddingTop: spacing[10], paddingBottom: spacing[12], gap: spacing[8], borderTopWidth: S.hairline },
  empty: { textAlign: 'center' },
  action: { height: controlSize[46], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
});
