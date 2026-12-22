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
  film?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const UndoToastView = memo(function UndoToastView({ label, onUndo, actionLabel = 'Вернуть', style, film }: UndoToastViewProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.toast, film ? [styles.film, { backgroundColor: c.text }] : { borderColor: c.hair, backgroundColor: c.panel }, style]}>
      <Marquee style={[styles.label, { color: film ? c.bg : c.text }, film && styles.filmText]}>{label}</Marquee>
      {onUndo ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onUndo} style={[styles.button, film && styles.filmAction]}>
          <Text style={[styles.buttonLabel, film ? [styles.filmText, { color: c.bg, fontFamily: fonts.sans600 }] : { color: c.accent }]}>{actionLabel}</Text>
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
  film: { minHeight: hit(52), borderWidth: 0, borderRadius: 7, paddingRight: px(12), gap: px(8) },
  filmText: { lineHeight: 18 },
  filmAction: { paddingHorizontal: 0 },
  button: { height: hit(44), paddingHorizontal: px(10), alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontFamily: fonts.sans500, fontSize: 14 },
}));
