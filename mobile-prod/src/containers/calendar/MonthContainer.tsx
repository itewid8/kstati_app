import { useMemo } from 'react';
import { dayInMonth, shiftMonth } from '@/adapters/calendar/events';
import { monthProps } from '@/adapters/calendar/month';
import { phoneAgendaOn, phoneMonthItems } from '@/adapters/calendar/phone';
import { toISODate } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { MonthScreen } from '@/screens/calendar/MonthScreen';
import { parts } from '@/screens/calendar/format';
import { parseKey } from '@/adapters/common/tasks';
import { openQuickActions } from '../quick/quickStore';
import { useClock, usePersonColors } from '../common';
import { openTaskKey, useCalendarChrome, useCalendarSnapshot } from './useCalendar';
import { openPhoneKey, usePhoneEvents } from './usePhone';

/** Соседний месяц: то же число (запомненное при листании); нет его — последнее число месяца */
const shift = (n: number) => () => {
  const s = useStore.getState();
  const { y, m, d } = parts(s.calendarDate);
  const day = s.preferredCalendarDay ?? d;
  const next = shiftMonth(y, m, n);
  s.setCalendarDate(dayInMonth(next.y, next.m, day), day);
};
export const prevMonth = shift(-1);
export const nextMonth = shift(1);
const goToday = () => useStore.getState().setCalendarDate(toISODate(new Date()));
const selectDate = (date: string) => useStore.getState().setCalendarDate(date);
const toggle = (key: string) => {
  const { id, occ } = parseKey(key);
  useStore.getState().toggleTask(id, occ);
};
const openQuick = (key: string) => openQuickActions({ kind: 'task', ...parseKey(key) });
const openYear = () => useStore.getState().setTasksView('year');

/** C-Month: месяц s.calendarDate, панель выбранного дня */
export const MonthContainer = () => {
  const chrome = useCalendarChrome();
  const snap = useCalendarSnapshot();
  const colors = usePersonColors(snap);
  // Месяцу «сейчас» не нужно: пересчёт только при смене дня
  const { today } = useClock();
  const date = useStore((s) => s.calendarDate);
  const hidden = useStore((s) => s.calendarHidden);
  const data = useMemo(() => monthProps(snap, { today }, colors, { date, hidden }), [snap, today, colors, date, hidden]);
  const first = `${date.slice(0, 7)}-01`;
  const last = `${date.slice(0, 7)}-${String(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  const { events: phoneList } = usePhoneEvents(first, last, chrome.phoneOn);
  const layer = useMemo(() => {
    if (!phoneList.length) return null;
    const extra = phoneMonthItems(phoneList, first, last);
    const items = { ...data.items };
    for (const [d, list] of Object.entries(extra)) items[d] = [...(items[d] ?? []), ...list];
    return { items, agenda: [...data.agenda, ...phoneAgendaOn(phoneList, date)] };
  }, [phoneList, first, last, data.items, data.agenda, date]);
  return (
    <MonthScreen
      {...chrome}
      {...data}
      {...layer}
      onOpenPhone={openPhoneKey}
      onPrev={prevMonth}
      onNext={nextMonth}
      onToday={goToday}
      onSelectDate={selectDate}
      onToggleEvent={toggle}
      onOpenEvent={openQuick}
      onLongPressEvent={openTaskKey}
      onOpenYear={openYear}
    />
  );
};
