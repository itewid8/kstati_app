/**
 * Дело в дне (C-Day): прямоугольник дорожки из layoutDayLanes, скругление 5, мягкая заливка цветом людей, кромка 3px слева.
 * Название у верхнего края; сделано — тёмно-зелёный квадрат с белой галочкой, текст приглушён.
 * Строки: название + время справа, описание, кто (заглавными). Рисуются только строки, которые влезают
 * в блок целиком (fitTextLines): у короткого дела нет обрезанного по высоте текста.
 */
import { immediatePress, type PressStart } from './useDragMove';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import { fitTextLines } from '@/lib/calendarLayout';
import type { TaskKind } from '@/lib/types';
import { Hatch, Icon, LONG_PRESS_MS, fonts, useLift, useTheme, type LiftHandler } from '@/ui';
import { palettes, radius, spacing } from '@/ui/tokens';
import { EventMarks } from './EventMarks';
import { PeopleFill, PeopleTip } from './PeopleColor';
import { useTextLines } from './useTextLines';

const TIP = 3;
/** Отступ сверху; в низком блоке сжимается до PAD_TOP_MIN, чтобы название и время влезли целиком */
const PAD_TOP = 7;
const PAD_TOP_MIN = 2;
/** Отступ текста от левого края блока (вместе с кромкой); в узком блоке меньше */
const PAD_LEFT = 10;
const PAD_LEFT_NARROW = TIP + 4;
const NARROW = 72;
const PAD_RIGHT = 4;
const HEAD_GAP = 4;
const MARK_GAP = 3;
const GAP = 1;
const TIME_SIZE = 11;
const LINE = { head: 14, note: 13, who: 11 } as const;
/** «Сделано»: зелёный квадрат и белая галочка в нём */
const CHECK_BOX = 12;
const CHECK = 9;
const CHECK_INK = '#FFFFFF';
/** Значок повтора в строке времени */
const MARK = 10;
/** Меньше места названию рядом со временем — время уходит строкой под название */
const MIN_TITLE = 56;

type Props = {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  time: string;
  note?: string;
  /** Участники дела */
  who: string;
  done?: boolean;
  colors: readonly string[];
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  /** Значки в строке времени: сделано, тип, повтор */
  kind?: TaskKind;
  repeat?: boolean;
  onPress?: () => void;
  onPressIn?: PressStart;
  /** Удержание: блок отдаёт своё место в окне и копию (быстрые действия) */
  onLongPress?: LiftHandler;
};

export const DayEventBlock = memo(function DayEventBlock(props: Props) {
  const { x, y, width, height, title, time, note, who, done, colors, onPress, onLongPress } = props;
  const { c } = useTheme();
  const ink = done ? c.muted : c.text;
  const a11y = [title, time, note, who, done ? 'сделано' : '', props.hidden ? 'скрыто от группы' : ''].filter(Boolean).join(', ');
  const scale = useUiScale();
  const scaleFont = useFontScaler();
  const padLeft = width >= NARROW ? PAD_LEFT : PAD_LEFT_NARROW;
  const marksW = (done ? CHECK_BOX + MARK_GAP : 0) + (props.repeat ? MARK + MARK_GAP : 0);
  const timeW = time.length * scaleFont(TIME_SIZE, scale) * 0.6;
  const stack = width - padLeft - PAD_RIGHT - HEAD_GAP - marksW - timeW < Math.max(scaleFont(MIN_TITLE, scale), Math.min(title.length, 16) * scaleFont(TIME_SIZE, scale) * 0.62);
  const lift = useLift(onLongPress, 'block', () => <DayEventBlock {...props} x={0} y={0} onPress={undefined} onLongPress={undefined} />);
  const heights = useMemo(() => [
    Math.round(scaleFont(LINE.head, scale)),
    Math.round(scaleFont(LINE.note, scale)),
    Math.round(scaleFont(LINE.who, scale)),
  ] as const, [scale, scaleFont]);
  const [headHeight, noteHeight, whoHeight] = heights;
  const padTop = Math.max(PAD_TOP_MIN, Math.min(PAD_TOP, height - headHeight * (stack ? 2 : 1)));
  const [lines, measure] = useTextLines(heights);
  const fit = fitTextLines(height - padTop, [
    { lineHeight: headHeight, lines: lines[0] },
    { lineHeight: noteHeight, lines: note ? lines[1] : 0, gapBefore: GAP },
    { lineHeight: whoHeight, lines: who ? lines[2] : 0, gapBefore: GAP },
  ]);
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
      style={[styles.block, { left: x, top: y, width, height, paddingTop: padTop, paddingLeft: padLeft }]}
    >
      <PeopleFill colors={colors} alpha={c.tintAlpha} />
      {props.hidden ? <Hatch /> : null}
      <PeopleTip colors={colors} width={TIP} />
      {fit.height > 0 ? (
        <View style={[styles.text, { height: fit.height }]}>
          <View onLayout={measure[0]} style={stack ? styles.headStack : styles.head}>
            <View style={stack ? styles.titleStack : styles.titleRow}>
              {done ? (
                <View style={[styles.check, { height: headHeight }]}>
                  <View style={[styles.checkBox, { backgroundColor: palettes.light.success }]}>
                    <Icon name="check" size={CHECK} color={CHECK_INK} />
                  </View>
                </View>
              ) : null}
              <Text numberOfLines={Math.max(1, Math.floor((height - padTop) / headHeight) - (stack ? 1 : 0))}
                style={[styles.title, { color: ink }]}>{title}</Text>
            </View>
            <View style={styles.timeRow}>
              <EventMarks kind={props.kind} repeat={props.repeat} size={MARK} lineHeight={headHeight} />
              <Text numberOfLines={1} style={[styles.time, { color: ink }]}>
                {time}
              </Text>
            </View>
          </View>
          {fit.lines[1] ? (
            <Text onLayout={measure[1]} style={[styles.note, { color: c.muted }]}>
              {note}
            </Text>
          ) : null}
          {fit.lines[2] ? (
            <Text onLayout={measure[2]} style={[styles.who, { color: c.muted }]}>
              {who}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  block: { position: 'absolute', overflow: 'hidden', justifyContent: 'flex-start', borderRadius: radius.compact, paddingRight: PAD_RIGHT },
  /** Окно текста высотой в целые строки: что ниже — не видно */
  text: { overflow: 'hidden', gap: GAP },
  head: { flexShrink: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: HEAD_GAP },
  /** Узкий блок: время строкой под названием */
  headStack: { flexShrink: 0 },
  titleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  titleStack: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  timeRow: { flexShrink: 0, flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  check: { height: LINE.head, justifyContent: 'center', flexShrink: 0 },
  checkBox: { width: CHECK_BOX, height: CHECK_BOX, alignItems: 'center', borderRadius: radius.mark, justifyContent: 'center' },
  title: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 12, lineHeight: LINE.head },
  time: { flexShrink: 1, minWidth: 0, fontFamily: fonts.mono500, fontSize: TIME_SIZE, lineHeight: LINE.head, fontVariant: ['tabular-nums'] },
  note: { flexShrink: 0, fontFamily: fonts.sans400, fontSize: 10.5, lineHeight: LINE.note },
  who: { flexShrink: 0, fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.36, lineHeight: LINE.who },
});
