import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { createDensityStyles } from './density';
import { Icon, type IconName } from './Icon';
import { Text } from './ScaledText';
import { size as S, type as T } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  label: string;
  onPress?: () => void;
  /** primary — заливка цветом текста, danger — красная рамка и текст, voice — красная заливка */
  kind?: 'plain' | 'primary' | 'danger' | 'voice' | 'success';
  icon?: IconName;
  disabled?: boolean;
  /** Имя для чтения с экрана, если отличается от подписи */
  name?: string;
  selected?: boolean;
  /** Низкая кнопка внутри секции */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Кнопка действия: рамка 1.5, подпись моноширинная заглавными */
export const PushButton = memo(function PushButton({ label, onPress, kind = 'plain', icon, disabled, name, selected, small, style }: Props) {
  const { c } = useTheme();
  const s = useStyles();
  const on = selected || kind === 'primary';
  const fill = on ? c.text : kind === 'voice' ? c.red : c.panel;
  const ink = on ? c.bg : kind === 'voice' ? '#FFFFFF' : kind === 'danger' ? c.red : c.text;
  const line = on ? c.text : kind === 'voice' || kind === 'danger' ? c.red : c.border;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? null : { selected }) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, small && s.small, { backgroundColor: fill, borderColor: line, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}
    >
      {icon ? <View style={s.icon}><Icon name={icon} size={16} color={kind === 'success' ? c.success : ink} strokeWidth={2} /></View> : null}
      <Text numberOfLines={2} style={[small ? T.small : T.action, s.text, { color: ink }]}>{label}</Text>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  button: {
    minHeight: hit(46), borderWidth: S.border, paddingHorizontal: px(10), paddingVertical: px(6),
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: px(8),
  },
  small: { minHeight: hit(36), paddingVertical: px(4), paddingHorizontal: px(8) },
  icon: { flexShrink: 0 },
  text: { flexShrink: 1, textAlign: 'center' },
}));
