import { useMemo } from 'react';
import { dayInMonth, monthAnchor } from '@/adapters/calendar/events';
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
const openMonth = (month: number) => {
  const s = useStore.getState();
  s.setCalendarDate(monthAnchor(parts(s.calendarDate).y, month, toISODate(new Date())));
  s.setTasksView('month');
};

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
