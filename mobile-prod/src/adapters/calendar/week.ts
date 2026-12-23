/** C-Week: неделя с понедельника — полосы за неделю и дела со временем по дням */
import type { IsoDate } from '@/lib/calendarLayout';
import type { ID } from '@/lib/types';
import type { TimedEvent } from '@/screens/calendar/types';
import type { WeekScreenProps } from '@/screens/calendar/WeekScreen';
import { groupPeople, type ColorMap } from '../common/people';
import type { Clock } from '../snapshot';
import { barsOf, daysBetween, groupInstances, isDone, lastDayOf, mondayOf, planIndex, shiftDay, timedOn, type CalendarData, type CalendarSnapshot } from './events';

export type WeekOptions = {
  /** Любой день недели (s.calendarDate) */
  date: IsoDate;
  hidden: readonly ID[];
};

export function weekProps(s: CalendarSnapshot, clock: Clock, colors: ColorMap, { date, hidden }: WeekOptions): CalendarData<WeekScreenProps> {
  const weekStart = mondayOf(date);
  const weekEnd = shiftDay(weekStart, 6);
  const instances = groupInstances(s, weekStart, weekEnd, hidden);
  const plans = planIndex(s.tasks);
  const events: Record<IsoDate, TimedEvent[]> = {};
  for (const day of daysBetween(weekStart, weekEnd)) {
    const list = timedOn(instances, day, plans);
    if (list.length) events[day] = list;
  }
  // Период без времени целиком в этой неделе виден по длине полосы: вместо дат — счётчик подзадач плана «1/4»
  const bars = (list: ReturnType<typeof barsOf>) => list.map((bar) => {
    const task = s.tasks.find((t) => t.id === bar.id);
    if (!task?.date || task.time || task.date < weekStart || lastDayOf(task) > weekEnd) return bar;
    const { meta: _dates, plan, ...rest } = bar;
    if (!plan) return rest;
    const kids = s.tasks.filter((t) => t.parentId === task.id);
    return kids.length ? { ...rest, meta: ` ${kids.filter(isDone).length}/${kids.length}` } : bar;
  });
  return {
    people: groupPeople(s, colors, s.currentGroupId),
    hiddenPeople: hidden,
    weekStart,
    today: clock.today,
    now: clock.now,
    bars: bars(barsOf(instances, plans)),
    events,
  };
}
