/**
 * Месяц (C-Month). Презентационный экран: дела по дням, планы и дела выбранного дня приходят пропсами.
 *
 * Положение дат задаёт общая геометрия месяца. Под сеткой — прокручиваемый список выбранного дня.
 * Дни планов — заливка цветом плана и полоса 2px сверху; дни соседних месяцев — фон панели и бледное число.
 */
import { createDensityStyles } from '@/ui/density';
import { useDensity } from '@/ui/density';
import { memo, useContext, useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import { GRID, MONTH_GRID, dayNo, fitRows, monthCellItems, monthLayout, type IsoDate } from '@/lib/calendarLayout';
import type { ID, PersonColor } from '@/lib/types';
import { Hatch, Icon, LONG_PRESS_MS, Marquee, fonts, size as S, space, tint, useLift, useTheme, type LiftTarget } from '@/ui';
import { CalendarScaffold, NO_INSETS, frameOf, useScreenSize } from './components/CalendarScaffold';
import { PeopleFill, PeopleTip, usePeopleColors, usePeopleMap } from './components/PeopleColor';
import { immediatePress, CalendarTouch, CalendarDragging, type PressStart } from './components/useDragMove';
import { EmptySlot } from './components/EmptySlot';
import { useLongPressId } from './components/longPress';
import { PeriodArrows, PeriodTitle, TodayButton, WeekStrip } from './components/PeriodBar';
import {
  MONTHS,
  MONTHS_GEN,
  WEEKDAYS,
  addDays,
  daysInMonth,
  isoDate,
  namesOf,
  pad2,
  parts,
  peopleOf,
  tasksWord,
  weekday,
} from './format';
import type { CalendarChromeProps, CalendarPerson, PhoneLayerProps } from './types';

/** Дело в ячейке месяца: короткое название */
export type MonthItem = {
  id: ID;
  title: string;
  people: readonly ID[];
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  /** Событие календаря телефона — пунктир, серое */
  phone?: boolean;
  done?: boolean;
};

/** План (дело с подзадачами) — подсветка его дней */
export type MonthPlan = {
  id: ID;
  startDate: IsoDate;
  endDate: IsoDate;
  color: PersonColor;
};

/** Строка панели выбранного дня */
export type AgendaRow = {
  id: ID;
  /** «09:30», «—» */
  time: string;
  title: string;
  people: readonly ID[];
  /** Событие календаря телефона: нажатие — шторка переноса */
  phone?: boolean;
  done?: boolean;
};

export type MonthScreenProps = CalendarChromeProps &
  PhoneLayerProps & {
  people: readonly CalendarPerson[];
  year: number;
  /** 1…12 */
  month: number;
  today?: IsoDate;
  selectedDate?: IsoDate;
  /** Дела по дням месяца (порядок задаёт вызывающий: сначала на весь день, потом по времени) */
  items: Readonly<Record<IsoDate, readonly MonthItem[]>>;
  plans?: readonly MonthPlan[];
  /** Дела выбранного дня */
  agenda: readonly AgendaRow[];
  onToggleEvent?: (id: ID) => void;

  onPrev?: () => void;
  onNext?: () => void;
  /** «СЕГОДНЯ»: к сегодняшнему дню */
  onToday?: () => void;
  onSelectDate?: (date: IsoDate) => void;
  onOpenEvent?: (id: ID) => void;
  /** Удержание дела в ячейке или в панели дня (быстрые действия): id и нажатый элемент */
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
  /** Нажатие на «Октябрь 2026» — к году */
  onOpenYear?: () => void;
  };

/** Вертикаль месяца — MONTH_GRID и monthLayout (общие со щипком) */
const CELL_ITEMS = { top: 28, row: 9, gap: 1, max: 5, border: 1 } as const;
/** Заливка дней плана */
const PLAN_ALPHA = 0.08;
const NO_ITEMS: readonly MonthItem[] = [];
const NO_PLANS: readonly MonthPlan[] = [];

type CellData = {
  date: IsoDate;
  n: number;
  inMonth: boolean;
};

type CellItemProps = {
  item: MonthItem;
  byId: ReadonlyMap<ID, CalendarPerson>;
  date?: string;
  onPress?: () => void;
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
};

function useItemHeight() {
  const scaleFont = useFontScaler();
  return Math.round(scaleFont(CELL_ITEMS.row, useUiScale()));
}

function useMonthPress(key: string, title: string, date?: string) {
  const touch = useContext(CalendarTouch);
  const start: PressStart = ({ nativeEvent: e }) => {
    if (date) touch?.press(e, {
      key, title, date, x: e.pageX - 20, y: e.pageY - 10, w: 40, h: 20, hourPx: 0, dayIdx: 0, bar: true,
    });
  };
  return { start, allowed: () => !touch || touch.canTap() };
}

const CellItem = memo(function CellItem({ item, byId, onPress, onLongPressEvent, date }: CellItemProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const height = useItemHeight();
  const colors = usePeopleColors(item.people, byId);
  const hold = useLongPressId(item.id, onLongPressEvent);
  const lift = useLift(hold, 'block', () => <CellItem item={item} byId={byId} />);
  const press = useMonthPress(item.id, item.title, date);
  if (item.phone) {
    return (
      <Pressable onPress={onPress} style={[styles.item, styles.phoneItem, { height, borderColor: c.muted }]}>
        <Marquee ellipsis={false} style={[styles.itemText, { color: c.muted }]}>
          {item.title}
        </Marquee>
      </Pressable>
    );
  }
  const body = (
    <>
      <PeopleFill colors={colors} alpha={c.tintAlpha} />
      {item.hidden ? <Hatch /> : null}
      <PeopleTip colors={colors} width={1} />
      <Marquee ellipsis={false} style={[styles.itemText, { color: item.done ? c.success : c.text }]}>
        {`${item.done ? '✓ ' : ''}${item.title}`}
      </Marquee>
    </>
  );
  if (!onPress && !lift.onLongPress) return <View style={[styles.item, { height }]}>{body}</View>;
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      {...immediatePress}
      onPressIn={press.start}
      onPress={() => { if (press.allowed()) onPress?.(); }}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      style={[styles.item, { height }]}
    >
      {body}
    </Pressable>
  );
});

