/**
 * Нижнее сообщение «Удалено · Вернуть»: скруглённая панель с тонкой рамкой,
 * кнопка отмены — акцентный текст с зоной нажатия 44.
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Marquee, fonts, size as S, useTheme } from '@/ui';

export type UndoToastViewProps = {
  /** «Удалено «Йога»», «Нет группы» */
  label: string;
  /** Есть — кнопка «Вернуть» */
  onUndo?: () => void;
  style?: StyleProp<ViewStyle>;
};

export const UndoToastView = memo(function UndoToastView({ label, onUndo, style }: UndoToastViewProps) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.toast, { borderColor: c.hair, backgroundColor: c.panel }, style]}>
      <Marquee style={[styles.label, { color: c.text }]}>{label}</Marquee>
      {onUndo ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Вернуть" onPress={onUndo} style={styles.button}>
          <Text style={[styles.buttonLabel, { color: c.accent }]}>Вернуть</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  toast: {
    minHeight: S.row,
    borderWidth: S.hairline,
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  label: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14 },
  button: { height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontFamily: fonts.sans500, fontSize: 14 },
});
