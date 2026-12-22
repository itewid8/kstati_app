/**
 * Нижнее сообщение «Удалено · Вернуть»: скруглённая панель с тонкой рамкой,
 * кнопка отмены — акцентный текст с зоной нажатия 44.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Marquee, fonts, size as S, useTheme } from '@/ui';

export type UndoToastViewProps = {
  /** «Удалено «Йога»», «Нет группы» */
  label: string;
  /** Есть — кнопка действия */
  onUndo?: () => void;
  /** Подпись кнопки, по умолчанию «Вернуть» */
  actionLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export const UndoToastView = memo(function UndoToastView({ label, onUndo, actionLabel = 'Вернуть', style }: UndoToastViewProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.toast, { borderColor: c.hair, backgroundColor: c.panel }, style]}>
      <Marquee style={[styles.label, { color: c.text }]}>{label}</Marquee>
      {onUndo ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onUndo} style={styles.button}>
          <Text style={[styles.buttonLabel, { color: c.accent }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  toast: {
    minHeight: hit(S.row),
    borderWidth: S.hairline,
    borderRadius: 10,
    paddingLeft: px(12),
    paddingRight: px(6),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(10),
  },
  label: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14 },
  button: { height: hit(44), paddingHorizontal: px(10), alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontFamily: fonts.sans500, fontSize: 14 },
}));
