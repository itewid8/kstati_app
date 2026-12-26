/**
 * Мелкие кнопки окон редактирования: кнопка-строка со стрелкой, счётчик «− 1 +», кнопка «Без времени».
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, Marquee, size as S, useTheme } from '@/ui';
import { ET } from './text';
import { radius, controlSize, spacing } from '@/ui/tokens';

type LinkButtonProps = {
  label: string;
  /** value — значение («31 дек 2026»); action — действие («План сеткой»); высота обоих 40px */
  variant?: 'value' | 'action';
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Кнопка во всю ширину: подпись слева, «›» справа */
export const LinkButton = memo(function LinkButton({ label, variant = 'value', onPress, style }: LinkButtonProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const action = variant === 'action';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.link, action ? styles.linkAction : styles.linkValue, { borderColor: c.border, backgroundColor: c.panel }, style]}
    >
      <Marquee style={[action ? ET.blockAction : ET.linkValue, { color: c.text }]}>
        {label}
      </Marquee>
      <Icon name="chevronRight" size={12} color={c.muted} />
    </Pressable>
  );
});

type StepperProps = {
  value: number;
  onDecrement?: () => void;
  onIncrement?: () => void;
};

/** «− 1 +»: кнопки 40×40 (зона шире за счёт hitSlop) и число между ними в общей рамке */
export const Stepper = memo(function Stepper({ value, onDecrement, onIncrement }: StepperProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const button = [styles.stepButton, { backgroundColor: c.panel }];
  return (
    <View style={[styles.stepper, { borderColor: c.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Меньше" onPress={onDecrement} hitSlop={4} style={button}>
        <Text style={[ET.stepperSign, { color: c.text }]}>−</Text>
      </Pressable>
      <View style={[styles.stepValue, { borderColor: c.border, backgroundColor: c.panel }]}>
        <Text style={[ET.stepperValue, { color: c.text }]}>{value}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Больше" onPress={onIncrement} hitSlop={4} style={button}>
        <Text style={[ET.stepperSign, { color: c.text }]}>+</Text>
      </Pressable>
    </View>
  );
});

type NoTimeProps = {
  active: boolean;
  onPress?: () => void;
};

/** «Без времени» 104×40 рядом с колесом времени; включённая залита цветом текста */
export const NoTimeButton = memo(function NoTimeButton({ active, onPress }: NoTimeProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel="Без времени"
      onPress={onPress}
      style={[styles.noTime, { borderColor: c.border, backgroundColor: active ? c.text : c.panel }]}
    >
      <Text style={[ET.noTime, { color: active ? c.bg : c.text }]}>Без времени</Text>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  link: {
    borderRadius: radius.control,
    borderWidth: S.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkValue: { height: hit(controlSize[40]), paddingHorizontal: px(spacing[10]) },
  linkAction: { height: hit(controlSize[40]), paddingHorizontal: px(spacing[12]) },
  stepper: { flexDirection: 'row', height: hit(controlSize[40]), borderRadius: radius.control, borderWidth: S.border, overflow: 'hidden' },
  stepButton: { width: hit(controlSize[40]), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  stepValue: {
    width: controlSize[28],
    borderLeftWidth: S.border,
    borderRightWidth: S.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noTime: { width: 104, height: hit(controlSize[40]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
}));
