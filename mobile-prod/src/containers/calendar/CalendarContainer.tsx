import { useCallback, useRef } from 'react';
import { PhoneEventSheet } from '@/components/PhoneEventSheet';
import { useStore } from '@/lib/store';
import { signedInOnly } from '../common';
import { DayContainer } from './DayContainer';
import { MonthContainer } from './MonthContainer';
import { WeekContainer } from './WeekContainer';
import { YearContainer } from './YearContainer';
import { CalendarZoom } from './CalendarZoom';

/**
 * Вкладка «Дела» в виде календаря: вид — s.tasksView (список рисует TasksListContainer).
 * Без групп сюда не попадают — app/(tabs)/tasks/index.tsx ведёт на онбординг
 */
export const CalendarContainer = signedInOnly(function Calendar() {
  const view = useStore((s) => s.tasksView);
  const zoomView = view === 'list' ? 'week' : view;
  /** Прокрутка сетки года: пишет экран года, читает щипок (без ререндера) */
  const yearScroll = useRef(0);
  const onYearScroll = useCallback((y: number) => {
    yearScroll.current = y;
  }, []);
  return (
    <>
      <CalendarZoom view={zoomView} yearScroll={yearScroll}>
        {viewOf(zoomView, onYearScroll)}
      </CalendarZoom>
      <PhoneEventSheet />
    </>
  );
});

const viewOf = (view: 'day' | 'week' | 'month' | 'year', onYearScroll: (y: number) => void) => {
  switch (view) {
    case 'day':
      return <DayContainer />;
    case 'month':
      return <MonthContainer />;
    case 'year':
      return <YearContainer onScrollY={onYearScroll} />;
    default:
      return <WeekContainer />;
  }
};
