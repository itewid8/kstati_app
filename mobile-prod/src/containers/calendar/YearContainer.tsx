import { useCallback, useMemo } from 'react';
import { dayInMonth } from '@/adapters/calendar/events';
import { yearProps } from '@/adapters/calendar/year';
import { toISODate } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { parts } from '@/screens/calendar/format';
import { YearScreen } from '@/screens/calendar/YearScreen';
import { useClock, usePersonColors } from '../common';
import { togglePerson, useCalendarChrome, useCalendarSnapshot } from './useCalendar';

/** Соседний год: тот же месяц и число (запомненное при листании); нет его — последнее число месяца */
const shift = (n: number) => () => {
  const s = useStore.getState();
  const { y, m, d } = parts(s.calendarDate);
  const day = s.preferredCalendarDay ?? d;
  s.setCalendarDate(dayInMonth(y + n, m, day), day);
};
export const prevYear = shift(-1);
export const nextYear = shift(1);
const goToday = () => useStore.getState().setCalendarDate(toISODate(new Date()));

/** C-Year: год s.calendarDate. Разы дел за год считаются заново только при смене дел, группы, людей, года или дня */
export const YearContainer = ({ onScrollY }: { onScrollY?: (y: number) => void }) => {
  const chrome = useCalendarChrome();
  const snap = useCalendarSnapshot();
  const colors = usePersonColors(snap);
  const { today } = useClock();
  const year = useStore((s) => parts(s.calendarDate).y);
  const month = useStore((s) => parts(s.calendarDate).m);
  const hidden = useStore((s) => s.calendarHidden);
  const data = useMemo(() => yearProps(snap, { today }, colors, { year }, hidden), [snap, today, colors, year, hidden]);
  const { days } = data;
  /** Выбранный месяц сохраняет день; другой — первая занятая дата с учётом фильтра, без дел — первое число */
  const openMonth = useCallback((m: number) => {
    const s = useStore.getState();
    const cur = parts(s.calendarDate);
    if (cur.y !== year || cur.m !== m) {
      let date = dayInMonth(year, m, 1);
      for (let d = 1; d <= 31; d++) {
        const iso = dayInMonth(year, m, d);
        if (days[iso]) {
          date = iso;
          break;
        }
      }
      s.setCalendarDate(date);
    }
    s.setTasksView('month');
  }, [days, year]);
  return (
    <YearScreen
      {...chrome}
      {...data}
      selectedMonth={month}
      hiddenPeople={hidden}
      onTogglePerson={togglePerson}
      onPrev={prevYear}
      onNext={nextYear}
      onToday={goToday}
      onOpenMonth={openMonth}
      onScrollY={onScrollY}
    />
  );
};
