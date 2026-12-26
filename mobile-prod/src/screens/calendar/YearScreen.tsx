/**
 * Год (C-Year). Презентационный экран: занятость по дням, счётчики месяцев и легенда людей приходят пропсами.
 *
 * Раскладка: строка легенды (YEAR_GRID.legendTop) — слева фильтры людей с горизонтальной прокруткой, справа число дел за год; сетка 3×4 карточек месяцев с YEAR_GRID.gridTop (yearLayout).
 * В карточке — название и число дел, под ним дни недели и числа месяца.
 * Декабрь не уходит под навигацию: на низком экране строки карточек и квадраты дней меньше (yearLayout),
 * а если и так не влезает — сетка прокручивается.
 * День с делами — цвет человека с насыщенностью level (несколько людей — диагональ 135°), без дел — «пустой»,
 * сегодня — красный со свечением. Выбранный месяц (calendarDate) — рамка 1.5px цветом текста.
 */
import { useDensity } from '@/ui/density';
import { memo, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { type ViewStyle, Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { YEAR_GRID, yearLayout, type IsoDate } from '@/lib/calendarLayout';
import type { ID } from '@/lib/types';
import { fonts, size as S, space, useTheme } from '@/ui';
import { CalendarScaffold, NO_INSETS, frameOf, useScreenSize } from './components/CalendarScaffold';
import { DiagonalFill, DiagonalSwatch, usePeopleColors, usePeopleMap } from './components/PeopleColor';
import { PeriodArrows, PeriodTitle, TodayButton } from './components/PeriodBar';
import { MONTHS, addDays, daysInMonth, isoDate, parts, tasksWord, weekday } from './format';
import type { CalendarChromeProps, CalendarPerson } from './types';
import { spacing, radius, type as T } from '@/ui/tokens';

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
  /** Всего дел за год: «214 дел» справа в строке легенды */
  total: number;
  /** Дни с делами */
  days: Readonly<Record<IsoDate, YearDay>>;
  /** Дел в каждом месяце (12 чисел); 0 тоже показывается */
  monthCounts: readonly number[];

  onPrev?: () => void;
  /** «СЕГОДНЯ»: к текущему году */
  onToday?: () => void;
  onNext?: () => void;
  /** month — 1…12 */
  onOpenMonth?: (month: number) => void;
  /** Прокрутка сетки в пределах её диапазона: во время прокрутки и инерции; 0 — сетка влезает или экран ушёл */
  onScrollY?: (y: number) => void;
  /** Выбранный месяц 1…12 (из calendarDate) — рамка цветом текста */
  selectedMonth?: number;
  /** Скрытые люди: фильтр приглушён (дни и итоги уже отфильтрованы адаптером) */
  hiddenPeople?: readonly ID[];
  onTogglePerson?: (id: ID) => void;
};

const Y = YEAR_GRID;

/** Имя, которое не поместилось, уходит в прозрачность: видно, что строка прокручивается (веб) */
const FADE = Platform.OS === 'web' ? ({ maskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)' } as ViewStyle) : null;
const NO_IDS: readonly ID[] = [];
/** Месяцы 1…12 строками по три */
const QUARTERS = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]] as const;
/** Высота фильтра: место между legendTop и gridTop с зазором 12 (по макету 32) */
const CHIP_H = Math.max(24, Math.min(32, Y.gridTop - Y.legendTop - 12));
const HIT = { top: 6, bottom: 6, left: 2, right: 2 } as const;

/** Зазор между названием месяца и счётчиком */
const HEAD_GAP = 4;
/** Оценка ширины знака с запасом на масштаб текста 110%: моноширинные 10 с разрядкой */
const NAME_CHAR_W = 8.2;
const COUNT_CHAR_W = 7.3;

/** Название месяца с заглавной буквы */
function monthName(month: number): string {
  const name = MONTHS[month - 1];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Заголовок карточки: полное название, а если рядом со счётчиком ему тесно — первые три буквы («Сен») */
function cardTitle(name: string, count: number, inner: number): string {
  const need = name.length * NAME_CHAR_W + HEAD_GAP + String(count).length * COUNT_CHAR_W;
  return need > inner ? name.slice(0, 3) : name;
}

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
  fontSize: number;
  byId: ReadonlyMap<ID, CalendarPerson>;
};

