import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { sentenceCase } from './SheetActions';

export type ScopeOption<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: readonly ScopeOption<K>[];
  value: K;
  onChange?: (key: K) => void;
};

/** Выбор из двух-трёх вариантов с зоной 44: «Только 10 окт | Все повторы» на общей подложке */
function ScopeSwitchImpl<K extends string>({ options, value, onChange }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: c.alt }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            aria-checked={on}
            accessibilityLabel={o.label}
            onPress={onChange ? () => onChange(o.key) : undefined}
            style={[
              styles.option,
              { borderColor: on ? c.hair : 'transparent', backgroundColor: on ? c.panel : 'transparent' },
            ]}
          >
            <Text numberOfLines={2} style={[styles.label, on && styles.labelOn, { color: on ? c.text : c.muted }]}>
              {sentenceCase(o.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const ScopeSwitch = memo(ScopeSwitchImpl) as typeof ScopeSwitchImpl;

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: 10, padding: px(2), gap: px(2) },
  option: {
    flex: 1,
    minHeight: hit(44),
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: px(4),
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16, textAlign: 'center' },
  labelOn: { fontFamily: fonts.sans600 },
}));
