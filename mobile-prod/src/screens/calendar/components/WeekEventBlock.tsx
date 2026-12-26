/** Дело недели. Время остаётся видимым при сокращении названия.
 * Контур задаётся раскладкой, полосы и заливка показывают участников. */
import { immediatePress, type PressStart } from './useDragMove';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import Svg, { ClipPath, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { COLUMN, fitTextLines, textRoom, timeOptions, titlePlan, type ColumnBlock, type TimeRow } from '@/lib/calendarLayout';
import type { TaskKind } from '@/lib/types';
import { useHatchId, HatchPattern, Icon, LONG_PRESS_MS, Marquee, fonts, useLift, useTheme, type LiftHandler } from '@/ui';
import { palettes, radius } from '@/ui/tokens';
import { EventMarks } from './EventMarks';
import { hardStops, useSvgId } from './PeopleColor';
import { useTextLines } from './useTextLines';

/** Обводка края 4px, половина обрезается контуром — видимая полоса 2px */
const EDGE_STROKE = 4;
/** Отступ текста от правого края блока */
const TEXT_RIGHT = 1;
const EPS = 1e-3;
/** Кегли до редизайна, до применения пользовательского масштаба. */
const TITLE_SIZE = 8;
const TITLE_TRACKING = -0.08;
const MONO_SIZE = 7;
const MONO_TRACKING = -0.14;
const MARK = 7;
const MARK_GAP = 2;
/** Галочка «сделано» перед названием */
const CHECK = 8;
const CHECK_GAP = 2;
/** Белая галочка на тёмно-зелёном: контраст около 5:1 в обеих темах */
const CHECK_BG = palettes.light.success;
const CHECK_INK = '#FFFFFF';
const LINE = { title: 9.5, mono: 8.5 } as const;
const GAP = 1;

/** Одна и та же высота строки при расчёте мест для соседних дел и при выводе. */
export function useWeekLineHeights() {
  const scale = useUiScale();
  const scaleFont = useFontScaler();
  return useMemo(() => {
    // При 100% ScaledText сохраняет дробную высоту без округления.
    const line = (px: number) => scale === 100 ? px : Math.round(scaleFont(px, scale));
    return [line(LINE.title), line(LINE.mono), line(LINE.mono)] as const;
  }, [scale, scaleFont]);
}

/**
 * Название (titlePlan): переносится по словам, слово шире колонки — по слогам с дефисом (мягкие переносы);
 * если и слог не влезает — одна бегущая строка. Обычный перенос телефона по буквам не нужен — ширина считается заранее
 */
type TitleProps = { maxLines: number; title: string; width: number; color: string; onLayout?: (e: LayoutChangeEvent) => void };

const Title = memo(function Title({ title, width, color, onLayout, maxLines }: TitleProps) {
  const scaleFont = useFontScaler();
  const size = scaleFont(TITLE_SIZE, useUiScale());
  const plan = useMemo(() => titlePlan(title, width, size, TITLE_TRACKING), [title, width, size]);
  const style = [styles.title, { color }];
  if (plan.marquee)
    return (
      <View onLayout={onLayout} style={{ width }}>
        <Marquee style={style}>{title}</Marquee>
      </View>
    );
  return (
    <Text numberOfLines={maxLines} onLayout={onLayout} android_hyphenationFrequency="normal" style={[style, { width }]}>
      {plan.text}
    </Text>
  );
});

type Props = {
  /** Левый верхний угол колонки дня на экране */
  colX: number;
  gridY: number;
  block: ColumnBlock;
  title: string;
  /** «09:30–10:30» */
  time: string;
  /** Участники и название плана */
  who: string;
  done?: boolean;
  /** Значки в строке времени: тип и повтор (и галочка «сделано») */
  kind?: TaskKind;
  repeat?: boolean;
  colors: readonly string[];
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  onPress?: () => void;
  onPressIn?: PressStart;
  /** Удержание: блок отдаёт своё место в окне и копию (быстрые действия) */
  onLongPress?: LiftHandler;
};

export const WeekEventBlock = memo(function WeekEventBlock(props: Props) {
  const { colX, gridY, block, title, time, who, done, colors, onPress, onLongPress } = props;
  const { c } = useTheme();
  const ink = done ? c.muted : c.text;
  const a11y = [title, time, who, done ? 'сделано' : '', props.hidden ? 'скрыто от группы' : ''].filter(Boolean).join(', ');
  // Копия — в начале координат рамки: колонка и сетка сдвинуты на положение блока
  const lift = useLift(onLongPress, 'block', () => (
    <WeekEventBlock {...props} colX={-block.x} gridY={-block.y} onPress={undefined} onLongPress={undefined} />
  ));
  const fid = useSvgId('wf');
  const tid = useSvgId('wt');
  const cid = useSvgId('wc');
  const hid = useHatchId();
  const { x, y, w, h, bands, path, edgePath, textInsetTop, textInsetLeft } = block;
  const multi = colors.length > 1;
  const textWidth = Math.max(0, w - textInsetLeft - TEXT_RIGHT);
  /** Галочка «сделано» стоит перед названием и забирает у него ширину */
  const titleWidth = Math.max(0, textWidth - (done ? CHECK + CHECK_GAP : 0));

  const scale = useUiScale();
  const scaleFont = useFontScaler();
  const monoSize = scaleFont(MONO_SIZE, scale);
  const heights = useWeekLineHeights();
  const [titleHeight, monoHeight] = heights;
  // При мелком масштабе строка ниже значка — квадрат не должен обрезаться
  const checkSize = Math.min(CHECK, titleHeight);
  const [lines, measure] = useTextLines(heights);
  // Значки стоят перед первой строкой времени.
  const marks = [props.kind && props.kind !== 'task', props.repeat].filter(Boolean).length;
  const marksW = marks ? marks * MARK + (marks - 1) * MARK_GAP + MARK_GAP : 0;
  const options = useMemo(() => timeOptions(time, textWidth, marksW, monoSize, MONO_TRACKING), [time, textWidth, marksW, monoSize]);
  const room = textRoom(bands, textInsetTop, COLUMN.STRIP);
  // Резервируем место под время вместе с отступом между строками.
  const titleLimit = (timeN: number) => Math.max(1, Math.floor((room - timeN * monoHeight - (timeN ? GAP : 0)) / titleHeight));
  const segs = (timeN: number) => [
    { lineHeight: titleHeight, lines: Math.min(lines[0] ?? 1, titleLimit(timeN)) },
    { lineHeight: monoHeight, lines: timeN, gapBefore: GAP },
    { lineHeight: monoHeight, lines: who ? (lines[2] ?? 1) : 0, gapBefore: GAP },
  ];
  // Сначала пробуем весь интервал. В короткой карточке оставляем хотя бы начало.
  let rows: TimeRow[] = [];
  let fit = fitTextLines(room, segs(0));
  for (const opt of options) {
    const f = fitTextLines(room, segs(opt.length));
    if (f.lines[1] === opt.length) {
      rows = opt;
      fit = f;
      break;
    }
  }
  if (!rows.some((r) => r.text)) {
    const start = options.find((opt) => opt.length > 1 && opt[0]?.text && opt[1]?.text)?.[0];
    const one = fitTextLines(room, segs(1));
    if (start && one.lines[1]) {
      rows = [start];
      fit = one;
    }
  }
  /** Текст рисуется в каждой широкой полосе; меряется только в первой */
  const firstText = bands.findIndex((b) => b.right - b.left > COLUMN.STRIP + EPS);
  const text = (measured: boolean) => (
    <View style={[styles.text, { width: textWidth, height: fit.height }]}>
      <View style={styles.titleRow}>
        {done ? (
          <View style={[styles.check, { height: titleHeight }]}>
            <View style={[styles.checkBox, { width: checkSize, height: checkSize }]}>
              <Icon name="check" size={checkSize} color={CHECK_INK} />
            </View>
          </View>
        ) : null}
        <Title maxLines={titleLimit(rows.length)} title={title} width={titleWidth} color={ink} onLayout={measured ? measure[0] : undefined} />
      </View>
      {rows.length && fit.lines[1] ? (
        <View>
          {rows.map((r, i) => (
            <View key={i} style={[styles.timeRow, { height: monoHeight }]}>
              {r.marks ? <EventMarks kind={props.kind} repeat={props.repeat} size={MARK} lineHeight={monoHeight} /> : null}
              {r.text ? (
                <Text numberOfLines={1} style={[styles.time, { color: ink }]}>
                  {r.text}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {fit.lines[2] ? (
        <Text onLayout={measured ? measure[2] : undefined} style={[styles.mono, { color: c.muted }]}>
          {who}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View ref={lift.ref} pointerEvents="box-none" style={[styles.block, { left: colX + x, top: gridY + y, width: w, height: h }]}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          {multi ? (
            <LinearGradient id={fid} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={w} y2="0">
              {colors.map((col, i) => (
                <Stop key={i} offset={i / (colors.length - 1)} stopColor={col} stopOpacity={c.tintAlpha} />
              ))}
            </LinearGradient>
          ) : null}
          {multi ? (
            <LinearGradient id={tid} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={h}>
              {hardStops(colors).flatMap(([col, a, b], i) => [
                <Stop key={`${i}a`} offset={a} stopColor={col} />,
                <Stop key={`${i}b`} offset={b} stopColor={col} />,
              ])}
            </LinearGradient>
          ) : null}
          <ClipPath id={cid}>
            <Path d={path} />
          </ClipPath>
          {props.hidden ? <HatchPattern id={hid} color={c.text} /> : null}
        </Defs>
        <Path d={path} fill={multi ? `url(#${fid})` : colors[0]} fillOpacity={multi ? 1 : c.tintAlpha} />
        {props.hidden ? <Path d={path} fill={`url(#${hid})`} /> : null}
        <Path
          d={edgePath}
          fill="none"
          stroke={multi ? `url(#${tid})` : colors[0]}
          strokeWidth={EDGE_STROKE}
          clipPath={`url(#${cid})`}
        />
      </Svg>
      {bands.map((b, i) => {
        const bw = b.right - b.left;
        return (
          <Pressable
            key={i}
            accessible={i === 0}
            accessibilityRole="button"
            accessibilityLabel={i === 0 ? a11y : undefined}
            {...immediatePress}
            onPressIn={props.onPressIn}
            onPress={onPress}
            onLongPress={lift.onLongPress}
            {...lift.menu}
            delayLongPress={LONG_PRESS_MS}
            style={[styles.band, { left: b.left, top: b.y0, width: bw, height: b.y1 - b.y0 }]}
          >
            {fit.height > 0 && bw > COLUMN.STRIP + EPS ? (
              <View style={[styles.shift, { left: textInsetLeft - b.left, top: textInsetTop - b.y0 }]}>{text(i === firstText)}</View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  block: { overflow: 'hidden', borderRadius: radius.compact, position: 'absolute' },
  band: { position: 'absolute', overflow: 'hidden' },
  shift: { position: 'absolute' },
  /** Окно текста высотой в целые строки: что ниже — не видно */
  text: { overflow: 'hidden', gap: GAP },
  title: { fontFamily: fonts.sans600, fontSize: TITLE_SIZE, lineHeight: LINE.title, letterSpacing: TITLE_TRACKING },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: CHECK_GAP },
  check: { width: CHECK, height: LINE.title, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  checkBox: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.mark, backgroundColor: CHECK_BG },
  timeRow: { flexShrink: 0, flexDirection: 'row', alignItems: 'flex-start', gap: MARK_GAP },
  /** Время не шире колонки: при нехватке — многоточие, а не наезд */
  time: { flexShrink: 1, minWidth: 0, fontFamily: fonts.mono400, fontSize: MONO_SIZE, lineHeight: LINE.mono, letterSpacing: MONO_TRACKING, fontVariant: ['tabular-nums'] },
  mono: { flexShrink: 0, fontFamily: fonts.mono400, fontSize: MONO_SIZE, lineHeight: LINE.mono, letterSpacing: MONO_TRACKING },
});
