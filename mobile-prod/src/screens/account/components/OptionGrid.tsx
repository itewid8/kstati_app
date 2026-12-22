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

/** Выбор одного варианта: равные кнопки 40px на панели, выбранная залита цветом текста */
function OptionGridInner<K extends string>({ options, value, onChange }: Props<K>) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={[styles.grid, { backgroundColor: c.panel }]}>
      {options.map((o) => {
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
      })}
    </View>
  );
}

export const OptionGrid = memo(OptionGridInner) as typeof OptionGridInner;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', padding: 3, gap: 2, borderRadius: 10 },
  option: {
    flex: 1,
    flexBasis: 0,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
