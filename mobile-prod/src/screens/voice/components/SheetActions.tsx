import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import type { SheetAction } from '../types';

type Props = { actions: readonly SheetAction[] };

/** Подпись целиком заглавными — в обычный регистр: «ТОЛЬКО 10 ОКТ» → «Только 10 окт»; остальные без изменений */
export const sentenceCase = (label: string) =>
  label === label.toUpperCase() ? label.toLowerCase().replace(/[a-zа-яё]/, (ch) => ch.toUpperCase()) : label;

/** Ряд кнопок окна высотой 44: «Отмена», «Изменить», «Сохранить» */
export const SheetActions = memo(function SheetActions({ actions }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.row}>
      {actions.map(({ key, label, tone = 'default', flex = 1, onPress }) => {
        const fill = tone === 'danger' ? c.red : tone === 'primary' ? c.text : c.alt;
        const ink = tone === 'danger' ? '#FFFFFF' : tone === 'primary' ? c.bg : c.text;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={sentenceCase(label)}
            onPress={onPress}
            style={({ pressed }) => [styles.button, { flex, backgroundColor: fill, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text numberOfLines={1} style={[styles.label, { color: ink }]}>
              {sentenceCase(label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  row: { flexDirection: 'row', gap: px(8), height: hit(44) },
  button: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: px(6) },
  label: { fontFamily: fonts.sans500, fontSize: 14 },
}));
