/**
 * Линия «сейчас»: красная полоса 1.5px по колонке сегодняшнего дня, точка 8px со свечением на её левом конце
 * и (в дне) плашка времени «17:52» у правого края сетки.
 */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { spacing } from '@/ui/tokens';

type Props = {
  /** y линии, px экрана */
  y: number;
  left: number;
  width: number;
  /** «17:52»; нет — без плашки */
  label?: string;
  /** «Сейчас» проходит через дело: плашка времени скрыта, линию поверх заливки повторяет сама карточка */
  busy?: boolean;
  /** Отступ плашки от правого края экрана */
  labelRight?: number;
};

const NOW_WHITE = '#FFFFFF';
const LINE_HEIGHT = 1.5;

/** Возвращаем положение линии только карточкам, которые она пересекает. */
export function nowOffsetIn(nowY: number | undefined, top: number, height: number) {
  if (nowY === undefined || nowY + LINE_HEIGHT <= top || nowY >= top + height) return undefined;
  return nowY - top;
}

/** Красный штрих «сейчас»: общий для сетки и карточек. Без width — на всю ширину родителя */
export function NowStroke({ y, left = 0, width }: { y: number; left?: number; width?: number }) {
  const { c } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={[styles.line, { top: y, left, backgroundColor: c.red }, width === undefined ? { right: 0 } : { width }]}
    />
  );
}

export const NowMarker = memo(function NowMarker({ y, left, width, label, busy, labelRight = 30 }: Props) {
  const { c } = useTheme();
  return (
    <>
      <NowStroke y={y} left={left} width={width} />
      <View
        testID="calendar-now"
        pointerEvents="none"
        style={[styles.dot, { top: y - 3, left: left - 5, backgroundColor: c.red, boxShadow: `0 0 6px ${c.glow}` }]}
      />
      {label && !busy ? (
        <Text pointerEvents="none" style={[styles.label, { top: y - 6, right: labelRight, backgroundColor: c.red }]}>{label}</Text>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  line: { position: 'absolute', height: LINE_HEIGHT },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  label: {
    position: 'absolute',
    paddingHorizontal: spacing[4],
    color: NOW_WHITE,
    fontFamily: fonts.mono600,
    fontSize: 9,
    lineHeight: 14,
  },
});
