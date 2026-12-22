import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { useTheme } from '@/ui';
import { accountText } from './accountTheme';

export type Option<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: ReadonlyArray<Option<K>>;
  value: K;
  onChange?: (key: K) => void;
};

/** Семь вариантов не помещаются в один ряд на узком экране: делим их на 4 + 3 */
const TWO_ROW_COUNT = 7;
const FIRST_ROW_COUNT = 4;

/** Выбор одного варианта: равные кнопки 40px на панели, выбранная залита цветом текста */
function OptionGridInner<K extends string>({ options, value, onChange }: Props<K>) {
  const { c } = useTheme();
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
        style={[styles.option, { backgroundColor: on ? c.text : c.panel }]}
      >
        <Text numberOfLines={1} style={[on ? accountText.optionActive : accountText.option, { color: on ? c.bg : c.text }]}>
          {o.label}
        </Text>
      </Pressable>
    );
  };
  const twoRows = options.length === TWO_ROW_COUNT;
  return (
    <View
      accessibilityRole="radiogroup"
      style={[styles.grid, twoRows && styles.gridTwoRows, { backgroundColor: c.panel }]}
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

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', padding: 3, gap: 2, borderRadius: 10 },
  gridTwoRows: { flexDirection: 'column' },
  row: { flexDirection: 'row', gap: 2 },
  option: {
    flex: 1,
    flexBasis: 0,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
