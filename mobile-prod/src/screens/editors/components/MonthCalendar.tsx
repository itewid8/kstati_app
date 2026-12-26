/**
 * Календарь месяца: шапка (месяц/год кнопкой со стрелкой → год, ‹ ›), дни недели, сетка с шагом 36px.
 * Один выбранный день или диапазон: концы инвертированы, середина — заливка цветом человека.
 * Сегодня — красным.
 */
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { IsoDate } from '@/lib/calendarLayout';
import { Icon, fonts, size as S, tint, useTheme } from '@/ui';
import { useDensity } from '@/ui/density';
import { MONTHS, WEEKDAYS, monthCells, within } from './calendarMath';
import { ET } from './text';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type DateRange = {
  start: IsoDate;
  end: IsoDate;
  /** Цвет заливки середины (цвет человека под тему) */
  color: string;
};

type HeaderProps = {
  label: string;
  /** down — открыть год, up — свернуть обратно в месяц */
  chevron: 'down' | 'up';
  labelA11y: string;
  prevA11y: string;
  nextA11y: string;
  onLabel?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
};

export const CalendarHeader = memo(function CalendarHeader(p: HeaderProps) {
  const { c } = useTheme();
  const nav = [styles.nav, { borderColor: c.border, backgroundColor: c.panel }];
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={p.labelA11y} onPress={p.onLabel} style={styles.label}>
        <Text style={[ET.monthLabel, { color: c.text }]}>{p.label}</Text>
        <Icon name={p.chevron === 'down' ? 'chevronDown' : 'chevronUp'} size={10} color={c.text} strokeWidth={3} />
      </Pressable>
      <View style={styles.navs}>
        <Pressable accessibilityRole="button" accessibilityLabel={p.prevA11y} onPress={p.onPrev} style={nav}>
          <Icon name="back" size={12} color={c.text} strokeWidth={2.2} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={p.nextA11y} onPress={p.onNext} style={nav}>
          <Icon name="forward" size={12} color={c.text} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  );
});

/** «Май», «Октябрь» — с заглавной независимо от регистра в MONTHS */
const monthName = (month: number) => {
  const name = MONTHS[month];
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
};

/** Шапка месяца: стрелки в рамке, зоны нажатия 44×44. Годовой вид использует CalendarHeader. */
const MonthHeader = memo(function MonthHeader(p: Omit<HeaderProps, 'chevron'>) {
  const { c } = useTheme();
  const { px } = useDensity();
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={p.labelA11y}
        onPress={p.onLabel}
        style={[styles.monthLabel, { paddingHorizontal: px(spacing[8]) }]}
      >
        <Text numberOfLines={1} style={[styles.monthText, { color: c.text }]}>
          {p.label}
        </Text>
        <Icon name="chevronDown" size={12} color={c.text} strokeWidth={2.2} />
      </Pressable>
      <View style={styles.monthNavs}>
        <Pressable accessibilityRole="button" accessibilityLabel={p.prevA11y} onPress={p.onPrev} hitSlop={4} style={[styles.monthNav, { borderColor: c.border }]}>
          <Icon name="back" size={14} color={c.text} strokeWidth={2.2} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={p.nextA11y} onPress={p.onNext} hitSlop={4} style={[styles.monthNav, { borderColor: c.border }]}>
          <Icon name="forward" size={14} color={c.text} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  );
});

export type MonthCalendarProps = {
  year: number;
  /** 0 — январь */
  month: number;
  today?: IsoDate | null;
  selected?: IsoDate | null;
  range?: DateRange | null;
  onSelectDay?: (iso: IsoDate) => void;
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  /** Нажатие на «ОКТЯБРЬ 2026 ⌄» — выбор месяца и года */
  onOpenYear?: () => void;
};

export const MonthCalendar = memo(function MonthCalendar(props: MonthCalendarProps) {
  const { year, month, today, selected, range, onSelectDay, onPrevMonth, onNextMonth, onOpenYear } = props;
  const { c } = useTheme();
  const { px } = useDensity();
  const weeks = useMemo(() => {
    const cells = monthCells(year, month);
    return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  }, [year, month]);
  const mid = range ? tint(range.color, c.tintAlpha) : null;

  return (
    <>
      <MonthHeader
        label={`${monthName(month)} ${year}`}
        labelA11y="Выбрать месяц и год"
        prevA11y="Предыдущий месяц"
        nextA11y="Следующий месяц"
        onLabel={onOpenYear}
        onPrev={onPrevMonth}
        onNext={onNextMonth}
      />
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[styles.weekday, { color: c.muted, marginBottom: px(spacing[4]) }]}>
            {d.toUpperCase()}
          </Text>
        ))}
      </View>
      <View>
        {weeks.map((week) => (
          <View key={week[0].iso} style={styles.week}>
            {week.map((cell) => {
              const isEnd =
                cell.inMonth && (cell.iso === selected || (!!range && (cell.iso === range.start || cell.iso === range.end)));
              const isMid = cell.inMonth && !isEnd && !!range && within(cell.iso, range.start, range.end);
              const isToday = cell.inMonth && cell.iso === today;
              const color = isEnd ? c.bg : !cell.inMonth ? c.muted : isToday ? c.red : c.text;
              return (
                <Pressable
                  key={cell.iso}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isEnd }}
                  accessibilityLabel={cell.iso}
                  onPress={onSelectDay ? () => onSelectDay(cell.iso) : undefined}
                  style={[styles.day, { height: px(controlSize[36]) }, isMid && mid ? { backgroundColor: mid } : null]}
                >
                  <View
                    style={[styles.mark, { width: px(controlSize[34]), height: px(controlSize[34]) }, isEnd ? { backgroundColor: c.text } : null]}
                  >
                    <Text style={[styles.dayText, isEnd || isToday ? styles.dayStrong : null, { color }]}>{cell.day}</Text>
                    {isToday ? <View style={[styles.dot, { bottom: px(3), backgroundColor: c.red }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { height: controlSize[28], flexDirection: 'row', alignItems: 'center', gap: spacing[6] },
  navs: { flexDirection: 'row', gap: spacing[4] },
  nav: { width: controlSize[28], height: controlSize[28], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  monthLabel: { height: controlSize[44], flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing[6] },
  monthText: { flexShrink: 1, ...ET.monthLabel, textTransform: 'uppercase' },
  monthNavs: { flexDirection: 'row', gap: spacing[4] },
  monthNav: { width: controlSize[36], height: controlSize[36], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  weekday: { flex: 1, minWidth: 0, textAlign: 'center', ...ET.weekday, lineHeight: 16, textTransform: 'uppercase' },
  day: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  /** Квадрат выбранной даты по центру ячейки */
  mark: { alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  dayText: { fontFamily: fonts.mono400, fontSize: 13, lineHeight: 18 },
  dayStrong: { fontFamily: fonts.mono600 },
  dot: { position: 'absolute', alignSelf: 'center', width: 4, height: 4, borderRadius: 2 },
});
