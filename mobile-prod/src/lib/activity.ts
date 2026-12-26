/**
 * Лента активности: как записать событие по-человечески.
 */
import { shortDate, taskWhen } from './dates';
import { pastEnd, type Activity, type Task, type User } from './types';

const FIELD: Record<string, string> = {
  title: 'название',
  date: 'дату',
  time: 'время',
  note: 'описание',
  repeat: 'повтор',
  reminders: 'общие напоминания',
  end: 'длительность',
  people: 'кто участвует',
};

const q = (s?: string) => s ? `«${s}»` : 'личное дело';

/** Правка только даты, времени или длительности — это перенос */
const MOVE_FIELDS = new Set(['date', 'time', 'end']);

/** «перенёс» / «перенесла» / «перенёс(ла)»: у глагола беглая «ё» — окончание pastEnd не подходит */
const moved = (u?: Pick<User, 'gender'> | null) => (u?.gender === 'f' ? 'перенесла' : u?.gender === 'm' ? 'перенёс' : 'перенёс(ла)');

/** Действие без имени: «добавила дело «Баня» на сб 4 окт»; you — своё событие: «(Вы) добавили …» */
export function activityText(e: Activity, actor: User | undefined, users: User[], you = false): string {
  const end = you ? 'и' : pastEnd(actor);
  const v = (stem: string) => `${stem}${end}`;
  const when = e.date ? taskWhen(e.date, e.time ?? null) : '';
  switch (e.kind) {
    case 'task.add':
      return `${v('добавил')} ${e.title ? `дело ${q(e.title)}` : 'личное дело'}${when ? ` на ${when}` : ''}`;
    case 'task.done':
      return `${v('отметил')} ${q(e.title)}${e.date ? ` (${shortDate(e.date)})` : ''}`;
    case 'task.undone':
      return `${v('снял')} отметку с ${q(e.title)}`;
    case 'task.edit': {
      if (e.fields?.length && e.fields.every((x) => MOVE_FIELDS.has(x)) && when) return `${you ? 'перенесли' : moved(actor)} ${q(e.title)} на ${when}`;
      const f = (e.fields ?? []).map((x) => FIELD[x]).filter(Boolean);
      return `${v('изменил')} ${q(e.title)}${f.length ? `: ${f.join(', ')}` : ''}${e.fields?.some((x) => x === 'date' || x === 'time') && when ? ` → ${when}` : ''}`;
    }
    case 'task.delete':
      return e.fields?.includes('occurrence') ? `${v('удалил')} один раз ${q(e.title)} (${e.date ? shortDate(e.date) : ''})` : `${v('удалил')} ${e.title ? `дело ${q(e.title)}` : 'личное дело'}`;
    case 'watch.add':
      return `${v('добавил')} в «Смотреть» ${q(e.title)}`;
    case 'watch.done':
      return `${v('посмотрел')} ${q(e.title)}`;
    case 'watch.delete':
      return `${v('удалил')} из «Смотреть» ${q(e.title)}`;
    case 'wish.add':
      return `${v('добавил')} в «Хочу» ${q(e.title)}`;
    case 'wish.done':
      return `${v('отметил')} хотелку ${q(e.title)} как подаренную`;
    case 'wish.delete':
      return `${v('удалил')} хотелку ${q(e.title)}`;
    case 'member.join':
      return `${v('вступил')} в группу`;
    case 'member.leave':
      if (you) return 'вышли из группы';
      return actor?.gender === 'f' ? 'вышла из группы' : actor?.gender === 'm' ? 'вышел из группы' : 'вышел(а) из группы';
    case 'member.remove':
      return `${v('исключил')} ${users.find((u) => u.id === e.target)?.name ?? 'участника'}`;
    case 'group.rename':
      return `${v('переименовал')} группу в ${q(e.title)}`;
    case 'topic.share':
      return `${v('открыл')} папку ${q(e.title)} группе`;
    case 'idea.add':
      return `${v('добавил')} заметку${e.title ? ` ${q(e.title)}` : ''}`;
    case 'idea.edit':
      return `${v('изменил')} заметку${e.title ? ` ${q(e.title)}` : ''}`;
    case 'idea.delete':
      return `${v('удалил')} заметку${e.title ? ` ${q(e.title)}` : ''}`;
  }
}

/** Чужое событие новее границы просмотра и без локальной отметки о прочтении */
export function isFreshEvent(e: Activity, meId: string | undefined, seen: string): boolean {
  return e.actor !== meId && e.id > seen && e.readAt === undefined;
}

/**
 * Временное событие о своём выполнении, пока отметка ждёт отправки и её можно отменить.
 * Личное дело — без названия: его подставляет адаптер.
 */
export function pendingCompletion(task: Task | undefined, actor: string, stamp: number, occurrence?: string, groupId?: string): Activity | undefined {
  if (!task || !actor) return undefined;
  const done = occurrence ? task.doneDates?.includes(occurrence) : task.doneAt;
  if (!done) return undefined;
  if (!groupId && task.createdBy !== actor) return undefined;
  const moment = new Date(stamp);
  // Ловит и NaN, и числа вне диапазона Date: на них toISOString бросает исключение
  if (Number.isNaN(moment.getTime())) return undefined;
  const at = moment.toISOString();
  const date = occurrence || task.date;
  return {
    id: `${at}#local:${task.id}`,
    at,
    scope: groupId || `self:${actor}`,
    actor,
    kind: 'task.done',
    itemId: task.id,
    ...(groupId ? { groupId, title: task.title } : {}),
    ...(date ? { date } : {}),
    ...(task.time ? { time: task.time } : {}),
  };
}