const DAY_NAMES = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В'];
const YearDaySquare = memo(function YearDaySquare({ cell, day, today, height, fontSize, byId }: DayProps) {
  const { c } = useTheme();
  const colors = usePeopleColors(day?.people ?? NO_IDS, byId);
  const size = height === Y.dayH ? styles.day : [styles.day, { height }];
  if (!cell.inMonth) return <View style={size} />;
  const busy = !!day?.people.length;
  return (
    <View style={[size, !busy && { backgroundColor: c.alt }, today && { backgroundColor: c.red, boxShadow: `0 0 6px ${c.glow}` }]}>
      {busy && !today ? <DiagonalFill colors={colors} alpha={Math.min(day.level, 0.5)} /> : null}
      <Text numberOfLines={1} style={[styles.number, { fontSize, color: today ? '#fff' : c.text }]}>
        {Number(cell.date.slice(-2))}
      </Text>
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
  const fontSize = width < 102 ? 8 : 9;
  const name = monthName(month);
  // Рамка берётся по выбранному месяцу, чтобы название не менялось при выборе
  const title = cardTitle(name, count, width - 2 * (Y.pad + S.border));
  const open = useCallback(() => onOpenMonth?.(month), [onOpenMonth, month]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${tasksWord(count).toLowerCase()}`}
      accessibilityState={{ selected }} aria-selected={selected}
      onPress={onOpenMonth ? open : undefined}
      style={[styles.card, { width, height, borderWidth: border, borderColor: c.border, backgroundColor: selected ? c.alt : c.panel }]}
    >
      <View style={styles.cardHead}>
        <Text numberOfLines={1} style={[styles.cardName, { color: c.text }]}>{title}</Text>
        <Text numberOfLines={1} style={[styles.cardCount, { color: c.muted }]}>{count}</Text>
      </View>
      <View style={styles.days}>
        <View style={styles.week}>
          {DAY_NAMES.map((label, index) => (
            <View key={index} style={[styles.day, { height: dayH }]}>
              <Text style={[styles.number, { fontSize: fontSize - 1, color: c.muted }]}>{label}</Text>
            </View>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0].date} style={styles.week}>
            {week.map((cell) => (
              <YearDaySquare key={cell.date} cell={cell} day={days[cell.date]} today={cell.date === today} height={dayH} fontSize={fontSize} byId={byId} />
            ))}
          </View>
        ))}
      </View>
    </Pressable>
  );
});

type ChipProps = { person: CalendarPerson; off: boolean; byId: ReadonlyMap<ID, CalendarPerson>; onToggle?: (id: ID) => void };

/** Фильтр человека: цветной квадрат и имя без фона и обводки; скрытый — приглушён, размер тот же, чтобы ряд не прыгал */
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
      style={styles.chip}
    >
      <View style={off ? styles.swatchOff : undefined}>
        <DiagonalSwatch colors={colors} width={8} height={8} />
      </View>
      <Text numberOfLines={1} style={[styles.chipText, { color: off ? c.muted : c.text }]}>
        {person.name}
      </Text>
    </Pressable>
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
  const { c } = useTheme();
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
  const off = useMemo(() => new Set(hiddenPeople), [hiddenPeople]);
  const cardW = (screen.width - 2 * space.side - (Y.cols - 1) * Y.gap) / Y.cols;
  const t = today ? parts(today) : null;

  const period = (
    <>
      <PeriodTitle text={String(year)} />
      <PeriodArrows prevLabel="Предыдущий год" nextLabel="Следующий год" onPrev={onPrev} onNext={onNext} />
      <TodayButton active={t?.y === year} onPress={onToday} />
    </>
  );

  return (
    <CalendarScaffold view="year" period={period} onLayout={onLayout} insets={insets} {...chrome}>
      <View style={[styles.side, styles.legend, { top: top + Y.legendTop }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.legendScroll, FADE]}
          contentContainerStyle={styles.legendRow}
          accessibilityLabel="Фильтр людей"
        >
          {people.map((p) => (
            <PersonChip key={p.id} person={p} off={off.has(p.id)} byId={byId} onToggle={onTogglePerson} />
          ))}
        </ScrollView>
        <Text numberOfLines={1} style={[styles.total, { color: c.muted }]}>
          {`${total} ${tasksWord(total).toLowerCase()}`}
        </Text>
      </View>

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
  legend: { height: CHIP_H, flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  legendScroll: { flex: 1, minWidth: 0, height: CHIP_H },
  legendRow: { gap: spacing[4], alignItems: 'center' },
  total: { flexShrink: 0, ...T.filterLabel },
  chip: { height: CHIP_H, flexDirection: 'row', alignItems: 'center', gap: spacing[6], borderRadius: radius.compact, paddingRight: spacing[10] },
  chipText: { ...T.filterLabel, maxWidth: 120 },
  swatchOff: { opacity: 0.3 },
  grid: { gap: Y.gap },
  scroll: { position: 'absolute', left: 0, right: 0 },
  scrollContent: { paddingHorizontal: space.side },
  gridRow: { flexDirection: 'row', gap: Y.gap },
  card: { paddingTop: Y.pad, paddingHorizontal: Y.pad, borderRadius: radius.section, gap: Y.headGap },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: HEAD_GAP, height: Y.head },
  cardName: { flexShrink: 1, fontFamily: fonts.mono600, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', lineHeight: Y.head },
  cardCount: { flexShrink: 0, fontFamily: fonts.mono400, fontSize: 10, lineHeight: Y.head },
  days: { gap: Y.dayGap },
  week: { flexDirection: 'row', gap: Y.dayGap },
  day: { flex: 1, minWidth: 0, height: Y.dayH, alignItems: 'center', justifyContent: 'center', borderRadius: 2 },
  number: { fontFamily: fonts.sans500, fontVariant: ['tabular-nums'], lineHeight: 10, includeFontPadding: false },
});
