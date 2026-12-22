/**
 * Полоса над сеткой (на весь день, многодневное, план): скругление 4, мягкая заливка цветом людей, кромка 3px слева,
 * название и приглушённая подпись (Geist SemiBold) в одну строку; не влезает — бегущая строка (Marquee).
 * С rangeLabel — плашка 26px: название с многоточием слева, отдельная надпись диапазона справа.
 * Строка рисуется, только если полоса вмещает её по высоте целиком (fitTextLines).
 */
import { memo } from 'react';
import { immediatePress, type PressStart } from './useDragMove';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import { fitTextLines } from '@/lib/calendarLayout';
import type { TaskKind } from '@/lib/types';
import { Hatch, Icon, LONG_PRESS_MS, Marquee, fonts, tint, useLift, useTheme, type LiftHandler } from '@/ui';
import { EventMarks } from './EventMarks';
import { PeopleFill, PeopleTip } from './PeopleColor';

export type AllDayBarSize = {
  height: number;
  fontSize: number;
  letterSpacing?: number;
  paddingLeft: number;
  /** Высота строки текста; нет — 1.2 кегля */
  lineHeight?: number;
};

/** C-Week: 20px, Geist SemiBold 8/11 */
export const WEEK_BAR: AllDayBarSize = { height: 20, fontSize: 8, letterSpacing: -0.08, paddingLeft: 6, lineHeight: 11 };
/** C-Day: 22px, Geist SemiBold 11/15 */
export const DAY_BAR: AllDayBarSize = { height: 22, fontSize: 11, paddingLeft: 8, lineHeight: 15 };

const TIP = 3;
const RADIUS = 4;
const PAD_RIGHT = 4;
/** Высота компактной плашки с надписью диапазона (rangeLabel) */
const RANGE_HEIGHT = 26;
/** Без lineHeight в размере строке нужно хотя бы 1.2 кегля (line-height: normal) */
const LINE = 1.2;

type Props = {
  x: number;
  y: number;
  width: number;
  size: AllDayBarSize;
  title: string;
  /** Подпись сразу за названием вместе с разделителем: « · 8–10 окт» */
  meta?: string;
  /** Необязательно: компактная плашка 26px, справа отдельная надпись «обе даты и время» */
  rangeLabel?: string;
  colors: readonly string[];
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  /** Значки перед названием: сделано (зелёная галочка), тип, общее дело, повтор */
  kind?: TaskKind;
  done?: boolean;
  plan?: boolean;
  repeat?: boolean;
  /** Событие календаря телефона: пунктир, без цвета людей, значок телефона */
  phone?: boolean;
  onPress?: () => void;
  onPressIn?: PressStart;
  /** Удержание: полоса отдаёт своё место в окне и копию (быстрые действия) */
  onLongPress?: LiftHandler;
};

export const AllDayBar = memo(function AllDayBar(props: Props) {
  const { x, y, width, size, title, meta, rangeLabel, colors, onPress, onLongPress } = props;
  const { c } = useTheme();
  const { fontSize, letterSpacing, paddingLeft } = size;
  const range = !!rangeLabel;
  const height = range ? RANGE_HEIGHT : size.height;
  const lineHeight = size.lineHeight ?? fontSize * LINE;
  const scale = useUiScale();
  const scaleFont = useFontScaler();
  const rowHeight = Math.round(scaleFont(lineHeight, scale));
  const markSize = Math.round(scaleFont(fontSize, scale));
  const ink = props.done || props.phone ? c.muted : c.text;
  const a11y = [
    props.phone ? `Из телефона: ${title}` : title,
    rangeLabel ?? meta?.replace('·', '').trim(),
    props.done ? 'сделано' : '',
    props.hidden ? 'скрыто от группы' : '',
  ]
    .filter(Boolean)
    .join(', ');
  const lift = useLift(onLongPress, 'block', () => <AllDayBar {...props} x={0} y={0} onPress={undefined} onLongPress={undefined} />);
  const fits = fitTextLines(height, [{ lineHeight: rowHeight, lines: 1 }]).height > 0;
  const textStyle = [styles.title, { fontSize, letterSpacing, lineHeight, color: ink }];
  const label = range ? (
    <>
      <Text numberOfLines={1} ellipsizeMode="tail" style={[textStyle, styles.flex]}>
        {title}
      </Text>
      <Text numberOfLines={1} style={[textStyle, styles.range, { color: c.muted }]}>
        {rangeLabel}
      </Text>
    </>
  ) : (
    <Marquee style={[textStyle, styles.flex]}>
      {title}
      {meta ? <Text style={{ color: c.muted }}>{meta}</Text> : null}
    </Marquee>
  );
  if (props.phone) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y}
        onPress={onPress}
        style={[styles.bar, styles.phone, { left: x, top: y, width, height, paddingLeft: Math.max(0, paddingLeft - 2), borderColor: c.muted, backgroundColor: tint(c.panel, 0.75) }]}
      >
        {fits ? (
          <View style={styles.row}>
            <Icon name="phone" size={markSize} color={c.muted} />
            {label}
          </View>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      {...immediatePress}
      onPressIn={props.onPressIn}
      onPress={onPress}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      style={[styles.bar, { left: x, top: y, width, height, paddingLeft }]}
    >
      <PeopleFill colors={colors} alpha={c.tintAlpha} />
      {props.hidden ? <Hatch /> : null}
      <PeopleTip colors={colors} width={TIP} />
      {fits ? (
        <View style={styles.row}>
          {props.done ? <Icon name="check" size={markSize} color={c.success} /> : null}
          <EventMarks kind={props.kind} plan={props.plan} repeat={props.repeat} size={markSize} lineHeight={rowHeight} />
          {label}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  bar: { position: 'absolute', overflow: 'hidden', borderRadius: RADIUS, paddingRight: PAD_RIGHT },
  phone: { borderWidth: 1, borderStyle: 'dashed' },
  title: { fontFamily: fonts.sans600 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 3 },
  flex: { flex: 1, minWidth: 0 },
  /** Надпись диапазона справа: не сжимается до нечитаемого, но оставляет место названию */
  range: { flexShrink: 0, maxWidth: '62%', marginLeft: 3, fontVariant: ['tabular-nums'] },
});
