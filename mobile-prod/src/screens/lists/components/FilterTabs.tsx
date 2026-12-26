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
import { spacing, radius, controlSize } from '@/ui/tokens';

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
    <View style={[styles.row, style]}>
      <View style={[styles.tabs, { borderColor: c.border }]}>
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
              { flex: item.flex ?? 1, borderLeftColor: c.border, backgroundColor: on ? c.text : c.panel },
              i > 0 && styles.next,
            ]}
          >
            <Text numberOfLines={1} style={[on ? T.tabActive : T.tab, { color: on ? c.bg : c.text }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
      {snow ? <SnowCap seed={31} inset={S.border} /> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Фильтры"
        accessibilityState={{ selected: filtersActive }}
        hitSlop={{ top: 3, bottom: 3, right: 3 }}
        onPress={onOpenFilters}
        style={[styles.filter, { borderColor: c.border, backgroundColor: filtersActive ? c.text : c.panel }]}
      >
        <Icon name="filter" size={15} color={filtersActive ? c.bg : c.text} />
        {snow ? <SnowCap seed={51} inset={S.border} width={40} /> : null}
      </Pressable>
    </View>
  );
}

export const FilterTabs = memo(FilterTabsInner) as typeof FilterTabsInner;

const useStyles = createDensityStyles(({ tab, px }) => StyleSheet.create({
  row: { height: tab, flexDirection: 'row', gap: px(spacing[8]) },
  tabs: { flex: 1, minWidth: 0, flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  tab: { minWidth: 0, paddingHorizontal: px(spacing[2]), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  next: { borderLeftWidth: S.border },
  filter: { width: controlSize[40], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
}));
