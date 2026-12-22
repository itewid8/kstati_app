import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';

export type Option<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: ReadonlyArray<Option<K>>;
  value: K;
  onChange?: (key: K) => void;
};

/** Семь вариантов не помещаются в один ряд на узком экране: делим их на 4 + 3 */
const TWO_ROW_COUNT = 7;
const FIRST_ROW_COUNT = 4;

/** Выбор одного варианта: строка 46px на фоне alt, сегменты по 40px, выбранный залит цветом текста */
function OptionGridInner<K extends string>({ options, value, onChange }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  const renderOption = (o: Option<K>) => {
    const on = o.key === value;
    return (
      <Pressable
        key={o.key}
        accessibilityRole="radio"
        aria-checked={on}
        accessibilityState={{ checked: on }}
        accessibilityLabel={o.label}
        onPress={onChange ? () => onChange(o.key) : undefined}
        style={[styles.option, { backgroundColor: on ? c.text : 'transparent' }]}
      >
        <Text numberOfLines={1} style={[styles.label, narrow && styles.labelNarrow, { color: on ? c.bg : c.text }]}>
          {o.label}
        </Text>
      </Pressable>
    );
  };
  const twoRows = options.length === TWO_ROW_COUNT;
  return (
    <View
      accessibilityRole="radiogroup"
      style={[styles.grid, twoRows && styles.gridTwoRows, { backgroundColor: c.alt }]}
    >
      {twoRows ? (
        <>
          <View style={styles.row}>{options.slice(0, FIRST_ROW_COUNT).map(renderOption)}</View>
          <View style={styles.row}>{options.slice(FIRST_ROW_COUNT).map(renderOption)}</View>
        </>
      ) : (
        options.map(renderOption)
      )}
    </View>
  );
}

export const OptionGrid = memo(OptionGridInner) as typeof OptionGridInner;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  grid: { flexDirection: 'row', padding: 3, gap: 2, borderRadius: 7 },
  gridTwoRows: { flexDirection: 'column' },
  row: { flexDirection: 'row', gap: 2 },
  option: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    height: Math.max(40, px(40)),
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, letterSpacing: -0.15 },
  labelNarrow: { fontSize: 12.5, lineHeight: 16 },
}));
