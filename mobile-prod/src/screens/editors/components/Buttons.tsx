/**
 * Мелкие кнопки окон редактирования: кнопка-строка со стрелкой, счётчик «− 1 +», кнопка «Без времени».
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, Marquee, fonts, size as S, useTheme } from '@/ui';
import { ET } from './text';

type LinkButtonProps = {
  label: string;
  /** value — значение («31 дек 2026»); action — действие («План сеткой»); высота обоих 44px */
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
      style={[styles.link, action ? styles.linkAction : styles.linkValue, { borderColor: c.hair, backgroundColor: c.panel }, style]}
    >
      <Marquee style={[action ? ET.blockAction : ET.linkValue, styles.text, { color: c.text }]}>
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

/** «− 1 +»: кнопки 40×44 (зона шире за счёт hitSlop) и число между ними в общей рамке */
export const Stepper = memo(function Stepper({ value, onDecrement, onIncrement }: StepperProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const button = [styles.stepButton, { backgroundColor: c.panel }];
  return (
    <View style={[styles.stepper, { borderColor: c.hair }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Меньше" onPress={onDecrement} hitSlop={4} style={button}>
        <Text style={[ET.stepperSign, { color: c.text }]}>−</Text>
      </Pressable>
      <View style={[styles.stepValue, { borderColor: c.hair, backgroundColor: c.panel }]}>
        <Text style={[ET.stepperValue, styles.text, { color: c.text }]}>{value}</Text>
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

/** «Без времени» 104×44 рядом с колесом времени; включённая — фон alt и рамка accent */
export const NoTimeButton = memo(function NoTimeButton({ active, onPress }: NoTimeProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel="Без времени"
      onPress={onPress}
      style={[styles.noTime, { borderColor: active ? c.accent : c.hair, backgroundColor: active ? c.alt : c.panel }]}
    >
      <Text style={[ET.noTime, styles.text, { color: c.text }]}>Без времени</Text>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  text: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: 0 },
  link: {
    borderWidth: S.hairline,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkValue: { height: hit(44), paddingHorizontal: px(10) },
  linkAction: { height: hit(44), paddingHorizontal: px(12) },
  stepper: { flexDirection: 'row', height: hit(44), borderWidth: S.hairline, borderRadius: 8, overflow: 'hidden' },
  stepButton: { width: hit(40), alignItems: 'center', justifyContent: 'center' },
  stepValue: {
    width: 28,
    borderLeftWidth: S.hairline,
    borderRightWidth: S.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noTime: { width: 104, height: hit(44), borderWidth: S.hairline, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
}));
