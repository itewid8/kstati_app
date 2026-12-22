import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/ui';

type Props = {
  value: boolean;
  onChange?: (value: boolean) => void;
  accessibilityLabel: string;
};

export const Toggle = memo(function Toggle({ value, onChange, accessibilityLabel }: Props) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      onPress={onChange ? () => onChange(!value) : undefined}
      hitSlop={9}
      disabled={!onChange}
      style={[styles.track, { backgroundColor: value ? c.success : c.muted }, !value && styles.off]}
    >
      <View style={[styles.knob, { backgroundColor: c.bg }]} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  track: {
    width: 48,
    height: 26,
    borderRadius: 13, padding: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  off: { justifyContent: 'flex-start' },
  knob: { width: 22, height: 22, borderRadius: 11 },
});
