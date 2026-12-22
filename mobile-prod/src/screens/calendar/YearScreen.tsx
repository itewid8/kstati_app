/**
 * Год (C-Year). Презентационный экран: занятость по дням, счётчики месяцев и легенда людей приходят пропсами.
 *
 * Раскладка: фильтры людей (YEAR_GRID.legendTop, горизонтальная прокрутка), сетка 3×4 карточек месяцев с YEAR_GRID.gridTop (yearLayout).
 * В карточке — название и число дел, под ним дни квадратами 12px по неделям (5 или 6 строк).
 * Декабрь не уходит под навигацию: на низком экране строки карточек и квадраты дней меньше (yearLayout),
 * а если и так не влезает — сетка прокручивается.
 * День с делами — цвет человека с насыщенностью level (несколько людей — диагональ 135°), без дел — «пустой»,
 * сегодня — красный со свечением. Выбранный месяц (calendarDate) — рамка 1.5px акцентом.
 */
import { useDensity } from '@/ui/density';
import { memo, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { YEAR_GRID, yearLayout, type IsoDate } from '@/lib/calendarLayout';
import type { ID } from '@/lib/types';
import { fonts, size as S, space, useTheme, type Scheme } from '@/ui';
import { CalendarScaffold, NO_INSETS, frameOf, useScreenSize } from './components/CalendarScaffold';
import { DiagonalFill, DiagonalSwatch, usePeopleColors, usePeopleMap } from './components/PeopleColor';
import { PeriodArrows, PeriodNote, PeriodTitle, TodayButton } from './components/PeriodBar';
import { MONTHS, addDays, daysInMonth, isoDate, parts, tasksWord, weekday } from './format';
import type { CalendarChromeProps, CalendarPerson } from './types';

/** Занятость дня: кто занят и насколько (0…1 — прозрачность цвета) */
export type YearDay = {
  people: readonly ID[];
  level: number;
};

export type YearScreenProps = CalendarChromeProps & {
  /** Фильтры: все люди текущей группы, в том числе без дел */
  people: readonly CalendarPerson[];
  year: number;
  today?: IsoDate;
  /** Всего дел за год: «214 ДЕЛ» */
  total: number;
  /** Дни с делами */
  days: Readonly<Record<IsoDate, YearDay>>;
  /** Дел в каждом месяце (12 чисел); 0 — без подписи */
  monthCounts: readonly number[];

  onPrev?: () => void;
  /** «СЕГОДНЯ»: к текущему году */
  onToday?: () => void;
  onNext?: () => void;
  /** month — 1…12 */
  onOpenMonth?: (month: number) => void;
  /** Прокрутка сетки в пределах её диапазона: во время прокрутки и инерции; 0 — сетка влезает или экран ушёл */
  onScrollY?: (y: number) => void;
  /** Выбранный месяц 1…12 (из calendarDate) — рамка акцентом */
  selectedMonth?: number;
  /** Скрытые люди: фильтр без заливки (дни и итоги уже отфильтрованы адаптером) */
  hiddenPeople?: readonly ID[];
  onTogglePerson?: (id: ID) => void;
};

const Y = YEAR_GRID;

/**
 * День без дел. В палитре такого цвета нет (alt светлой темы близок, тёмной — нет): светлая #E2E1DB, тёмная #1E1E1E.
 * Кандидат в токены (palettes.*.empty) — общий src/ui этой задачей не меняется.
 */
const EMPTY_DAY: Record<Scheme, string> = { light: '#E2E1DB', dark: '#1E1E1E' };
const NO_IDS: readonly ID[] = [];
/** Месяцы 1…12 строками по три */
const QUARTERS = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]] as const;
/** Высота фильтра: место между legendTop и gridTop с зазором 12 (по макету 32) */
const CHIP_H = Math.max(24, Math.min(32, Y.gridTop - Y.legendTop - 12));
const HIT = { top: 6, bottom: 6, left: 2, right: 2 } as const;

type DayCell = { date: IsoDate; inMonth: boolean };

/** Недели месяца с понедельника: 5 строк, если месяц в них помещается, иначе 6 */
function monthWeeks(year: number, month: number): DayCell[][] {
  const first = isoDate(year, month, 1);
  const lead = weekday(first);
  const rows = lead + daysInMonth(year, month) <= 35 ? 5 : 6;
  const start = addDays(first, -lead);
  return Array.from({ length: rows }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, w * 7 + i);
      return { date, inMonth: parts(date).m === month };
    }),
  );
}

type DayProps = {
  cell: DayCell;
  day?: YearDay;
  today: boolean;
  height: number;
  byId: ReadonlyMap<ID, CalendarPerson>;
};

