import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { type as T, useTheme } from '@/ui';
import { controlSize } from '@/ui/tokens';

/** Ссылка моно приглушённым: «Уже есть аккаунт → войти», «Позже →»; name — имя кнопки для чтения с экрана */
export const TextLink = memo(function TextLink({ label, name, disabled, onPress }: { label: string; name?: string; disabled?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name ?? label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={styles.link}>
      <Text style={[T.caption, styles.text, { color: c.muted }]}>{label}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  link: { minHeight: controlSize[44], alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 10.5, letterSpacing: 0.84, textAlign: 'center' },
});
