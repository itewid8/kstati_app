/**
 * Нижнее сообщение «Удалено · Вернуть»: панель с рамкой 1.5,
 * кнопка отмены моноширинная с зоной нажатия 44.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Marquee, fonts, size as S, type as T, useTheme } from '@/ui';
import { spacing, radius, controlSize } from '@/ui/tokens';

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
    <View accessibilityRole="alert" style={[styles.toast, film ? [styles.film, { backgroundColor: c.text }] : { borderColor: c.border, backgroundColor: c.panel }, style]}>
      <Marquee style={[styles.label, { color: film ? c.bg : c.text }, film && styles.filmText]}>{label}</Marquee>
      {onUndo ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onUndo} style={[styles.button, film && styles.filmAction]}>
          <Text style={[T.action, { color: film ? c.bg : c.text }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  toast: {
    minHeight: hit(S.row),
    borderRadius: radius.control,
    borderWidth: S.border,
    paddingLeft: px(spacing[12]),
    paddingRight: px(spacing[6]),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[10]),
  },
  label: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14 },
  film: { minHeight: hit(controlSize[52]), borderWidth: 0, paddingRight: px(spacing[12]), gap: px(spacing[8]) },
  filmText: { lineHeight: 18 },
  filmAction: { paddingHorizontal: 0 },
  button: { height: hit(controlSize[44]), paddingHorizontal: px(spacing[10]), alignItems: 'center', justifyContent: 'center' },
}));
