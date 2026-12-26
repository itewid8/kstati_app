/**
 * Полоса над сеткой (на весь день, многодневное, план): скругление 4, мягкая заливка цветом людей, кромка 3px слева,
 * название и приглушённая подпись (Geist SemiBold) в одну строку; не влезает — бегущая строка (Marquee).
 * Размер с lines > 1 (неделя) — вместо бегущей строки перенос до lines строк с многоточием.
 * С rangeLabel — плашка 26px: название с многоточием слева, справа диапазон, который всегда виден целиком.
 * Строка рисуется, только если полоса вмещает её по высоте целиком (fitTextLines).
 */
import { memo } from 'react';
import { immediatePress, type PressStart } from './useDragMove';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import { fitTextLines } from '@/lib/calendarLayout';
import type { TaskKind } from '@/lib/types';
import { Hatch, Icon, LONG_PRESS_MS, Marquee, fonts, tint, useLift, useTheme, type LiftHandler } from '@/ui';
import { palettes, spacing, radius } from '@/ui/tokens';
import { EventMarks } from './EventMarks';
import { PeopleFill, PeopleTip } from './PeopleColor';

export type AllDayBarSize = {
  height: number;
  fontSize: number;
  letterSpacing?: number;
  paddingLeft: number;
  /** Высота строки текста; нет — 1.2 кегля */
  lineHeight?: number;
  /** Наибольшее число строк названия; нет — одна бегущая строка */
  lines?: number;
  /** Отступ текста от верха полосы; нет — текст по центру */
  paddingTop?: number;
  /** Начертание Medium вместо SemiBold */
  medium?: boolean;
};

/** C-Week: 29px, Geist Medium 9.5/11.5, до двух строк */
export const WEEK_BAR: AllDayBarSize = { height: 29, fontSize: 9.5, letterSpacing: -0.15, paddingLeft: 4, paddingTop: 3, lineHeight: 11.5, lines: 2, medium: true };
/** C-Day: 22px, Geist SemiBold 11/15 */
export const DAY_BAR: AllDayBarSize = { height: 22, fontSize: 11, paddingLeft: 8, lineHeight: 15 };

const TIP = 3;
const PAD_RIGHT = 4;
/** Белая галочка на тёмно-зелёном: контраст около 5:1 в обеих темах */
const CHECK_BG = palettes.light.success;
const CHECK_INK = '#FFFFFF';
/** Высота компактной плашки с надписью диапазона (rangeLabel) */
const RANGE_HEIGHT = 26;
const RANGE_LINE = 14;
/** Кегль диапазона: на тесных ширинах чуть мельче, чтобы осталось место названию */
const rangeFontSize = (width: number) => (width < 300 ? 10 : width < 360 ? 10.5 : 11);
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
  /** Значки перед названием: сделано (белая галочка на зелёном квадрате), тип, общее дело, повтор */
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
  const paddingTop = range ? 0 : size.paddingTop ?? 0;
  const multiline = !range && (size.lines ?? 1) > 1;
  // При крупном шрифте оставляем только строки, которые помещаются целиком
  const lines = Math.max(1, Math.min(size.lines ?? 1, Math.floor((height - paddingTop) / rowHeight)));
  const markSize = Math.round(scaleFont(fontSize, scale));
  const checkSize = Math.min(markSize, rowHeight);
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
  const fits = fitTextLines(height - paddingTop, [{ lineHeight: rowHeight, lines: 1 }]).height > 0;
  const textStyle = [styles.title, size.medium && styles.medium, { fontSize, letterSpacing, lineHeight, color: ink }];
  const rowStyle = [styles.row, paddingTop > 0 && styles.rowTop];
  const label = range ? (
    <>
      <Text numberOfLines={1} ellipsizeMode="tail" style={[textStyle, styles.flex]}>
        {title}
      </Text>
      <Text numberOfLines={1} ellipsizeMode="clip" style={[styles.range, { fontSize: rangeFontSize(width), lineHeight: RANGE_LINE, color: c.muted }]}>
        {rangeLabel}
      </Text>
    </>
  ) : multiline ? (
    <Text numberOfLines={lines} ellipsizeMode="tail" style={[textStyle, styles.flex]}>
      {title}
      {meta ? <Text style={{ color: c.muted }}>{meta}</Text> : null}
    </Text>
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
        style={[styles.bar, styles.phone, { left: x, top: y, width, height, paddingLeft: Math.max(0, paddingLeft - 2), paddingTop: Math.max(0, paddingTop - 1), borderColor: c.muted, backgroundColor: tint(c.panel, 0.75) }]}
      >
        {fits ? (
          <View style={rowStyle}>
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
      style={[styles.bar, { left: x, top: y, width, height, paddingLeft, paddingTop, paddingRight: multiline ? spacing[1] : PAD_RIGHT }]}
    >
      <PeopleFill colors={colors} alpha={c.tintAlpha} />
      {props.hidden ? <Hatch /> : null}
      <PeopleTip colors={colors} width={TIP} />
      {fits ? (
        <View style={rowStyle}>
          {props.done ? (
            <View style={[styles.check, { width: markSize, height: rowHeight }]}>
              <View style={[styles.checkBox, { width: checkSize, height: checkSize }]}>
                <Icon name="check" size={checkSize} color={CHECK_INK} />
              </View>
            </View>
          ) : null}
          <EventMarks kind={props.kind} plan={props.plan} repeat={props.repeat} size={markSize} lineHeight={rowHeight} />
          {label}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  bar: { position: 'absolute', overflow: 'hidden', borderRadius: radius.compact, paddingRight: PAD_RIGHT },
  phone: { borderRadius: radius.compact, borderWidth: 1, borderStyle: 'dashed' },
  /** Место значка высотой в первую строку названия */
  check: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  checkBox: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.mark, backgroundColor: CHECK_BG },
  title: { fontFamily: fonts.sans600 },
  medium: { fontFamily: fonts.sans500 },
  rowTop: { alignItems: 'flex-start' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  flex: { flex: 1, minWidth: 0 },
  /** Надпись диапазона справа: всегда целиком, сжимается только название */
  range: { flexShrink: 0, marginLeft: spacing[3], fontFamily: fonts.sans500, letterSpacing: 0, fontVariant: ['tabular-nums'] },
});
