import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { size as S, type as T, useTheme } from '@/ui';
import { spacing, radius } from '@/ui/tokens';

type Props = {
  label: string;
  /** primary — залита цветом текста; outline — рамка на панели */
  variant?: 'primary' | 'outline';
  /** Красная рамка и подпись: удалить, покинуть группу */
  danger?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Кнопка 46px: «Войти», «Получить код» */
export const WideButton = memo(function WideButton({ label, variant = 'primary', danger = false, disabled = false, onPress, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const primary = variant === 'primary' && !danger;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { borderColor: c.border, backgroundColor: primary ? c.text : c.panel, opacity: disabled ? 0.4 : 1 },
        style,
      ]}
    >
      <Text numberOfLines={1} style={[T.action, styles.label, { color: danger ? c.red : primary ? c.bg : c.text }]}>{label}</Text>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  button: { minHeight: hit(S.row), paddingHorizontal: px(spacing[8]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  label: { lineHeight: 15, textAlign: 'center' },
}));
