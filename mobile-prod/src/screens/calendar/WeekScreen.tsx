/** Календарь недели. Шапка фиксирована, под ней прокручиваются полосы и сетка часов.
 * Дела с одновременным началом делят ширину колонки, остальные пересекающиеся располагаются одно под другим;
 * на карточках фактическое время. */
import { useDensity } from '@/ui/density';
import { memo, useCallback, useContext, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  fullDayGrid,
  hourRange,
  layoutWeekColumn,
  layoutPhoneColumn,
  minuteToY, morningStart,
  packAllDayBars,
  type ColumnBlock,
  type DayMinute,
  type IsoDate,
} from '@/lib/calendarLayout';
import type { ID } from '@/lib/types';
import { WIN, useDesktop, useTheme, type LiftTarget } from '@/ui';
import { AllDayBar, WEEK_BAR } from './components/AllDayBar';
import { CAL, CalendarScaffold, NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { useScheduleScroll } from './components/useScheduleScroll';
import { EmptySlot } from './components/EmptySlot';
import { HourLines } from './components/HourLines';
import { NowMarker, nowOffsetIn } from './components/NowMarker';
import { usePeopleColors, usePeopleMap } from './components/PeopleColor';
import { PeriodArrows, PeriodNote, PeriodTitle, TodayButton, WeekStrip } from './components/PeriodBar';
import { PersonTabs } from './components/PersonTabs';
import { useLongPressId } from './components/longPress';
import { CalendarDragging, CalendarTouch, type PressStart, useDragMove } from './components/useDragMove';
import { PhoneBlock, WEEK_PHONE } from './components/PhoneBlock';
import { useWeekLineHeights, WeekEventBlock } from './components/WeekEventBlock';
import { MONTHS_SHORT, addDays, namesOf, pad2, parts, peopleOf, timeRange } from './format';
import type { CalendarBar, CalendarChromeProps, CalendarPerson, PersonFilterProps, PhoneLayerProps, PhoneSlot, TimedEvent } from './types';
import { spacing } from '@/ui/tokens';

export type WeekScreenProps = CalendarChromeProps &
  PersonFilterProps &
  PhoneLayerProps & {
    /** События календаря телефона со временем по дням */
    phone?: Readonly<Record<IsoDate, readonly PhoneSlot[]>>;
    /** Понедельник недели */
    weekStart: IsoDate;
    /** Сегодня: красное число в шапке и линия «сейчас» в его колонке */
    selectedDate?: IsoDate;
    today?: IsoDate;
    /** Текущее время, минуты от полуночи (вместе с today) */
    now?: DayMinute;
    entry?: number;
    bars: readonly CalendarBar[];
    /** Дела со временем по дням недели */
    events: Readonly<Record<IsoDate, readonly TimedEvent[]>>;

    onPrev?: () => void;
    onNext?: () => void;
    onToday?: () => void;
    onOpenDay?: (date: IsoDate) => void;
    onOpenEvent?: (id: ID) => void;
    onOpenBar?: (id: ID) => void;
    /** Удержание дела или полосы (быстрые действия): id и нажатый блок */
    onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
    onLongPressBar?: (id: ID, lift: LiftTarget) => void;
    /** Перенос мышью (веб, компьютер): на days дней и minutes минут */
    onMoveEvent?: (id: ID, days: number, minutes: number) => void;
  };

/** Вертикаль недели (px от верха экрана, без safe area) */
const W = {
  strip: 146,
  scroll: 194,
  barsTop: 6,
  barPitch: 33,
  nightPitch: 30,
  gridGap: 6,
} as const;
const DAYS = 7;
const NIGHT_BAR = { ...WEEK_BAR, height: 26 };
const NO_EVENTS: readonly TimedEvent[] = [];
const NO_PHONE: readonly PhoneSlot[] = [];
const NO_PHONE_DAYS: Readonly<Record<IsoDate, readonly PhoneSlot[]>> = {};

type DayEventsProps = {
  originY: () => number;
  colX: number;
  gridY: number;
  nowOffset?: number;
  blocks: readonly ColumnBlock[];
  events: readonly TimedEvent[];
  byId: ReadonlyMap<ID, CalendarPerson>;
  onOpenEvent?: (id: ID) => void;
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
};

/** Перенос мышью: шаг 15 минут */
const SNAP_MIN = 15;

type DragGrid = { col: number; hourPx: number; dayIdx: number; onMoveEvent?: (id: ID, days: number, minutes: number) => void };

const WeekEvent = memo(function WeekEvent({
  event,
  block,
  colX,
  gridY,
  nowOffset,
  originY,
  byId,
  onOpenEvent,
  onLongPressEvent,
  col,
  hourPx,
  dayIdx,
  onMoveEvent,
}: { event: TimedEvent; block: ColumnBlock } & Omit<DayEventsProps, 'blocks' | 'events'> & DragGrid) {
  const colors = usePeopleColors(event.people, byId);
  const who = namesOf(peopleOf(event.people, byId)) + (event.parentTitle ? ` · ${event.parentTitle}` : '');
  const open = useCallback(() => onOpenEvent?.(event.id), [onOpenEvent, event.id]);
  const hold = useLongPressId(event.id, onLongPressEvent);
  const desktop = useDesktop();
  const drop = useCallback(
    (dx: number, dy: number) => {
      const days = Math.min(DAYS - 1 - dayIdx, Math.max(-dayIdx, Math.round(dx / col)));
      const minutes = Math.round((dy / hourPx) * (60 / SNAP_MIN)) * SNAP_MIN;
      onMoveEvent?.(event.id, days, minutes);
    },
    [col, hourPx, dayIdx, onMoveEvent, event.id],
  );
  const drag = useDragMove(desktop && !!onMoveEvent, drop);
  const arm = useContext(CalendarTouch);
  const press = useCallback<PressStart>(
    ({ nativeEvent }) =>
      arm?.press(nativeEvent, { key: String(event.id), title: event.title, x: colX + block.x, y: originY() + gridY + block.y, w: block.w, h: block.h, hourPx, dayIdx, bar: false }),
    [arm, event.id, event.title, colX, gridY, originY, block, hourPx, dayIdx],
  );
  return (
    <View
      ref={drag.ref}
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, drag.offset && { transform: [{ translateX: drag.offset.x }, { translateY: drag.offset.y }], zIndex: 10, opacity: 0.85 }]}
    >
    <WeekEventBlock
      colX={colX}
      gridY={gridY}
      block={block}
      nowOffset={drag.offset ? undefined : nowOffset}
      title={event.title}
      time={timeRange(event)}
      who={who}
      done={event.done}
      repeat={event.repeat}
      kind={event.kind}
      hidden={event.hidden}
      colors={colors}
      onPressIn={arm ? press : undefined}
      onPress={arm ? () => { if (arm.canTap()) open(); } : onOpenEvent ? open : undefined}
      onLongPress={arm ? undefined : hold}
    />
    </View>
  );
});

