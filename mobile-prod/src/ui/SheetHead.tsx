import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from './IconButton';
import { Text } from './ScaledText';
import { type as T, controlSize, spacing } from './tokens';
import { useTheme } from './useTheme';

type Props = { title: string; onClose?: () => void; closeLabel?: string; lines?: number };

/** Название шторки 24/28 и «Закрыть» 40×40 */
export const SheetHead = memo(function SheetHead({ title, onClose, closeLabel = 'Закрыть', lines = 2 }: Props) {
  const { c } = useTheme();
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" numberOfLines={lines} style={[T.h2, styles.title, { color: c.text }]}>{title}</Text>
      {onClose ? <IconButton icon="close" accessibilityLabel={closeLabel} onPress={onClose} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { minHeight: controlSize[40], flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  title: { flex: 1, minWidth: 0 },
});
