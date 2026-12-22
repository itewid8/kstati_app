import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';

export type SheetButtonTone = 'default' | 'primary' | 'danger';

export type SheetButton = {
  key: string;
  label: string;
  /** default — панель, primary — заливка цветом текста, danger — красная рамка и текст */
  tone?: SheetButtonTone;
  /** Доля ширины (по умолчанию 1; главная — 1.3) */
  flex?: number;
  disabled?: boolean;
  onPress?: () => void;
};

type Props = { buttons: readonly SheetButton[] };

/** Нижний ряд окна высотой от 44: «Закрыть», «Отмена» + главное действие; удаление — красная рамка и текст */
export const SheetButtons = memo(function SheetButtons({ buttons }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.row}>
      {buttons.map(({ key, label, tone = 'default', flex = 1, disabled = false, onPress }) => {
        const primary = tone === 'primary';
        const danger = tone === 'danger';
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled || !onPress}
            onPress={onPress}
            style={[
              styles.button,
              {
                flex,
                opacity: disabled ? 0.4 : 1,
                borderColor: danger ? c.red : primary ? c.text : c.hair,
                backgroundColor: primary ? c.text : danger ? c.bg : c.panel,
              },
            ]}
          >
            <Text numberOfLines={2} style={[styles.label, { color: primary ? c.bg : danger ? c.red : c.text }]}>
              {label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  row: { flexDirection: 'row', gap: px(8), minHeight: hit(S.row) },
  label: { fontFamily: fonts.sans500, fontSize: 14, textAlign: 'center' },
  button: { minWidth: 0, minHeight: hit(S.row), borderWidth: S.hairline, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: px(8), paddingVertical: px(4) },
}));
