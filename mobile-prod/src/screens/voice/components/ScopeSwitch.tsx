import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { size as S, type as T, useTheme } from '@/ui';
import { sentenceCase } from './SheetActions';
import { radius, controlSize, spacing } from '@/ui/tokens';

export type ScopeOption<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  options: readonly ScopeOption<K>[];
  value: K;
  onChange?: (key: K) => void;
};

/** Выбор из двух-трёх вариантов с зоной 44: «Только 10 окт | Все повторы» в общей рамке */
function ScopeSwitchImpl<K extends string>({ options, value, onChange }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, { borderColor: c.border }]} accessibilityRole="radiogroup">
      {options.map((o, i) => {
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
              { backgroundColor: on ? c.text : c.panel },
              i > 0 && { borderLeftWidth: S.border, borderLeftColor: c.border },
            ]}
          >
            <Text numberOfLines={2} style={[T.small, styles.label, { color: on ? c.bg : c.text }]}>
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
  row: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  option: {
    flex: 1,
    minHeight: hit(controlSize[44]),
    paddingHorizontal: px(spacing[4]),
    alignItems: 'center',
    borderRadius: radius.control,
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
}));