const WeekBar = memo(function WeekBar({
  bar,
  x,
  y,
  width,
  byId,
  onOpenBar,
  onLongPressBar,
  onOpenPhone,
  dayIdx,
  originY,
}: {
  originY: () => number;
  dayIdx: number;
  onOpenPhone?: (key: ID) => void;
  bar: CalendarBar;
  x: number;
  y: number;
  width: number;
  byId: ReadonlyMap<ID, CalendarPerson>;
  onOpenBar?: (id: ID) => void;
  onLongPressBar?: (id: ID, lift: LiftTarget) => void;
}) {
  const colors = usePeopleColors(bar.people, byId);
  const open = useCallback(() => (bar.phone ? onOpenPhone : onOpenBar)?.(bar.id), [onOpenBar, onOpenPhone, bar.id, bar.phone]);
  const hold = useLongPressId(bar.id, bar.phone ? undefined : onLongPressBar);
  const size = bar.rangeLabel ? NIGHT_BAR : WEEK_BAR;
  const ctxArm = useContext(CalendarTouch);
  const arm = bar.phone ? null : ctxArm;
  const press = useCallback<PressStart>(
    ({ nativeEvent }) => arm?.press(nativeEvent, { key: String(bar.id), title: bar.title, x, y: originY() + y, w: width, h: size.height, hourPx: 0, dayIdx, bar: true }),
    [arm, bar.id, bar.title, x, y, width, dayIdx, originY, size.height],
  );
  return (
    <AllDayBar
      x={x}
      y={y}
      width={width}
      size={size}
      rangeLabel={bar.rangeLabel}
      phone={bar.phone}
      title={bar.title}
      meta={bar.meta}
      colors={colors}
      hidden={bar.hidden}
      kind={bar.kind}
      done={bar.done}
      plan={bar.plan}
      repeat={bar.repeat}
      onPressIn={arm ? press : undefined}
      onPress={arm ? () => { if (arm.canTap()) open(); } : onOpenBar || onOpenPhone ? open : undefined}
      onLongPress={arm ? undefined : hold}
    />
  );
});

