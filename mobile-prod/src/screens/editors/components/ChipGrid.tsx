/**
 * Сетка пресетов 44px с зазором 6px (повтор, напоминания).
 * selected — фон alt, рамка accent и полужирный текст; used — уже добавлен (бледный текст).
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';
import { ET } from './text';

export type ChipState = 'normal' | 'selected' | 'used';

export type ChipItem<K extends string> = {
  key: K;
  label: string;
  state?: ChipState;
};

type Props<K extends string> = {
  items: ReadonlyArray<ChipItem<K>>;
  columns?: number;
  /** Начертание невыбранных: regular (повтор) или medium (напоминания) */
  weight?: 'regular' | 'medium';
  onPress?: (key: K) => void;
};

function ChipGridInner<K extends string>({ items, columns = 3, weight = 'regular', onPress }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  const rows: ChipItem<K>[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row[0].key} style={styles.row}>
          {row.map(({ key, label, state = 'normal' }) => {
            const selected = state === 'selected';
            const used = state === 'used';
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: used }}
                accessibilityLabel={label}
                disabled={used}
                onPress={onPress ? () => onPress(key) : undefined}
                style={[
                  styles.chip,
                  { borderColor: selected ? c.accent : c.hair, backgroundColor: selected ? c.alt : c.panel },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    selected ? ET.chipStrong : weight === 'medium' || used ? ET.chipMedium : ET.chip,
                    selected ? styles.textStrong : styles.text,
                    { color: used ? c.faint : c.text },
                  ]}
                >
                  {label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label}
                </Text>
              </Pressable>
            );
          })}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap${i}`} style={styles.empty} />
          ))}
        </View>
      ))}
    </View>
  );
}

export const ChipGrid = memo(ChipGridInner) as typeof ChipGridInner;

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  grid: { gap: px(6) },
  row: { flexDirection: 'row', gap: px(6) },
  text: { fontFamily: fonts.sans500, fontSize: 11, letterSpacing: 0 },
  textStrong: { fontFamily: fonts.sans600, fontSize: 11, letterSpacing: 0 },
  chip: { flex: 1, minWidth: 0, height: hit(44), borderWidth: S.hairline, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1 },
}));