/** Квадрат дня: ширину делит строка недели (flex), высота 12 (на низком экране меньше) */
const YearDaySquare = memo(function YearDaySquare({ cell, day, today, height, byId }: DayProps) {
  const { c, scheme } = useTheme();
  const colors = usePeopleColors(day?.people ?? NO_IDS, byId);
  const size = height === Y.dayH ? styles.day : [styles.day, { height }];
  if (!cell.inMonth) return <View style={size} />;
  if (today) return <View style={[size, { backgroundColor: c.red, boxShadow: `0 0 6px ${c.glow}` }]} />;
  if (!day || !day.people.length) return <View style={[size, { backgroundColor: EMPTY_DAY[scheme] }]} />;
  return (
    <View style={size}>
      <DiagonalFill colors={colors} alpha={day.level} />
    </View>
  );
});

type MonthProps = {
  year: number;
  month: number;
  count: number;
  selected: boolean;
  width: number;
  height: number;
  dayH: number;
  today?: IsoDate;
  days: Readonly<Record<IsoDate, YearDay>>;
  byId: ReadonlyMap<ID, CalendarPerson>;
  onOpenMonth?: (month: number) => void;
};

const MonthCard = memo(function MonthCard({ year, month, count, selected, width, height, dayH, today, days, byId, onOpenMonth }: MonthProps) {
  const { c } = useTheme();
  const weeks = useMemo(() => monthWeeks(year, month), [year, month]);
  const border = selected ? S.border : 1;
  const open = useCallback(() => onOpenMonth?.(month), [onOpenMonth, month]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${MONTHS[month - 1]}, ${count} ${tasksWord(count).toLowerCase()}`}
      accessibilityState={{ selected }} aria-selected={selected}
      onPress={onOpenMonth ? open : undefined}
      style={[styles.card, { width, height, borderWidth: border, borderColor: selected ? c.accent : c.hair, backgroundColor: c.panel }]}
    >
      <View style={styles.cardHead}>
        <Text numberOfLines={1} style={[styles.cardName, { color: c.text }]}>{MONTHS[month - 1]}</Text>
        {count ? <Text style={[styles.cardCount, { color: c.muted }]}>{count}</Text> : null}
      </View>
      <View style={styles.days}>
        {weeks.map((week) => (
          <View key={week[0].date} style={styles.week}>
            {week.map((cell) => (
              <YearDaySquare key={cell.date} cell={cell} day={days[cell.date]} today={cell.date === today} height={dayH} byId={byId} />
            ))}
          </View>
        ))}
      </View>
    </Pressable>
  );
});

type ChipProps = { person: CalendarPerson; off: boolean; byId: ReadonlyMap<ID, CalendarPerson>; onToggle?: (id: ID) => void };

/** Фильтр человека: цвет и имя; скрытый — без заливки, размер тот же, чтобы ряд не прыгал */
const PersonChip = memo(function PersonChip({ person, off, byId, onToggle }: ChipProps) {
  const { c } = useTheme();
  const ids = useMemo(() => [person.id], [person.id]);
  const colors = usePeopleColors(ids, byId);
  const press = useCallback(() => onToggle?.(person.id), [onToggle, person.id]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={person.name}
      accessibilityHint={off ? 'Показать дела человека' : 'Скрыть дела человека'}
      accessibilityState={{ checked: !off, disabled: !onToggle }} aria-checked={!off}
      disabled={!onToggle}
      onPress={press}
      hitSlop={HIT}
      style={[styles.chip, { borderColor: off ? c.hair : c.border, backgroundColor: off ? 'transparent' : c.panel }]}
    >
      <View style={off ? styles.swatchOff : undefined}>
        <DiagonalSwatch colors={colors} width={10} height={10} />
      </View>
      <Text numberOfLines={1} style={[styles.chipText, { color: off ? c.muted : c.text }]}>
        {person.name}
      </Text>
    </Pressable>
  );
});

/** Подсказка к диагоналям: в этот день заняты несколько человек */
const TogetherHint = memo(function TogetherHint({ ids, byId }: { ids: readonly ID[]; byId: ReadonlyMap<ID, CalendarPerson> }) {
  const { c } = useTheme();
  const colors = usePeopleColors(ids, byId);
  return (
    <View style={styles.hint} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <DiagonalSwatch colors={colors} width={10} height={10} />
      <Text style={[styles.chipText, { color: c.muted }]}>вместе</Text>
    </View>
  );
});

export const YearScreen = memo(function YearScreen(props: YearScreenProps) {
  const {
    people,
    year,
    today,
    total,
    days,
    monthCounts,
    onPrev,
    onNext,
    onToday,
    onOpenMonth,
    onScrollY,
    selectedMonth,
    hiddenPeople = NO_IDS,
    onTogglePerson,
    insets = NO_INSETS,
    ...chrome
  } = props;
  const density = useDensity();
  const [screen, onLayout] = useScreenSize();
  const frame = frameOf(screen, insets, density.bottom);
  const layout = yearLayout(frame);
  /** Низ области сетки: над навигацией с зазором 8 */
  const floor = frame.height - frame.bottom;
  const scrolls = layout.gridTop + layout.gridH > floor;
  /** Фактический диапазон прокрутки: сетка минус видимая область (0 — сетка влезает) */
  const maxScroll = scrolls ? layout.gridTop + layout.gridH - floor : 0;
  /** Последнее смещение — без состояния, чтобы прокрутка не перерисовывала экран */
  const lastY = useRef(0);
  const reportScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Отскок уводит смещение за края — берём только реальный диапазон
      const y = Math.min(Math.max(0, e.nativeEvent.contentOffset.y), maxScroll);
      lastY.current = y;
      onScrollY?.(y);
    },
    [onScrollY, maxScroll],
  );
  // Сетка стала влезать или сменился размер экрана — смещение в новых пределах; ушли из года — 0
  useEffect(() => {
    lastY.current = Math.min(lastY.current, maxScroll);
    onScrollY?.(lastY.current);
    return () => onScrollY?.(0);
  }, [onScrollY, maxScroll]);
  const byId = usePeopleMap(people);
  const top = insets.top;
  const allIds = useMemo(() => people.map((p) => p.id), [people]);
  const off = useMemo(() => new Set(hiddenPeople), [hiddenPeople]);
  const cardW = (screen.width - 2 * space.side - (Y.cols - 1) * Y.gap) / Y.cols;
  const t = today ? parts(today) : null;

  const period = (
    <>
      <PeriodTitle text={String(year)} />
      <PeriodNote lines={[String(total), tasksWord(total)]} style={styles.note} />
      <PeriodArrows prevLabel="Предыдущий год" nextLabel="Следующий год" onPrev={onPrev} onNext={onNext} />
      <TodayButton active={t?.y === year} onPress={onToday} />
    </>
  );

  return (
    <CalendarScaffold view="year" period={period} onLayout={onLayout} insets={insets} {...chrome}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.legend, { top: top + Y.legendTop }]}
        contentContainerStyle={styles.legendRow}
        accessibilityLabel="Фильтр людей"
      >
        {people.map((p) => (
          <PersonChip key={p.id} person={p} off={off.has(p.id)} byId={byId} onToggle={onTogglePerson} />
        ))}
        {people.length > 1 ? <TogetherHint ids={allIds} byId={byId} /> : null}
      </ScrollView>

      <YearGridFrame scrolls={scrolls} top={layout.gridTop} bottom={screen.height - floor} onScroll={onScrollY ? reportScroll : undefined}>
        {QUARTERS.map((row) => (
          <View key={row[0]} style={styles.gridRow}>
            {row.map((month) => (
              <MonthCard
                key={month}
                year={year}
                month={month}
                count={monthCounts[month - 1] ?? 0}
                selected={month === selectedMonth}
                width={cardW}
                height={layout.rowH}
                dayH={layout.dayH}
                today={today}
                days={days}
                byId={byId}
                onOpenMonth={onOpenMonth}
              />
            ))}
          </View>
        ))}
      </YearGridFrame>
    </CalendarScaffold>
  );
});

type GridFrameProps = {
  scrolls: boolean;
  top: number;
  /** Отступ низа области прокрутки от низа экрана: навигация, safe area и зазор */
  bottom: number;
  /** Смещение во время прокрутки, инерции и после жеста */
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  children: ReactNode;
};

/** Сетка карточек: влезает — как в макете, иначе — прокрутка до верха навигации */
const YearGridFrame = ({ scrolls, top, bottom, onScroll, children }: GridFrameProps) => {
  if (!scrolls) return <View style={[styles.side, styles.grid, { top }]}>{children}</View>;
  return (
    <ScrollView
      style={[styles.scroll, { top, bottom }]}
      contentContainerStyle={[styles.grid, styles.scrollContent]}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      onScrollEndDrag={onScroll}
      onMomentumScrollEnd={onScroll}
    >
      {children}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  side: { position: 'absolute', left: space.side, right: space.side },
  note: { marginLeft: 4 },
  legend: { position: 'absolute', left: 0, right: 0, height: CHIP_H },
  legendRow: { paddingHorizontal: space.side, gap: 6, alignItems: 'center' },
  chip: { height: CHIP_H, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderWidth: 1 },
  chipText: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16, maxWidth: 120 },
  swatchOff: { opacity: 0.3 },
  hint: { height: CHIP_H, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  grid: { gap: Y.gap },
  scroll: { position: 'absolute', left: 0, right: 0 },
  scrollContent: { paddingHorizontal: space.side },
  gridRow: { flexDirection: 'row', gap: Y.gap },
  card: { borderRadius: 8, paddingTop: Y.pad, paddingHorizontal: Y.pad, gap: Y.headGap },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4, height: Y.head },
  cardName: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 11, lineHeight: Y.head },
  cardCount: { fontFamily: fonts.sans500, fontSize: 11, lineHeight: Y.head, fontVariant: ['tabular-nums'] },
  days: { gap: Y.dayGap },
  week: { flexDirection: 'row', gap: Y.dayGap },
  day: { flex: 1, minWidth: 0, height: Y.dayH },
});
