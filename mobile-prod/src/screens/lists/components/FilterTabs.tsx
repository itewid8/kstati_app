/**
 * Вкладки-фильтры 32px с весами колонок и квадратной кнопкой «Фильтры» справа (C-Watch: ВСЁ · ФИЛЬМЫ · СЕРИАЛЫ).
 * Соседние рамки накладываются (margin-left −1.5), как в общем Tabs.
 * Кандидат в src/ui: Tabs с весом колонки (item.flex) и слотом trailing.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, SnowCap, WINTER, size as S, type as T, useTheme } from '@/ui';

export type FilterTab<K extends string> = {
  key: K;
  label: string;
  /** Вес колонки (flex-grow), по умолчанию 1 */
  flex?: number;
};

type Props<K extends string> = {
  items: ReadonlyArray<FilterTab<K>>;
  value: K;
  onChange?: (key: K) => void;
  /** Кнопка «Фильтры»; без колбэка всё равно рисуется */
  onOpenFilters?: () => void;
  /** Зимой (веб) — сугробы на вкладках и на кнопке фильтров */
  snow?: boolean;
  style?: StyleProp<ViewStyle>;
};

function FilterTabsInner<K extends string>({ items, value, onChange, onOpenFilters, snow, style }: Props<K>) {
  const styles = useStyles();
  const { tab } = useDensity();
  const { c } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={[styles.tabs, { backgroundColor: c.alt }]}>
      {items.map((item, i) => {
        const on = item.key === value;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={item.label}
            onPress={onChange ? () => onChange(item.key) : undefined}
            style={[
              styles.tab,
              { flex: item.flex ?? 1, borderColor: c.border, backgroundColor: on ? c.text : 'transparent' },
              i > 0 && styles.overlap,
            ]}
          >
            <Text numberOfLines={1} style={[on ? T.tabActive : T.tab, { color: on ? c.bg : c.text }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
      {snow ? <SnowCap seed={31} /> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Фильтры"
        onPress={onOpenFilters}
        style={[styles.filter, { borderColor: c.border, backgroundColor: c.panel }]}
      >
        <Icon name="filter" size={15} color={c.text} />
        {snow ? <SnowCap seed={51} inset={S.border} width={tab} /> : null}
      </Pressable>
    </View>
  );
}

export const FilterTabs = memo(FilterTabsInner) as typeof FilterTabsInner;

const useStyles = createDensityStyles(({ tab, px }) => StyleSheet.create({
  row: { height: tab, flexDirection: 'row' },
  tabs: { padding: px(3), borderRadius: 9, flex: 1, flexDirection: 'row' },
  /** Поля 6 как у кнопки в макете: при весах колонок они входят в ширину до деления остатка */
  tab: { minWidth: 0, paddingHorizontal: px(2), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  overlap: { marginLeft: px(1) },
  filter: {
    width: tab,
    /** Зимой шире: сугробы свисают на 3 px с каждой стороны */
    marginLeft: WINTER ? 8 : 6,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
