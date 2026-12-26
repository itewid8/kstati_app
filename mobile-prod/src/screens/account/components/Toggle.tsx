import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { size as S, useTheme } from '@/ui';
import { controlSize, radius } from '@/ui/tokens';

/** Переключатель 44×24: включён — залит цветом текста, квадрат справа */
export function ToggleFace({ value }: { value: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.track, { borderColor: value ? c.border : c.hairStrong, backgroundColor: value ? c.text : c.panel }, !value && styles.off]}>
      <View style={[styles.knob, { backgroundColor: value ? c.bg : c.muted }]} />
    </View>
  );
}

type Props = {
  value: boolean;
  onChange?: (value: boolean) => void;
  accessibilityLabel: string;
};

export const Toggle = memo(function Toggle({ value, onChange, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      aria-checked={value}
      accessibilityLabel={accessibilityLabel}
      onPress={onChange ? () => onChange(!value) : undefined}
      hitSlop={10}
      disabled={!onChange}
    >
      <ToggleFace value={value} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  track: {
    width: controlSize[44],
    height: controlSize[24],
    borderRadius: radius.control,
    borderWidth: S.border,
    padding: 2.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
  },
  off: { justifyContent: 'flex-start' },
  knob: { width: controlSize[16], borderRadius: radius.mark, height: controlSize[16] },
});
