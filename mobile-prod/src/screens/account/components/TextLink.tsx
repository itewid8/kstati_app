import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { type as T, useTheme } from '@/ui';

/** Ссылка 40px моно приглушённым: «УЖЕ ЕСТЬ АККАУНТ → ВОЙТИ», «ПОЗЖЕ →» */
export const TextLink = memo(function TextLink({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={styles.link}>
      <Text style={[T.caption, { color: c.muted }]}>{label}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  link: { height: 40, alignItems: 'center', justifyContent: 'center' },
});