export const WeekScreen = memo(function WeekScreen(props: WeekScreenProps) {
  const {
    weekStart,
    selectedDate,
    today,
    now,
    entry,
    bars,
    events,
    people,
    hiddenPeople,
    onTogglePerson,
    onPrev,
    onNext,
    onToday,
    onOpenDay,
    onOpenEvent,
    onOpenBar,
    onLongPressEvent,
    onMoveEvent,
    onLongPressBar,
    phone = NO_PHONE_DAYS,
    onOpenPhone,
    insets = NO_INSETS,
    onAddAt,
    ...chrome
  } = props;
  const dragging = useContext(CalendarDragging);
  const { c } = useTheme();
  const density = useDensity();
  const [screen, onLayout] = useScreenSize();
  const byId = usePeopleMap(people);

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const todayIdx = today ? days.indexOf(today) : -1;
  const nowShown = todayIdx >= 0 && now !== undefined ? now : undefined;

  const gx = CAL.gridLeft;
  const col = (screen.width - CAL.gridLeft - CAL.gridRight) / DAYS;
  const top = insets.top;

  const nights = useMemo(() => bars.filter((bar) => !!bar.rangeLabel), [bars]);
  const barRows = useMemo(() => packAllDayBars(bars.filter((bar) => !bar.rangeLabel), weekStart, DAYS), [bars, weekStart]);
  const barById = useMemo(() => new Map(bars.map((b) => [b.id, b])), [bars]);
  // Сначала обычные полосы, под ними, прямо над часами, ночные
  const nightsTop = W.barsTop + barRows.rowCount * W.barPitch;
  const barsBottom = nightsTop + nights.length * W.nightPitch;
  const gridY = barsBottom + W.gridGap;
  const scrollTop = top + W.scroll;
  const viewH = Math.max(0, screen.height - scrollTop - insets.bottom - density.bottom - WIN.bottom);
  const schedule = useMemo(
    () => hourRange([...days.flatMap((d) => events[d] ?? NO_EVENTS), ...days.flatMap((d) => phone[d] ?? NO_PHONE)], nowShown),
    [days, events, phone, nowShown],
  );
  const baseHour = 52;
  const available = viewH - gridY;
  const range = useMemo(() => fullDayGrid(available, baseHour, density.scale), [available, baseHour, density.scale]);
  const { hourPx } = range;
  const nowY = nowShown === undefined ? undefined : minuteToY(nowShown, { hourPx, h0: range.h0 });
  const hours = range.hEnd - range.h0;
  const [titleHeight] = useWeekLineHeights();
  const columns = useMemo(
    () => days.map((d) => layoutWeekColumn(events[d] ?? NO_EVENTS, { ...range, colWidth: col, titleHeight })),
    [days, events, col, range, titleHeight],
  );
  const phoneColumns = useMemo(
    () => days.map((d) => layoutPhoneColumn(phone[d] ?? NO_PHONE, events[d] ?? NO_EVENTS, { colWidth: col, hourPx, h0: range.h0, hEnd: range.hEnd })),
    [days, phone, events, col, hourPx, range],
  );

  // Последний блок не всегда самый нижний: при одновременном начале он может быть короче соседа
  const contentH = [...columns.flat(), ...phoneColumns.flat()].reduce((h, b) => Math.max(h, gridY + b.y + b.h + 2), gridY + hours * hourPx + 8);
  const morning = useMemo(() => morningStart(days.flatMap((d) => events[d] ?? NO_EVENTS)), [days, events]);
  const { scrollRef, originY, onScroll } = useScheduleScroll(weekStart, scrollTop, viewH, contentH,
    nowY === undefined ? undefined : gridY + nowY,
    gridY + minuteToY(morning ?? schedule.h0 * 60, { hourPx, h0: range.h0 }), entry);
  const first = parts(days[0]);
  const last = parts(days[DAYS - 1]);
  const period = (
    <>
      <PeriodTitle text={`${pad2(first.d)}—${pad2(last.d)}`} />
      <PeriodNote
        lines={[first.m === last.m ? MONTHS_SHORT[first.m - 1] : `${MONTHS_SHORT[first.m - 1]}–${MONTHS_SHORT[last.m - 1]}`, String(last.y)]}
        style={styles.note}
      />
      <PeriodArrows prevLabel="Предыдущая неделя" nextLabel="Следующая неделя" onPrev={onPrev} onNext={onNext} />
      <TodayButton onPress={onToday} />
    </>
  );

  return (
    <CalendarScaffold
      view="week"
      period={period}
      overlay={<PersonTabs people={people} hiddenPeople={hiddenPeople} onTogglePerson={onTogglePerson} insetTop={top} insetBottom={insets.bottom} />}
      onLayout={onLayout}
      insets={insets}
      {...chrome}
    >
      <WeekStrip top={top + W.strip} days={days} selected={selectedDate ?? today} today={today} shade onOpen={onOpenDay} />
      <ScrollView
        ref={scrollRef}
        style={{ position: 'absolute', left: 0, right: 0, top: scrollTop, height: viewH }}
        scrollEnabled={!dragging && contentH > viewH + 0.5}
        alwaysBounceVertical={false}
        overScrollMode="never"
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={onScroll}
      >
      <View style={{ height: contentH }}>
      {days.map((d, i) => i % 2 === 1 ? (
        <View key={d} pointerEvents="none" style={[styles.shade, { left: gx + i * col, width: col, top: gridY, bottom: 0, backgroundColor: c.alt }]} />
      ) : null)}
      {barRows.bars.map((pb) => {
        const bar = barById.get(pb.id);
        if (!bar) return null;
        return (
          <WeekBar
            key={pb.id}
            bar={bar}
            x={gx + pb.d0 * col + 1}
            y={W.barsTop + pb.row * W.barPitch}
            originY={originY}
            width={(pb.d1 - pb.d0 + 1) * col - 2}
            dayIdx={pb.d0}
            byId={byId}
            onOpenBar={onOpenBar}
            onLongPressBar={onLongPressBar}
            onOpenPhone={onOpenPhone}
          />
        );
      })}

      {nights.map((bar, idx) => (
        <WeekBar key={bar.id} bar={bar} x={gx} width={DAYS * col} dayIdx={Math.max(0, days.indexOf(bar.startDate))}
          originY={originY} y={nightsTop + idx * W.nightPitch} byId={byId}
          onOpenBar={onOpenBar} onLongPressBar={onLongPressBar} onOpenPhone={onOpenPhone} />
      ))}

      <HourLines
        halfHours
        top={gridY}
        hourPx={hourPx}
        h0={range.h0}
        hEnd={range.hEnd}
        lineLeft={CAL.gridLeft}
        lineRight={CAL.gridRight}
        labelLeft={CAL.hourLabelLeft}
      />
      {days.map((d, i) => (
        <EmptySlot key={d} date={d} top={gridY} left={gx + i * col} width={col} height={hours * hourPx}
          hourPx={hourPx} h0={range.h0} onAdd={onAddAt} />
      ))}

      {nowY !== undefined ? (
        <NowMarker y={gridY + nowY} left={gx + todayIdx * col} width={col} />
      ) : null}

      {days.map((d, i) => {
        const list = events[d] ?? NO_EVENTS;
        const blocks = columns[i];
        const evById = new Map(list.map((e) => [e.id, e]));
        return blocks.map((b) => {
          const ev = evById.get(b.id);
          return ev ? (
            <WeekEvent
              key={`${d}:${b.id}`}
              event={ev}
              nowOffset={i === todayIdx ? nowOffsetIn(nowY, b.y, b.h) : undefined}
              block={b}
              colX={gx + i * col}
              gridY={gridY}
              originY={originY}
              byId={byId}
              onOpenEvent={onOpenEvent}
              onLongPressEvent={onLongPressEvent}
              col={col}
              hourPx={hourPx}
              dayIdx={i}
              onMoveEvent={onMoveEvent}
            />
          ) : null;
        });
      })}

      {days.map((d, i) => {
        const slots = new Map((phone[d] ?? NO_PHONE).map((p) => [p.id, p]));
        return phoneColumns[i].map((b) => {
          const p = slots.get(b.id);
          return p ? (
            <PhoneBlock
              key={`${d}:${b.id}`}
              block={b}
              left={gx + i * col}
              top={gridY}
              title={p.title}
              time={timeRange(p)}
              size={WEEK_PHONE}
              nowOffset={i === todayIdx ? nowOffsetIn(nowY, b.y, b.h) : undefined}
              onPress={onOpenPhone ? () => onOpenPhone(p.id) : undefined}
            />
          ) : null;
        });
      })}


      </View>
      </ScrollView>
      <View pointerEvents="none" style={[styles.rule, { top: scrollTop, backgroundColor: c.border }]} />
    </CalendarScaffold>
  );
});

const styles = StyleSheet.create({
  note: { marginLeft: spacing[4] },
  shade: { position: 'absolute' },
  rule: { position: 'absolute', left: 0, right: 0, height: 1.5 },
});
