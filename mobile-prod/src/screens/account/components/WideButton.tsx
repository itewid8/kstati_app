import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';

type Props = {
  label: string;
  /** primary — залита цветом текста; outline — рамка на панели */
  variant?: 'primary' | 'outline';
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Кнопка во всю ширину 44px: «Войти», «Получить код» */
export const WideButton = memo(function WideButton({ label, variant = 'primary', disabled = false, onPress, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { borderColor: primary ? c.text : c.hair, backgroundColor: primary ? c.text : c.panel, opacity: disabled ? 0.4 : 1 },
        style,
      ]}
    >
      <Text style={[styles.label, { color: primary ? c.bg : c.text }]}>{label}</Text>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  button: { minHeight: hit(S.row), paddingHorizontal: px(12), borderWidth: S.hairline, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20, textAlign: 'center' },
}));