/** map, который возвращает исходный массив, если ни один элемент не изменился */
function mapSame(events: Activity[], fn: (e: Activity) => Activity): Activity[] {
  const next = events.map(fn);
  return next.some((e, i) => e !== events[i]) ? next : events;
}

function withoutRead(e: Activity): Activity {
  if (!('readAt' in e)) return e;
  const next = { ...e };
  delete next.readAt;
  return next;
}

export function markEventsRead(events: Activity[], ids: readonly string[], meId: string | undefined, seen: string, stamp: number): Activity[] {
  const chosen = new Set(ids);
  return mapSame(events, (e) => (chosen.has(e.id) && isFreshEvent(e, meId, seen) ? { ...e, readAt: stamp } : e));
}

/** Отменяет только отметку stamp: остальные правки и более поздние отметки не трогает */
export function undoEventsRead(events: Activity[], ids: readonly string[], stamp: number): Activity[] {
  const chosen = new Set(ids);
  return mapSame(events, (e) => (chosen.has(e.id) && e.readAt === stamp ? withoutRead(e) : e));
}

/** readAt живёт только на устройстве: берём его из current, а пришедший из сети отбрасываем */
export function mergeEventReads(current: Activity[], incoming: Activity[]): Activity[] {
  const reads = new Map(current.map((e) => [e.id, e.readAt] as const));
  return mapSame(incoming, (e) => {
    const readAt = reads.get(e.id);
    if (readAt === undefined) return withoutRead(e);
    return e.readAt === readAt ? e : { ...e, readAt };
  });
}

/** «Сегодня в 15:30»; date: null — даты нет, undefined — неизвестна */
function whenLabel(date: string | null | undefined, time: string | null | undefined, today: string): string {
  if (date === null) return 'Без даты';
  if (!date) return time ?? '';
  // Считаем целиком в UTC, чтобы часовой пояс не сдвигал день
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const day = date === today ? 'Сегодня' : date === next.toISOString().slice(0, 10) ? 'Завтра' : shortDate(date);
  return time ? `${day} в ${time}` : day;
}

function editLines(e: Activity, today: string): { move: boolean; info: string } {
  const fields: readonly string[] = e.fields ?? [];
  const dateChanged = e.previousDate !== undefined && e.previousDate !== (e.date ?? null);
  const timeChanged = e.previousTime !== undefined && e.previousTime !== (e.time ?? null);
  const shifted = dateChanged || timeChanged || fields.includes('date') || fields.includes('time');
  const move = shifted && fields.every((x) => MOVE_FIELDS.has(x));

  let change = '';
  if (dateChanged || fields.includes('date')) {
    const from = whenLabel(e.previousDate, e.previousTime, today);
    const to = whenLabel(e.date ?? (dateChanged ? null : undefined), e.time, today);
    change = from && to ? `${from} → ${to}` : to;
  } else if (timeChanged) {
    change = `${e.previousTime ?? 'без времени'} → ${e.time ?? 'без времени'}`;
  } else if (fields.includes('time')) {
    change = whenLabel(e.date ?? undefined, e.time, today);
  }
  if (move && change) return { move, info: change };
  const labels = fields.filter((x) => !change || (x !== 'date' && x !== 'time')).map((x) => FIELD[x]).filter(Boolean).join(', ');
  return { move, info: [labels, change].filter(Boolean).join(' · ') };
}

/** Строки карточки: действие без имени и названия (они выводятся отдельно) и подробность */
export function eventLines(e: Activity, actor: User | undefined, users: User[], mine: boolean, today: string): { action: string; info?: string } {
  const v = (stem: string) => `${stem}${mine ? 'и' : pastEnd(actor)}`;
  const lines = (action: string, info = '') => (info ? { action, info } : { action });
  const day = e.date ? whenLabel(e.date, null, today) : '';
  switch (e.kind) {
    case 'task.add':
      return lines(`${v('добавил')} дело`, whenLabel(e.date ?? undefined, e.time, today));
    case 'task.done':
      return lines(`${v('отметил')} дело выполненным`, day);
    case 'task.undone':
      return lines(`${v('снял')} отметку с дела`, day);
    case 'task.edit': {
      const { move, info } = editLines(e, today);
      return lines(`${move ? (mine ? 'перенесли' : moved(actor)) : v('изменил')} дело`, info);
    }
    case 'task.delete':
      return e.fields?.includes('occurrence') ? lines(`${v('удалил')} дело один раз`, day) : lines(`${v('удалил')} дело`);
    case 'watch.add':
      return lines(`${v('добавил')} фильм`);
    case 'watch.done':
      return lines(`${v('посмотрел')} фильм`);
    case 'watch.delete':
      return lines(`${v('удалил')} фильм`);
    case 'wish.add':
      return lines(`${v('добавил')} желание`);
    case 'wish.done':
      return lines(`${v('отметил')} желание как подаренное`);
    case 'wish.delete':
      return lines(`${v('удалил')} желание`);
    case 'group.rename':
      return lines(`${v('переименовал')} группу`);
    case 'topic.share':
      return lines(`${v('открыл')} папку группе`);
    case 'idea.add':
      return lines(`${v('добавил')} заметку`);
    case 'idea.edit':
      return lines(`${v('изменил')} заметку`);
    case 'idea.delete':
      return lines(`${v('удалил')} заметку`);
    default:
      return lines(activityText(e, actor, users, mine));
  }
}
