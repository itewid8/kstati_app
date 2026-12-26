import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Marquee } from './Marquee';
import { radius, size as S, type as T, spacing } from './tokens';
import { useTheme } from './useTheme';
import { SnowCap } from './winter/Winter';

export type TabItem<K extends string> = {
  key: K;
  label: string;
  /** Цветной квадрат 7×7 перед подписью (цвет человека) */
  dot?: string;
};

type Props<K extends string> = {
  items: ReadonlyArray<TabItem<K>>;
  value: K;
  onChange?: (key: K) => void;
  /**
   * tabs — равные колонки 32px (люди, фильтры);
   * view — переключатель вида 28px по ширине подписи (СПИСОК / НЕДЕЛЯ)
   */
  variant?: 'tabs' | 'view';
  /** Зимой (веб) — сугроб на всей полосе вкладок; число — зерно рисунка */
  snow?: number;
  /** Поверх полосы (снеговик в сугробе) */
  decor?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Сегменты встык: соседние рамки 1.5px накладываются (margin-left −1.5 как в макете),
 * поэтому каждая ячейка — равная колонка, а кнопка в ней шире на толщину рамки.
 */
function TabsInner<K extends string>({ items, value, onChange, variant = 'tabs', snow, decor, style }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  const { tab } = useDensity();
  const { width } = useWindowDimensions();
  const view = variant === 'view';
  return (
    <View style={[styles.row, { height: view ? S.viewSwitch : tab, backgroundColor: c.panel }, style]}>
      {items.map((item, i) => {
        const on = item.key === value;
        const text = view ? (on ? T.viewActive : T.view) : on ? T.tabActive : T.tab;
        return (
          <View key={item.key} style={view ? styles.fitCell : items.length > 5 ? styles.tightCell : styles.cell}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: on }} aria-selected={on}
              accessibilityLabel={item.label}
              onPress={onChange ? () => onChange(item.key) : undefined}
              style={[
                styles.button,
                view && styles.fitButton,
                { borderColor: c.border, backgroundColor: on ? c.text : 'transparent' },
                i > 0 && (view ? styles.noLeft : styles.overlap),
              ]}
            >
              {item.dot ? <View style={[styles.dot, { backgroundColor: item.dot }]} /> : null}
              <Marquee style={[text, styles.label, items.length > 5 && width < 360 && styles.small, { color: on ? c.bg : c.text }]}>{item.label}</Marquee>
            </Pressable>
          </View>
        );
      })}
      {snow != null ? <SnowCap seed={snow} inset={0} /> : null}
      {decor}
    </View>
  );
}

export const Tabs = memo(TabsInner) as typeof TabsInner;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: radius.control },
  cell: { flex: 1, minWidth: 0 },
  /** Много людей: ширина по имени, свободное место поровну */
  tightCell: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  fitCell: {},
  button: {
    flex: 1,
    borderWidth: S.border,
    borderRadius: radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: px(spacing[4]),
  },
  fitButton: { paddingHorizontal: px(spacing[9]) },
  overlap: { marginLeft: -S.border },
  noLeft: { borderLeftWidth: 0 },
  dot: { width: 8, height: 8 },
  /** Длинное имя сжимается до ширины колонки и едет */
  label: { flexShrink: 1 },
  small: { fontSize: 9, letterSpacing: 0 },
}));
