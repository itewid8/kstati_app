/**
 * Вкладки-фильтры 32px с весами колонок и квадратной кнопкой «Фильтры» справа (C-Watch: ВСЁ · ФИЛЬМЫ · СЕРИАЛЫ).
 * Соседние рамки накладываются (margin-left −1.5), как в общем Tabs.
 * Кандидат в src/ui: Tabs с весом колонки (item.flex) и слотом trailing.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, SnowCap, size as S, type as T, useTheme } from '@/ui';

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
  /** Заданы дополнительные фильтры: кнопка тёмная, как активная вкладка */
  filtersActive?: boolean;
  /** Зимой (веб) — сугробы на вкладках и на кнопке фильтров */
  snow?: boolean;
  style?: StyleProp<ViewStyle>;
};

function FilterTabsInner<K extends string>({ items, value, onChange, onOpenFilters, filtersActive = false, snow, style }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: c.alt }, style]}>
      <View style={styles.tabs}>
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
        accessibilityState={{ selected: filtersActive }}
        hitSlop={{ top: 3, bottom: 3, right: 3 }}
        onPress={onOpenFilters}
        style={[styles.filter, { backgroundColor: filtersActive ? c.text : 'transparent' }]}
      >
        <Icon name="filter" size={15} color={filtersActive ? c.bg : c.text} />
        {snow ? <SnowCap seed={51} inset={S.border} width={44} /> : null}
      </Pressable>
    </View>
  );
}

export const FilterTabs = memo(FilterTabsInner) as typeof FilterTabsInner;

const useStyles = createDensityStyles(({ tab, px }) => StyleSheet.create({
  row: { height: tab, flexDirection: 'row', padding: 3, borderRadius: 9 },
  tabs: { flex: 1, minWidth: 0, flexDirection: 'row' },
  /** Поля 6 как у кнопки в макете: при весах колонок они входят в ширину до деления остатка */
  tab: { minWidth: 0, paddingHorizontal: px(2), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  overlap: { marginLeft: px(1) },
  filter: {
    width: 44,
    marginLeft: px(1),
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
