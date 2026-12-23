/** Выбор «этот раз / этот и следующие / вся серия»: сколько повторов и какие даты затронуты */
import { plural } from '@/lib/plans';
import { occurrences, isoOf, dayNo, instance } from '@/lib/recur';
import { shortDate } from '@/lib/dates';
import type { Task } from '@/lib/types';

export type SeriesScopeKey = 'one' | 'following' | 'all';
export type SeriesOption = { scope: SeriesScopeKey; label: string; sub: string; dates: string[]; confirm: string };

const VERB = { move: 'Перенести', edit: 'Изменить', delete: 'Удалить' } as const;
const FAR = 366 * 5;
const LIMIT = 400;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Без конца (или очень длинная серия) число повторов не называем */
export function seriesOptions(task: Task, occ: string, scopes: readonly SeriesScopeKey[], verb: keyof typeof VERB) {
  const start = task.date ?? occ;
  const all = occurrences(task, start, isoOf(dayNo(occ) + FAR), LIMIT);
  const endless = !task.repeat?.until && !task.repeat?.count || all.length >= LIMIT;
  const at = Math.max(0, all.indexOf(occ));
  const from = Math.max(0, Math.min(at - 2, all.length - 5));
  const strip = all.slice(from, from + 5);
  const option = (scope: SeriesScopeKey): SeriesOption => {
    const dates = scope === 'one' ? [occ] : scope === 'following' ? all.slice(at) : all;
    const n = dates.length;
    const open = endless && scope !== 'one';
    const first = dates[0] ?? occ;
    const last = dates[n - 1] ?? occ;
    return {
      scope, dates,
      label: scope === 'one' ? 'Только этот раз' : scope === 'following' ? 'Этот и следующие' : 'Вся серия',
      sub: scope === 'one' ? cap(shortDate(occ)) : open ? `С ${shortDate(first)}, без даты окончания` : `${cap(shortDate(first))} – ${shortDate(last)} · ${n} ${plural(n, 'повтор', 'повтора', 'повторов')}`,
      confirm: open ? `${VERB[verb]} ${scope === 'all' ? 'всю серию' : 'этот и следующие'}` : `${VERB[verb]} ${n} ${plural(n, 'повтор', 'повтора', 'повторов')}`,
    };
  };
  const doneCount = all.filter((d) => task.doneDates?.includes(d)).length;
  return { options: scopes.map(option), days: strip.map((date) => ({ date, done: !!task.doneDates?.includes(date) })), doneCount, when: whenOf(instance(task, occ)) };
}

const whenOf = (t: Pick<Task, 'date' | 'time'>) => [t.date ? cap(shortDate(t.date)) : '', t.time ?? ''].filter(Boolean).join(' · ');
