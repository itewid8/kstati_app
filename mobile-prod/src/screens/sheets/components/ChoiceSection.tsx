import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { ChipGrid, type ChipItem } from '../../editors/components/ChipGrid';

/** Подпись блока и содержимое под ней */
export const SheetSection = memo(function SheetSection({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.label, { color: c.muted }]}>{label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label}</Text>
      {children}
    </View>
  );
});

type ChoiceProps<K extends string> = {
  label: string;
  items: ReadonlyArray<ChipItem<K>>;
  columns?: number;
  onPress?: (key: K) => void;
};

/** Выбор плитками 32px: выбранные инвертированы */
function ChoiceSectionInner<K extends string>({ label, items, columns = 3, onPress }: ChoiceProps<K>) {
  return (
    <SheetSection label={label}>
      <ChipGrid items={items} columns={columns} onPress={onPress} />
    </SheetSection>
  );
}

export const ChoiceSection = memo(ChoiceSectionInner) as typeof ChoiceSectionInner;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  section: { gap: px(6) },
  label: { fontFamily: fonts.sans500, fontSize: 13 },
}));
