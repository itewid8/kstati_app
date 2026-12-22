/**
 * План — дело с подзадачами (C-Plan), вид «СЕТКА». Презентационный экран: план и его подзадачи приходят пропсами.
 *
 * Раскладка как в макете: панель «назад · подпись · + · …» (top 8), шапка плана с 58 (полоса цвета плана слева,
 * название 24/26, период и владелец, прогресс сегментами, переключатель СЕТКА / СПИСОК), под ней колонки дней
 * периода (x 40 … правое поле 16) с подписями и сеткой часов до верха навигации.
 * Видимые часы — hourRange по подзадачам (±1 ч). Пересекающиеся подзадачи одного дня стоят рядом (layoutDayLanes).
 * Сделанная подзадача — заливка вдвое бледнее, приглушённое название и галочка (место под неё есть всегда).
 */
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { dayNo, hourRange, layoutDayLanes, type DayMinute, type IsoDate, type LaneBlock } from '@/lib/calendarLayout';
import type { ID, PersonColor } from '@/lib/types';
import { BottomNav, IconButton, WIN, LONG_PRESS_MS, Marquee, fonts, size as S, space, tint, useLift, useTheme, type LiftTarget, type NavTab } from '@/ui';
import { NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { HourLines } from './components/HourLines';
import { useLongPressId } from './components/longPress';
import { WEEKDAYS, addDays, pad2, parts, timeRange, weekday } from './format';

export type PlanStepEvent = {
  id: ID;
  title: string;
  /** «Ласточка, вагон 5» — видно, если блок не ниже 40px */
  note?: string;
  date: IsoDate;
  start: DayMinute;
  end: DayMinute;
  done?: boolean;
};

export type PlanMode = 'grid' | 'list';

export type PlanScreenProps = {
  /** «ПЛАН · МЫ С КАРИНОЙ» */
  caption: string;
  /** Неразрывные пробелы в названии сохраняются: «Командировка в Казань» */
  title: string;
  color: PersonColor;
  /** «7 ОКТ 06:00 → 9 ОКТ 15:00» */
  rangeLabel: string;
  /** «КАРИНА» */
  ownerLabel: string;
  /** Период плана — колонки сетки */
  startDate: IsoDate;
  endDate: IsoDate;
  steps: readonly PlanStepEvent[];
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onAddStep?: () => void;
  /** «＋» в нижней навигации — новое дело (как в календаре) */
  onAdd?: () => void;
  onMore?: () => void;
  /** Переключатель СЕТКА / СПИСОК: список рисует другой экран */
  onChangeMode?: (mode: PlanMode) => void;
  onOpenStep?: (id: ID) => void;
  /** Удержание подзадачи (быстрые действия): id и нажатый блок */
  onLongPressStep?: (id: ID, lift: LiftTarget) => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const P = {
  headerTop: 58,
  /** Высота шапки до измерения (одна строка названия) и зазор до колонок */
  headerFallback: 120,
  headerGap: 2,
  gridLeft: 40,
  gridRight: space.side,
  hourLabelLeft: space.side,
  /** От верха колонок: подписи дней, первая линия часов (она же разделитель) */
  labelTop: 4,
  gridTop: 24,
  segment: 4,
  /** Видимая плашка переключателя и её зона нажатия */
  toggle: 32,
  toggleHit: 44,
  /** Галочка видна, если блок не уже */
  checkMinW: 64,
  /** Описание видно, если блок не ниже */
  noteMinH: 40,
} as const;
const DONE_FACTOR = 0.5;
const TIP = 1.5;

type StepProps = {
  step: PlanStepEvent;
  lane: LaneBlock;
  x: number;
  y: number;
  color: string;
  onOpenStep?: (id: ID) => void;
  onLongPressStep?: (id: ID, lift: LiftTarget) => void;
};

const PlanStepBlock = memo(function PlanStepBlock(props: StepProps) {
  const { step, lane, x, y, color, onOpenStep, onLongPressStep } = props;
  const { c } = useTheme();
  const open = useCallback(() => onOpenStep?.(step.id), [onOpenStep, step.id]);
  const hold = useLongPressId(step.id, onLongPressStep);
  // Копия — в начале координат рамки
  const lift = useLift(hold, 'block', () => <PlanStepBlock {...props} x={-lane.x} y={-lane.y} onOpenStep={undefined} onLongPressStep={undefined} />);
  const time = timeRange(step);
  const hasCheckSlot = lane.w >= P.checkMinW;
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole="button"
      accessibilityLabel={`${step.title}, ${time}`}
      accessibilityState={{ checked: !!step.done }}
      onPress={onOpenStep ? open : undefined}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      style={[
        styles.step,
        {
          left: x + lane.x,
          top: y + lane.y,
          width: lane.w,
          height: lane.h,
          paddingRight: hasCheckSlot ? 18 : 4,
          backgroundColor: tint(color, step.done ? c.tintAlpha * DONE_FACTOR : c.tintAlpha),
        },
      ]}
    >
      <View style={[styles.tip, { backgroundColor: color }]} />
      {step.done && hasCheckSlot ? <Text style={[styles.check, { color: c.text }]}>✓</Text> : null}
      <Text style={[styles.stepTitle, { color: step.done ? c.muted : c.text }]}>{step.title}</Text>
      <Text style={[styles.stepTime, { color: c.text }]}>{time}</Text>
      {step.note && lane.h >= P.noteMinH ? <Text style={[styles.stepNote, { color: c.muted }]}>{step.note}</Text> : null}
    </Pressable>
  );
});

export const PlanScreen = memo(function PlanScreen(props: PlanScreenProps) {
  const {
    caption,
    title,
    color,
    rangeLabel,
    ownerLabel,
    startDate,
    endDate,
    steps,
    insets = NO_INSETS,
    onBack,
    onAddStep,
    onAdd,
    onMore,
    onChangeMode,
    onOpenStep,
    onLongPressStep,
    onNavigate,
    onRec,
  } = props;
  const { c, person } = useTheme();
  const [screen, onLayout] = useScreenSize();
  const [headerH, setHeaderH] = useState<number>(P.headerFallback);
  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => setHeaderH(e.nativeEvent.layout.height), []);
  const fill = person(color);
  const top = insets.top;

  const days = useMemo(() => {
    const n = Math.max(1, dayNo(endDate) - dayNo(startDate) + 1);
    return Array.from({ length: n }, (_, i) => addDays(startDate, i));
  }, [startDate, endDate]);
  const done = steps.filter((s) => s.done).length;

  const gx = P.gridLeft;
  const col = (screen.width - P.gridLeft - P.gridRight) / days.length;
  const colTop = top + P.headerTop + headerH + P.headerGap;
  const gridY = colTop + P.gridTop;
  const gridBottom = screen.height - insets.bottom - S.contentBottom - WIN.bottom;

  const range = useMemo(() => hourRange(steps), [steps]);
  const hourPx = Math.max(1, gridBottom - gridY) / (range.hEnd - range.h0);
  const lanes = useMemo(
    () =>
      days.map((d) => {
        const list = steps.filter((s) => s.date === d).sort((a, b) => a.start - b.start);
        return { list, blocks: layoutDayLanes(list, { width: col, hourPx, h0: range.h0, hEnd: range.hEnd }) };
      }),
    [days, steps, col, hourPx, range],
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]} onLayout={onLayout}>
      {days.map((d, i) => (
        <View key={d} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View
            style={[
              styles.abs,
              { left: gx + i * col, width: col, top: colTop, height: gridBottom - colTop },
              i % 2 === 1 && { backgroundColor: c.alt },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.abs, styles.dayLabel, { left: gx + i * col, width: col, top: colTop + P.labelTop, color: c.text }]}
          >
            <Text style={[styles.weekday, { color: c.muted }]}>{`${WEEKDAYS[weekday(d)]} `.toLowerCase()}</Text>
            {pad2(parts(d).d)}
          </Text>
        </View>
      ))}

      <HourLines
        top={gridY}
        hourPx={hourPx}
        h0={range.h0}
        hEnd={range.hEnd}
        lineLeft={P.gridLeft}
        lineRight={P.gridRight}
        labelLeft={P.hourLabelLeft}
        labelStyle={styles.hourLabel}
      />

      {lanes.map(({ list, blocks }, i) =>
        blocks.map((lane) => {
          const step = list.find((s) => s.id === lane.id);
          return step ? (
            <PlanStepBlock
              key={lane.id}
              step={step}
              lane={lane}
              x={gx + i * col}
              y={gridY}
              color={fill}
              onOpenStep={onOpenStep}
              onLongPressStep={onLongPressStep}
            />
          ) : null;
        }),
      )}

      <View style={[styles.side, styles.bar, { top: top + S.topBarTop }]}>
        <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel="Назад" onPress={onBack} />
        <Marquee style={[styles.caption, styles.flex, { color: c.muted }]}>
          {caption}
        </Marquee>
        <IconButton icon="plus" iconSize={S.iconSmall} accessibilityLabel="Добавить подзадачу" onPress={onAddStep} />
        <IconButton icon="dots" iconSize={S.iconSmall} accessibilityLabel="Ещё" onPress={onMore} />
      </View>

      <View style={[styles.side, { top: top + P.headerTop }]} onLayout={onHeaderLayout}>
        <View style={styles.head}>
          <View style={[styles.headStrip, { backgroundColor: fill }]} />
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={[styles.meta, { color: c.text }]}>
            {`${rangeLabel} · `}
            <Text style={{ color: c.muted }}>{ownerLabel}</Text>
          </Text>
        </View>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Сделано ${done} из ${steps.length}`}
          accessibilityValue={{ min: 0, max: steps.length, now: done }}
          style={styles.progress}
        >
          {steps.map((s, i) => (
            <View
              key={s.id}
              style={[styles.segment, { backgroundColor: i < done ? fill : c.hair }]}
            />
          ))}
          <Text style={[styles.progressText, { color: c.text }]}>{`${done}/${steps.length}`}</Text>
        </View>
        <View accessibilityRole="tablist" style={styles.modes}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: true }}
            onPress={onChangeMode ? () => onChangeMode('grid') : undefined}
            style={styles.mode}
          >
            <View style={[styles.modePill, { backgroundColor: c.alt }]}>
              <Text style={[styles.modeText, { color: c.text }]}>Сетка</Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: false }}
            onPress={onChangeMode ? () => onChangeMode('list') : undefined}
            style={styles.mode}
          >
            <View style={styles.modePill}>
              <Text style={[styles.modeText, { color: c.muted }]}>Список</Text>
            </View>
          </Pressable>
        </View>
      </View>

      <BottomNav active="tasks" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.side, { bottom: insets.bottom + S.navBottom }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  abs: { position: 'absolute' },
  side: { position: 'absolute', left: space.side, right: space.side },
  flex: { flex: 1 },
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: space.barGap },
  head: { paddingLeft: 10 },
  caption: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  headStrip: { position: 'absolute', left: 0, top: 2, bottom: 1, width: S.strip, borderRadius: 2 },
  title: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  meta: { marginTop: 2, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  progress: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  segment: { flex: 1, height: P.segment, borderRadius: P.segment / 2 },
  progressText: { marginLeft: 6, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'] },
  modes: { marginTop: 4, flexDirection: 'row', gap: 4 },
  mode: { height: P.toggleHit, justifyContent: 'center' },
  modePill: { height: P.toggle, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center' },
  modeText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  dayLabel: { paddingLeft: 4, fontFamily: fonts.sans600, fontSize: 12, lineHeight: 15 },
  weekday: { fontFamily: fonts.sans500, fontSize: 9.5 },
  hourLabel: { fontFamily: fonts.sans500, fontSize: 9.5, lineHeight: 11, letterSpacing: 0 },
  step: { position: 'absolute', overflow: 'hidden', borderRadius: 8, paddingTop: 3, paddingLeft: 7, gap: 1 },
  tip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: TIP },
  check: { position: 'absolute', top: 3, right: 5, fontFamily: fonts.sans600, fontSize: 11, lineHeight: 13 },
  stepTitle: { fontFamily: fonts.sans600, fontSize: 11, lineHeight: 13 },
  stepTime: { fontFamily: fonts.sans500, fontSize: 9.5, lineHeight: 11 },
  stepNote: { fontFamily: fonts.sans400, fontSize: 9.5, lineHeight: 11 },
});