type CellProps = {
  onAddAt?: CalendarChromeProps['onAddAt'];
  onOpenEvent?: (id: ID) => void;
  onOpenPhone?: (id: ID) => void;
  width: number;
  cell: CellData;
  height: number;
  items: readonly MonthItem[];
  plan?: string;
  today: boolean;
  selected: boolean;
  byId: ReadonlyMap<ID, CalendarPerson>;
  onSelectDate?: (date: IsoDate) => void;
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
};

const MonthCell = memo(function MonthCell({ cell, onOpenEvent, onOpenPhone, width, onAddAt, height, items, plan, today, selected, byId, onSelectDate, onLongPressEvent }: CellProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const cap = fitRows(height - CELL_ITEMS.top - CELL_ITEMS.border, useItemHeight(), CELL_ITEMS.gap, CELL_ITEMS.max);
  const { shown, more } = cap > 0 ? monthCellItems(items, cap) : { shown: NO_ITEMS, more: 0 };
  const { m } = parts(cell.date);
  const select = useCallback(() => onSelectDate?.(cell.date), [onSelectDate, cell.date]);
  return (
    <View
      style={[
        styles.cell,
        { height, borderColor: c.hair },
        !cell.inMonth ? { backgroundColor: c.panel } : plan ? { backgroundColor: tint(plan, PLAN_ALPHA) } : null,
      ]}
    >
      {plan ? <View pointerEvents="none" style={[styles.planBar, { backgroundColor: plan }]} /> : null}
      <EmptySlot date={cell.date} left={0} width={width} top={0} height={height} onAdd={onAddAt} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        aria-selected={selected}
        accessibilityLabel={`${cell.n} ${MONTHS_GEN[m - 1]}`}
        onPress={onSelectDate ? select : undefined}
        style={[styles.number, selected && { backgroundColor: c.text }]}>
        <Text style={[styles.numberText, { color: selected ? c.bg : today ? c.accent : cell.inMonth ? c.text : c.muted }]}>{cell.n}</Text>
      </Pressable>
      {cap < 1 && items.length ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
      <View style={styles.items} pointerEvents="box-none">
        {shown.map((it) => (
          <CellItem
            key={it.id}
            item={it}
            byId={byId}
            date={cell.date}
            onPress={() => (it.phone ? onOpenPhone : onOpenEvent)?.(it.id)}
            onLongPressEvent={onLongPressEvent}
          />
        ))}
        {more ? <Text onPress={select} style={[styles.more, { color: c.muted }]}>{`+${more}`}</Text> : null}
      </View>
    </View>
  );
});

const AgendaItem = memo(function AgendaItem({
  date,
  row,
  onToggle,
  byId,
  onOpenEvent,
  onLongPressEvent,
  onOpenPhone,
}: {
  onOpenPhone?: (key: ID) => void;
  date?: string;
  row: AgendaRow;
  onToggle?: (id: ID) => void;
  byId: ReadonlyMap<ID, CalendarPerson>;
  onOpenEvent?: (id: ID) => void;
  onLongPressEvent?: (id: ID, lift: LiftTarget) => void;
}) {
  const styles = useStyles();
  const { c } = useTheme();
  const colors = usePeopleColors(row.people, byId);
  const open = useCallback(() => (row.phone ? onOpenPhone : onOpenEvent)?.(row.id), [onOpenEvent, onOpenPhone, row.id, row.phone]);
  const hold = useLongPressId(row.id, row.phone ? undefined : onLongPressEvent);
  const lift = useLift(hold, 'row', () => <AgendaItem row={row} byId={byId} />);
  const press = useMonthPress(row.id, row.title, date);
  if (row.phone) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Из телефона: ${row.time} ${row.title}`}
        onPress={onOpenPhone ? open : undefined}
        style={[styles.agenda, { backgroundColor: c.panel, borderTopColor: c.hair }]}
      >
        <Text style={[styles.agendaTime, { color: c.muted }]}>{row.time}</Text>
        <Marquee style={[styles.agendaTitle, { color: c.muted }]}>{row.title}</Marquee>
        <Icon name="phone" size={12} color={c.muted} />
      </Pressable>
    );
  }
  return (
    <View style={[styles.agenda, { borderTopColor: c.hair }]}>
      <Pressable
        ref={lift.ref}
        accessibilityRole="button"
        accessibilityLabel={`${row.time} ${row.title}`}
        {...immediatePress}
        onPressIn={press.start}
        onPress={() => { if (press.allowed()) open(); }}
        onLongPress={lift.onLongPress}
        {...lift.menu}
        delayLongPress={LONG_PRESS_MS}
        style={styles.agendaBody}
      >
        <PeopleTip colors={colors} width={S.strip} />
        <Text style={[styles.agendaTime, { color: c.muted }]}>{row.time}</Text>
        <Text numberOfLines={2} style={[styles.agendaTitle, { color: row.done ? c.muted : c.text }]}>{row.title}</Text>
        <Text numberOfLines={1} style={[styles.agendaWho, { color: c.muted }]}>{namesOf(peopleOf(row.people, byId))}</Text>
      </Pressable>
      {onToggle ? (
        <Pressable accessibilityRole="checkbox" accessibilityLabel={`Выполнено: ${row.title}`}
          accessibilityState={{ checked: !!row.done }} aria-checked={!!row.done} onPress={() => onToggle(row.id)} style={styles.hit}>
          <View style={[styles.check, { borderColor: row.done ? c.success : c.muted, backgroundColor: row.done ? c.success : 'transparent' }]}>
            {row.done ? <Icon name="check" size={13} color={c.bg} /> : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
});

export const MonthScreen = memo(function MonthScreen(props: MonthScreenProps) {
  const styles = useStyles();
  const {
    people,
    year,
    month,
    today,
    selectedDate,
    items,
    plans = NO_PLANS,
    agenda,
    onToggleEvent,
    onPrev,
    onNext,
    onToday,
    onSelectDate,
    onOpenEvent,
    onLongPressEvent,
    onOpenYear,
    onOpenPhone,
    insets = NO_INSETS,
    onAddAt,
    ...chrome
  } = props;
  const dragging = useContext(CalendarDragging);
  const { c, person } = useTheme();
  const density = useDensity();
  const [screen, onLayout] = useScreenSize();
  const byId = usePeopleMap(people);
  const top = insets.top;

  const weeks = useMemo(() => {
    const first = isoDate(year, month, 1);
    const lead = weekday(first);
    const len = daysInMonth(year, month);
    const count = Math.ceil((lead + len) / 7);
    const start = addDays(first, -lead);
    return Array.from({ length: count }, (_, w) =>
      Array.from({ length: 7 }, (_, i): CellData => {
        const date = addDays(start, w * 7 + i);
        const p = parts(date);
        return { date, n: p.d, inMonth: p.m === month && p.y === year };
      }),
    );
  }, [year, month]);
  const layout = monthLayout(weeks.length, frameOf(screen, insets, density.bottom));
  const rowH = layout.rowH;
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  if (expandedDate && expandedDate !== selectedDate) setExpandedDate(null);
  const expanded = !dragging && !!selectedDate && expandedDate === selectedDate;
  const panelTop = expanded ? layout.gridTop : layout.panelTop;

  /** Дата → цвет плана (первый план, который её покрывает) */
  const planColor = useMemo(() => {
    const map = new Map<IsoDate, string>();
    for (const p of plans) {
      const len = dayNo(p.endDate) - dayNo(p.startDate);
      for (let i = 0; i <= len; i++) {
        const iso = addDays(p.startDate, i);
        if (!map.has(iso)) map.set(iso, person(p.color));
      }
    }
    return map;
  }, [plans, person]);

  const sel = selectedDate ? parts(selectedDate) : null;
  const panelTitle = selectedDate && sel ? `${WEEKDAYS[weekday(selectedDate)]} · ${pad2(sel.d)} ${MONTHS_GEN[sel.m - 1]}` : '';

  const period = (
    <>
      <PeriodTitle text={MONTHS[month - 1]} onPress={onOpenYear} />
      <Text onPress={onOpenYear} style={[styles.year, { color: c.muted }]}>
        {year}
      </Text>
      <PeriodArrows prevLabel="Предыдущий месяц" nextLabel="Следующий месяц" onPrev={onPrev} onNext={onNext} />
      <TodayButton active={!!today && selectedDate === today} onPress={onToday} />
    </>
  );

  return (
    <CalendarScaffold view="month" period={period} onLayout={onLayout} insets={insets} {...chrome}>
      <WeekStrip top={top + MONTH_GRID.weekdaysTop} />
      {!expanded ? <View style={[styles.grid, { top: layout.gridTop }]}>
        {weeks.map((week) => (
          <View key={week[0].date} style={styles.week}>
            {week.map((cell) => (
              <MonthCell
                key={cell.date}
                cell={cell}
                width={(screen.width - GRID.left - GRID.right) / 7}
                onAddAt={onAddAt}
                onOpenEvent={onOpenEvent}
                onOpenPhone={onOpenPhone}
                height={rowH}
                items={cell.inMonth ? (items[cell.date] ?? NO_ITEMS) : NO_ITEMS}
                plan={cell.inMonth ? planColor.get(cell.date) : undefined}
                today={cell.date === today}
                selected={cell.date === selectedDate}
                byId={byId}
                onSelectDate={onSelectDate}
                onLongPressEvent={onLongPressEvent}
              />
            ))}
          </View>
        ))}
      </View> : null}

      {selectedDate ? (
        <View style={[styles.side, { top: panelTop, height: layout.panelMax + layout.panelTop - panelTop }]}>
          <Pressable style={styles.panelHead} accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
            accessibilityLabel={`${expanded ? 'Свернуть' : 'Развернуть'} дела за ${panelTitle}`}
            hitSlop={{ top: 5, bottom: 4 }} onPress={() => setExpandedDate(expanded ? null : selectedDate)}>
            <Text style={[styles.panelTitle, { color: c.text }]}>{panelTitle}</Text>
            <View style={styles.panelCount}>
              <Text style={{ fontFamily: fonts.sans400, fontSize: 12, color: c.muted }}>{agenda.length} {tasksWord(agenda.length).toLowerCase()}</Text>
              <Icon name={expanded ? 'chevronDown' : 'chevronUp'} size={14} color={c.muted} />
            </View>
          </Pressable>
          <ScrollView scrollEnabled={!dragging} key={selectedDate} style={{ flex: 1 }} nestedScrollEnabled>
            {agenda.map((r) => (
              <AgendaItem date={selectedDate} key={r.id} row={r} byId={byId} onOpenEvent={onOpenEvent} onLongPressEvent={onLongPressEvent}
                onToggle={onToggleEvent} onOpenPhone={onOpenPhone} />
            ))}
            {!agenda.length ? <Text style={{ color: c.muted, fontFamily: fonts.sans400, fontSize: 13 }}>На этот день дел нет</Text> : null}
          </ScrollView>
        </View>
      ) : null}
    </CalendarScaffold>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  side: { position: 'absolute', left: px(space.side), right: px(space.side) },
  year: {
    alignSelf: 'flex-end',
    marginLeft: px(2),
    paddingBottom: px(6),
    fontFamily: fonts.mono400,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  grid: { position: 'absolute', left: GRID.left, right: GRID.right },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  number: { width: 24, height: 24, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  numberText: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  dot: { position: 'absolute', bottom: 2, right: 3, width: 4, height: 4, borderRadius: 2 },
  planBar: { position: 'absolute', left: 0, top: 0, right: 0, height: 2 },
  items: { position: 'absolute', left: 2, right: 2, top: CELL_ITEMS.top, gap: CELL_ITEMS.gap },
  item: { paddingLeft: px(3), overflow: 'hidden' },
  phoneItem: { borderWidth: 0.5, borderStyle: 'dashed', paddingLeft: px(2) },
  /** Название обрезается краем ячейки без многоточия (как в макете), не влезает — бегущая строка */
  itemText: { fontFamily: fonts.sans600, fontSize: 6.5, lineHeight: 9, letterSpacing: -0.065 },
  more: { fontFamily: fonts.mono400, fontSize: 6.5, lineHeight: 8 },
  panelCount: { flexDirection: 'row', alignItems: 'center', gap: px(4) },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 32 },
  panelTitle: { fontFamily: fonts.sans600, fontSize: 15 },
  agenda: { minHeight: hit(44), borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: px(4) },
  agendaBody: { flex: 1, flexDirection: 'row', minHeight: hit(44), alignItems: 'center', gap: px(8), paddingLeft: px(10) },
  agendaTime: { width: 36, fontFamily: fonts.mono500, fontSize: 10 },
  agendaTitle: { flex: 1, fontFamily: fonts.sans500, fontSize: 12, lineHeight: 15 },
  agendaWho: { maxWidth: 66, fontFamily: fonts.mono400, fontSize: 8.5, letterSpacing: 0.34 },
  hit: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  check: { width: 19, height: 19, borderWidth: 1.5, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
}));
