/**
 * День (C-Day). Презентационный экран: дела дня, полосы и люди приходят пропсами, действия — колбэками.
 *
 * Сверху полоса недели (WeekStrip, top 136, 48px), под ней с 184 — расписание в одном вертикальном ScrollView:
 * ночные дела (через полночь, rangeLabel) своими рядами 26/32, затем полосы на весь день 22/26, волосяная линия и сетка.
 * До уменьшения масштаба час не ниже 58px (у дел подряд — выше, чтобы короткие дела читались); не влезает — прокрутка, влезает — сетка до низа.
 * Координаты внутри ScrollView свои; для захвата (arm) экранный y = верх окна − scrollY.
 */
import { useDensity } from '@/ui/density';
import { memo, useCallback, useContext, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import {
  fitHourGrid,
  hourRange,
  layoutDayLanes,
  layoutPhoneColumn,
  minuteToY, morningStart,
  packAllDayBars,
  type DayMinute,
  type IsoDate,
  type LaneBlock,
} from '@/lib/calendarLayout';
import type { ID } from '@/lib/types';
import { WIN, fonts, useDesktop, useTheme, type LiftTarget } from '@/ui';
import { AllDayBar, DAY_BAR, type AllDayBarSize } from './components/AllDayBar';
import { CAL, CalendarScaffold, NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { DayEventBlock } from './components/DayEventBlock';
import { DAY_PHONE, PhoneBlock } from './components/PhoneBlock';
import { useScheduleScroll } from './components/useScheduleScroll';
import { EmptySlot } from './components/EmptySlot';
import { HourLines } from './components/HourLines';
import { useLongPressId } from './components/longPress';
import { CalendarDragging, CalendarTouch, type PressStart, useDragMove } from './components/useDragMove';
import { NowMarker } from './components/NowMarker';
import { usePeopleColors, usePeopleMap } from './components/PeopleColor';
import { PeriodArrows, PeriodTitle, TodayButton, WeekStrip, usePeriodSlot } from './components/PeriodBar';
import { PersonTabs } from './components/PersonTabs';
import { MONTHS_GEN, MONTHS_SHORT, addDays, hhmm, namesOf, parts, peopleOf, timeRange, weekday } from './format';
import type { CalendarBar, CalendarChromeProps, CalendarPerson, PersonFilterProps, PhoneLayerProps, PhoneSlot, TimedEvent } from './types';

export type DayScreenProps = CalendarChromeProps &
  PersonFilterProps &
  PhoneLayerProps & {
    /** События календаря телефона со временем этого дня */
    phone?: readonly PhoneSlot[];
    date: IsoDate;
    /** Сегодня: точка у дня недели, залитая «СЕГОДНЯ» и линия «сейчас» */
    today?: IsoDate;
    /** Текущее время, минуты от полуночи */
    now?: DayMinute;
    /** Полосы, которые задевают этот день */
    bars: readonly CalendarBar[];
    /** Дела со временем этого дня, по началу (при равном начале левее встаёт раньше идущее) */
    events: readonly TimedEvent[];

    onPrev?: () => void;
    onNext?: () => void;
    onToday?: () => void;
    /** Выбор дня в полосе недели */
    onSelectDate?: (iso: IsoDate) => void;
    onOpenEvent?: (id: ID) => void;
    onOpenBar?: (id: ID) => void;
    /** Удержание дела или полосы (быстрые действия): id и нажатый блок */
    onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
    onLongPressBar?: (id: ID, lift: LiftTarget) => void;
    /** Перенос мышью (веб, компьютер): на minutes минут, дни не меняются */
    onMoveEvent?: (id: ID, days: number, minutes: number) => void;
  };

/** Перенос мышью: шаг 15 минут */
const SNAP_MIN = 15;

const NO_PHONE: readonly PhoneSlot[] = [];

/** Вертикаль дня: strip и scroll — от верха экрана без safe area, остальное — внутри прокрутки */
const D = {
  strip: 136,
  scroll: 184,
  barsTop: 8,
  barPitch: 26,
  nightPitch: 32,
  hairGap: 6,
  gridGap: 4,
  /** Высота блока — по длительности; ниже строки названия с отступами он не бывает */
  minBlock: 18,
  /** Дела подряд: час растёт, пока шаг между началами не вместит столько */
  tightStep: 48,
  /** До уменьшения масштаба час не ниже 58px; у дел подряд — до 96px */
  minHour: 58,
  maxHour: 96,
} as const;

/** Ночное дело (через полночь): размер полосы дня, но 26px */
const NIGHT_BAR: AllDayBarSize = { ...DAY_BAR, height: 26 };

/** Подпись полосы — весь день или диапазон дат и участники. */
function barMeta(bar: CalendarBar, names: string): string {
  const a = parts(bar.startDate);
  const b = parts(bar.endDate);
  const span =
    bar.startDate === bar.endDate
      ? 'Весь день'
      : a.m === b.m
        ? `${a.d}–${b.d} ${MONTHS_SHORT[a.m - 1]}`
        : `${a.d} ${MONTHS_SHORT[a.m - 1]} – ${b.d} ${MONTHS_SHORT[b.m - 1]}`;
  return ` · ${span} · ${names}`;
}

type ItemProps = {
  byId: ReadonlyMap<ID, CalendarPerson>;
};

const DayEvent = memo(function DayEvent({
  event,
  lane,
  gridX,
  gridY,
  byId,
  onOpenEvent,
  onLongPressEvent,
  hourPx,
  onMoveEvent,
  originY,
}: ItemProps & {
  /** Экранный y верха содержимого прокрутки (с учётом scrollY) */
  originY: () => number;
  hourPx: number;
  onMoveEvent?: (id: ID, days: number, minutes: number) => void;
  event: TimedEvent;
  lane: LaneBlock;
  gridX: number;
  gridY: number;
  onOpenEvent?: (id: ID) => void;
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
}) {
  const colors = usePeopleColors(event.people, byId);
  const open = useCallback(() => onOpenEvent?.(event.id), [onOpenEvent, event.id]);
  const hold = useLongPressId(event.id, onLongPressEvent);
  const desktop = useDesktop();
  const drop = useCallback(
    (_dx: number, dy: number) => onMoveEvent?.(event.id, 0, Math.round((dy / hourPx) * (60 / SNAP_MIN)) * SNAP_MIN),
    [hourPx, onMoveEvent, event.id],
  );
  const drag = useDragMove(desktop && !!onMoveEvent, drop);
  const arm = useContext(CalendarTouch);
  const press = useCallback<PressStart>(
    ({ nativeEvent }) =>
      arm?.press(nativeEvent, { key: String(event.id), title: event.title, x: gridX + lane.x, y: originY() + gridY + lane.y, w: lane.w, h: lane.h, hourPx, dayIdx: 0, bar: false }),
    [arm, event.id, event.title, gridX, gridY, lane, hourPx, originY],
  );
  const who = namesOf(peopleOf(event.people, byId)) + (event.parentTitle ? ` · ${event.parentTitle}` : '');
  return (
    <View
      ref={drag.ref}
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, drag.offset && { transform: [{ translateY: drag.offset.y }], zIndex: 10, opacity: 0.85 }]}
    >
    <DayEventBlock
      x={gridX + lane.x}
      y={gridY + lane.y}
      width={lane.w}
      height={lane.h}
      title={event.title}
      time={timeRange(event)}
      note={event.note}
      who={who}
      done={event.done}
      repeat={event.repeat}
      hidden={event.hidden}
      kind={event.kind}
      colors={colors}
      onPressIn={arm ? press : undefined}
      onPress={arm ? () => { if (arm.canTap()) open(); } : onOpenEvent ? open : undefined}
      onLongPress={arm ? undefined : hold}
    />
    </View>
  );
});

