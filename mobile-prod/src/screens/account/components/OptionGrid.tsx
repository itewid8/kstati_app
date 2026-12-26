import { createDensityStyles, useDensity } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { size as S, type as T, useTheme } from '@/ui';
import { spacing, radius } from '@/ui/tokens';

export type Option<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: ReadonlyArray<Option<K>>;
  value: K;
  onChange?: (key: K) => void;
  /** Внутри секции: поля 7 от её рамки */
  inset?: boolean;
};

/** Выбор одного варианта: ячейки встык в общей рамке, выбранная залита цветом текста */
function OptionGridInner<K extends string>({ options, value, onChange, inset = false }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  const { tab } = useDensity();
  const narrow = useWindowDimensions().width <= 365;
  return (
    <View style={inset ? styles.inset : null}>
      <View accessibilityRole="radiogroup" style={[styles.grid, { height: tab, borderColor: c.border, backgroundColor: c.panel }]}>
        {options.map((o, i) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityState={{ checked: on }}
              accessibilityLabel={o.label}
              onPress={onChange ? () => onChange(o.key) : undefined}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[styles.option, i > 0 && [styles.next, { borderLeftColor: c.border }], on && { backgroundColor: c.text }]}
            >
              <Text numberOfLines={1} style={[on ? T.tabActive : T.tab, narrow && options.length > 3 && styles.small, { color: on ? c.bg : c.text }]}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const OptionGrid = memo(OptionGridInner) as typeof OptionGridInner;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  inset: { padding: px(spacing[7]) },
  grid: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  option: { flex: 1, flexBasis: 0, minWidth: 0, paddingHorizontal: spacing[2], alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  next: { borderLeftWidth: S.border },
  small: { fontSize: 9, letterSpacing: 0 },
}));
