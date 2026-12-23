/**
 * C-Plan: план по дням. Период — у самого плана, не по подзадачам: перенос плана подзадачи не двигает.
 * В сетку (steps) попадают подзадачи со временем внутри периода; в список и прогресс (items) — все
 */
import type { IsoDate } from '@/lib/calendarLayout';
import { lastDay, minutesOn, peopleOf } from '@/lib/span';
import type { ID, Task } from '@/lib/types';
import type { PlanScreenProps, PlanStepEvent } from '@/screens/calendar/PlanScreen';
import { colorOf, userOf, type ColorMap } from '../common/people';
import { kidsOf } from '../common/tasks';
import { periodLabel } from '../common/when';
import type { Clock, DataOf } from '../snapshot';
import { isDone, type CalendarSnapshot } from './events';

/** Подзадача в сетке плана: со временем, начинается внутри периода [start, end] */
function stepOf(k: Task, start: IsoDate, end: IsoDate, colors: ColorMap): PlanStepEvent | null {
  if (!k.date || !k.time || k.date < start || k.date > end) return null;
  const span = minutesOn(k, k.date);
  if (!span) return null;
  return {
    id: k.id,
    title: k.title,
    ...(k.note?.trim() ? { note: k.note.trim() } : {}),
    date: k.date,
    start: span[0],
    end: span[1],
    color: colorOf(colors, peopleOf(k)[0] ?? k.createdBy),
    ...(isDone(k) ? { done: true } : {}),
  };
}

/** Период плана без даты: по подзадачам, а если и у них нет дат — сегодня */
function fallbackPeriod(kids: readonly Task[], today: IsoDate): [IsoDate, IsoDate] {
  const dates = kids.flatMap((k) => (k.date ? [k.date, lastDay(k) ?? k.date] : [])).sort();
  return [dates[0] ?? today, dates[dates.length - 1] ?? today];
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
/** «16–18 декабря 2026»; со временем у краёв — обычная подпись периода */
function periodTitle(plan: Task, start: IsoDate, end: IsoDate): string {
  if (!plan.date || plan.time || plan.endTime) return periodLabel(plan);
  const at = (d: IsoDate) => ({ d: Number(d.slice(8)), m: MONTHS[Number(d.slice(5, 7)) - 1], y: d.slice(0, 4) });
  const [a, b] = [at(start), at(end)];
  if (start === end) return `${a.d} ${a.m} ${a.y}`;
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} – ${b.d} ${b.m} ${b.y}`;
  return a.m === b.m ? `${a.d}–${b.d} ${b.m} ${b.y}` : `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
}

/** Данные C-Plan; плана нет (удалён, ещё не пришёл) — null */
export function planGridProps(s: CalendarSnapshot, clock: Pick<Clock, 'today'>, colors: ColorMap, planId: ID): DataOf<PlanScreenProps> | null {
  const plan = s.tasks.find((t) => t.id === planId);
  if (!plan) return null;
  const kids = kidsOf(s.tasks, planId);
  const [startDate, endDate] = plan.date ? [plan.date, lastDay(plan) ?? plan.date] : fallbackPeriod(kids, clock.today);
  const group = s.groups.find((g) => g.id === plan.groupId);
  const who = peopleOf(plan);
  const names = who.flatMap((id) => {
    const u = userOf(s, id);
    return u ? [u.name] : [];
  });
  return {
    caption: group ? `План · ${group.name}` : 'План',
    title: plan.title,
    color: colorOf(colors, who[0] ?? plan.createdBy),
    rangeLabel: periodTitle(plan, startDate, endDate),
    ownerLabel: names.join(', '),
    owners: who.flatMap((id) => { const u = userOf(s, id); return u ? [{ letter: id === s.me.id ? 'Я' : u.name.charAt(0), color: colorOf(colors, id) }] : []; }),
    startDate,
    endDate,
    items: kids.map((k) => ({
      id: k.id,
      title: k.title,
      ...(k.date ? { date: k.date } : {}),
      ...(k.time ? { time: k.time } : {}),
      done: !!isDone(k),
      color: colorOf(colors, peopleOf(k)[0] ?? k.createdBy),
    })),
    steps: kids.flatMap((k) => {
      const step = stepOf(k, startDate, endDate, colors);
      return step ? [step] : [];
    }),
  };
}