const DayBar = memo(function DayBar({
  bar,
  y,
  x,
  width,
  byId,
  onOpenBar,
  onLongPressBar,
  onOpenPhone,
  size,
  originY,
}: ItemProps & {
  size: AllDayBarSize;
  /** Экранный y верха содержимого прокрутки (с учётом scrollY) */
  originY: () => number;
  onOpenPhone?: (key: ID) => void;
  bar: CalendarBar;
  x: number;
  y: number;
  width: number;
  onOpenBar?: (id: ID) => void;
  onLongPressBar?: (id: ID, lift: LiftTarget) => void;
}) {
  const colors = usePeopleColors(bar.people, byId);
  const open = useCallback(() => (bar.phone ? onOpenPhone : onOpenBar)?.(bar.id), [onOpenBar, onOpenPhone, bar.id, bar.phone]);
  const hold = useLongPressId(bar.id, bar.phone ? undefined : onLongPressBar);
  const ctxArm = useContext(CalendarTouch);
  const arm = bar.phone ? null : ctxArm;
  const press = useCallback<PressStart>(
    ({ nativeEvent }) => arm?.press(nativeEvent, { key: String(bar.id), title: bar.title, x, y: originY() + y, w: width, h: size.height, hourPx: 0, dayIdx: 0, bar: true }),
    [arm, bar.id, bar.title, x, y, width, size.height, originY],
  );
  const names = namesOf(peopleOf(bar.people, byId));
  return (
    <AllDayBar
      x={x}
      y={y}
      width={width}
      size={size}
      phone={bar.phone}
      title={bar.title}
      meta={bar.rangeLabel ? (names ? ` · ${names}` : undefined) : barMeta(bar, names)}
      rangeLabel={bar.rangeLabel}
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

/** Месяц и год рядом с числом. Отдельный компонент: хук места вызывается внутри шапки периода */
const DayPeriodNote = memo(function DayPeriodNote({ month, year }: { month: string; year: string }) {
  const { c } = useTheme();
  const onLayout = usePeriodSlot('left');
  return (
    <View onLayout={onLayout} style={styles.note}>
      <Text numberOfLines={1} style={[styles.noteMonth, { color: c.text }]}>{month}</Text>
      <Text numberOfLines={1} style={[styles.noteYear, { color: c.muted }]}>{year}</Text>
    </View>
  );
});

export const DayScreen = memo(function DayScreen(props: DayScreenProps) {
  const {
    date,
    today,
    now,
    bars,
    events,
    people,
    hiddenPeople,
    onTogglePerson,
    onPrev,
    onNext,
    onToday,
    onSelectDate,
    onOpenEvent,
    onOpenBar,
    onLongPressEvent,
    onMoveEvent,
    onLongPressBar,
    phone = NO_PHONE,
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

  const isToday = date === today;
  const nowShown = isToday && now !== undefined ? now : undefined;
  const gx = CAL.gridLeft;
  const gw = screen.width - CAL.gridLeft - CAL.gridRight;
  const top = insets.top;
  const week = useMemo(() => {
    const mon = addDays(date, -weekday(date));
    return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  }, [date]);

  // Ночные (через полночь, rangeLabel) — свои ряды сверху, в packAllDayBars не попадают
  const nightBars = useMemo(() => bars.filter((b) => !!b.rangeLabel), [bars]);
  const dayBars = useMemo(() => bars.filter((b) => !b.rangeLabel), [bars]);
  const barRows = useMemo(() => packAllDayBars(dayBars, date, 1), [dayBars, date]);
  const barById = useMemo(() => new Map(dayBars.map((b) => [b.id, b])), [dayBars]);
  const rows = barRows.rowCount;
  const dayBarsTop = D.barsTop + nightBars.length * D.nightPitch;
  const barsEnd = rows
    ? dayBarsTop + rows * D.barPitch - (D.barPitch - DAY_BAR.height)
    : nightBars.length
      ? dayBarsTop - (D.nightPitch - NIGHT_BAR.height)
      : null;
  const hairY = barsEnd !== null ? barsEnd + D.hairGap : null;
  const gridY = hairY !== null ? hairY + D.gridGap : D.barsTop;

  // Окно прокрутки: под полосой недели до верха навигации
  const scrollTop = top + D.scroll;
  const viewH = Math.max(0, screen.height - scrollTop - insets.bottom - density.bottom - WIN.bottom);

  const schedule = useMemo(() => hourRange([...events, ...phone], nowShown), [events, phone, nowShown]);
  // Дела подряд (следующее не раньше конца предыдущего): шаг начал, чтобы короткие дела читались
  const tight = useMemo(() => {
    let g = Infinity;
    for (let i = 1; i < events.length; i++) {
      const a = events[i - 1];
      const b = events[i];
      if (b.start >= a.end && b.start > a.start) g = Math.min(g, b.start - a.start);
    }
    return g;
  }, [events]);
  const minBlock = density.px(D.minBlock);
  const baseHour = Math.min(D.maxHour, Math.max(D.minHour, (D.tightStep * 60) / tight));
  const available = viewH - gridY;
  const range = useMemo(() => fitHourGrid(schedule, available, baseHour, density.scale), [schedule, available, baseHour, density]);
  const { hourPx } = range;
  const hours = range.hEnd - range.h0;
  const lanes = useMemo(
    () => layoutDayLanes(events, { width: gw, hourPx, h0: range.h0, hEnd: range.hEnd, minHeight: minBlock }),
    [events, gw, hourPx, range, minBlock],
  );
  const contentH = lanes.reduce((h, lane) => Math.max(h, gridY + lane.y + lane.h + 2), Math.max(viewH, gridY + hours * hourPx));
  const scrolls = contentH > viewH + 0.5;
  const morning = useMemo(() => morningStart(events), [events]);
  const { scrollRef, onScroll, originY } = useScheduleScroll(date, scrollTop, viewH, contentH,
    nowShown === undefined ? undefined : gridY + minuteToY(nowShown, { hourPx, h0: range.h0 }),
    morning === undefined ? 0 : gridY + minuteToY(morning, { hourPx, h0: range.h0 }));
  const evById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const phoneBlocks = useMemo(
    () => layoutPhoneColumn(phone, events, { colWidth: gw, hourPx, h0: range.h0, hEnd: range.hEnd }),
    [phone, events, gw, hourPx, range],
  );
  const phoneById = useMemo(() => new Map(phone.map((p) => [p.id, p])), [phone]);

  const { y, m, d } = parts(date);
  const period = (
    <>
      <PeriodTitle text={String(d)} />
      <DayPeriodNote month={MONTHS_GEN[m - 1]} year={String(y)} />
      <PeriodArrows prevLabel="Предыдущий день" nextLabel="Следующий день" onPrev={onPrev} onNext={onNext} />
      <TodayButton active={isToday} onPress={onToday} />
    </>
  );

  return (
    <CalendarScaffold
      view="day"
      period={period}
      overlay={<PersonTabs people={people} hiddenPeople={hiddenPeople} onTogglePerson={onTogglePerson} insetTop={top} insetBottom={insets.bottom} />}
      onLayout={onLayout}
      insets={insets}
      {...chrome}
    >
      <WeekStrip top={top + D.strip} days={week} selected={date} today={today} onOpen={onSelectDate} />
      <ScrollView
        ref={scrollRef}
        style={[styles.scroll, { top: scrollTop, height: viewH }]}
        scrollEnabled={!dragging && scrolls}
        showsVerticalScrollIndicator={scrolls}
        alwaysBounceVertical={false}
        overScrollMode="never"
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={onScroll}
      >
      <View style={{ height: contentH }}>
      {nightBars.map((bar, i) => (
        <DayBar
          key={bar.id}
          bar={bar}
          x={gx}
          y={D.barsTop + i * D.nightPitch}
          width={gw}
          size={NIGHT_BAR}
          originY={originY}
          byId={byId}
          onOpenBar={onOpenBar}
          onLongPressBar={onLongPressBar}
          onOpenPhone={onOpenPhone}
        />
      ))}
      {barRows.bars.map((pb) => {
        const bar = barById.get(pb.id);
        return bar ? (
          <DayBar
            key={pb.id}
            bar={bar}
            x={gx}
            y={dayBarsTop + pb.row * D.barPitch}
            width={gw}
            size={DAY_BAR}
            originY={originY}
            byId={byId}
            onOpenBar={onOpenBar}
            onLongPressBar={onLongPressBar}
            onOpenPhone={onOpenPhone}
          />
        ) : null;
      })}
      {hairY !== null ? <View pointerEvents="none" style={[styles.hair, { top: hairY, backgroundColor: c.hair }]} /> : null}

      <HourLines
        top={gridY}
        hourPx={hourPx}
        h0={range.h0}
        hEnd={range.hEnd}
        lineLeft={CAL.gridLeft}
        lineRight={CAL.gridRight}
        labelLeft={CAL.hourLabelLeft}
      />
      <EmptySlot date={date} top={gridY} left={gx} width={gw} height={hours * hourPx}
        hourPx={hourPx} h0={range.h0} onAdd={onAddAt} />

      {lanes.map((lane) => {
        const ev = evById.get(lane.id);
        return ev ? (
          <DayEvent
            key={lane.id}
            event={ev}
            lane={lane}
            gridX={gx}
            gridY={gridY}
            byId={byId}
            onOpenEvent={onOpenEvent}
            onLongPressEvent={onLongPressEvent}
            hourPx={hourPx}
            onMoveEvent={onMoveEvent}
            originY={originY}
          />
        ) : null;
      })}

      {phoneBlocks.map((b) => {
        const p = phoneById.get(b.id);
        return p ? (
          <PhoneBlock
            key={b.id}
            block={b}
            left={gx}
            top={gridY}
            title={p.title}
            time={timeRange(p)}
            size={DAY_PHONE}
            onPress={onOpenPhone ? () => onOpenPhone(p.id) : undefined}
          />
        ) : null;
      })}
      {nowShown !== undefined ? (
        <NowMarker busy={lanes.some((b) => {
          const y = minuteToY(nowShown, { hourPx, h0: range.h0 });
          return b.y - 7 <= y && b.y + b.h + 7 >= y;
        })} y={gridY + minuteToY(nowShown, { hourPx, h0: range.h0 })} left={gx} width={gw} label={hhmm(nowShown)} />
      ) : null}
      </View>
      </ScrollView>
      <View pointerEvents="none" style={[styles.rule, { top: scrollTop, backgroundColor: c.hair }]} />
    </CalendarScaffold>
  );
});

const styles = StyleSheet.create({
  /** Сжимается на узком экране, чтобы не вытеснять стрелки и «Сегодня» */
  note: { marginLeft: 2, flexShrink: 1, minWidth: 0, maxWidth: 88 },
  noteMonth: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 18 },
  noteYear: { fontFamily: fonts.mono500, fontSize: 10.5, lineHeight: 12 },
  rule: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  hair: { position: 'absolute', left: 0, right: 0, height: 1 },
  scroll: { position: 'absolute', left: 0, right: 0 },
});
