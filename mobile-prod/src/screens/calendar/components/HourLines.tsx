/**
 * Сетка часов: тонкая линия c.hair (физический пиксель) на начале каждого видимого часа и подпись «08» слева
 * (top линии + 2), Geist Medium 10, не жирная.
 * Линия на конце последнего часа не рисуется — как в макетах C-Week / C-Day / C-Plan.
 */
import { memo } from 'react';
import { StyleSheet, View, type TextStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { pad2 } from '../format';

type Props = {
  /** Верх сетки (линия первого часа), px экрана */
  top: number;
  hourPx: number;
  h0: number;
  hEnd: number;
  /** Отступы линий от краёв экрана */
  lineLeft: number;
  lineRight: number;
  labelLeft: number;
  /** Подпись: по умолчанию Geist Medium 10/12 */
  labelStyle?: TextStyle;
  halfHours?: boolean;
};

export const HourLines = memo(function HourLines({ top, hourPx, h0, hEnd, lineLeft, lineRight, labelLeft, labelStyle, halfHours }: Props) {
  const { c } = useTheme();
  const out = [];
  for (let h = h0; h < hEnd; h++) {
    const y = top + (h - h0) * hourPx;
    if (halfHours) {
      out.push(
        <View key={`half${h}`} testID="calendar-half-hour" pointerEvents="none" style={[styles.line, {
          top: y + hourPx / 2, left: lineLeft, right: lineRight, backgroundColor: c.hair, opacity: 0.55,
        }]} />,
      );
    }
    out.push(
      <View key={`l${h}`} testID="calendar-hour" pointerEvents="none" style={[styles.line, { top: y, left: lineLeft, right: lineRight, backgroundColor: c.hair }]} />,
      <Text key={`t${h}`} style={[styles.label, labelStyle, { top: y + 2, left: labelLeft, color: c.muted }]}>
        {pad2(h)}
      </Text>,
    );
  }
  return <>{out}</>;
});

const styles = StyleSheet.create({
  line: { position: 'absolute', height: StyleSheet.hairlineWidth },
  label: { position: 'absolute', fontFamily: fonts.sans500, fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'], includeFontPadding: false },
});
