/**
 * C-Activity: что сделали другие и я сам во всех группах за 30 дней, по дням (новые сверху).
 * «Новое» — чужое, свежее отметки просмотра (seenBefore). Своё — «Вы» и mine, никогда не новое.
 */
import { dayNo } from '@/lib/calendarLayout';
import { activityText, eventLines, isFreshEvent } from '@/lib/activity';
import { plainLine } from '@/lib/note';
import type { Activity, ID } from '@/lib/types';
import { weekday } from '@/screens/calendar/format';
import type { ActivityScreenProps, FeedDay, FeedEvent, FeedPerson } from '@/screens/lists/ActivityScreen';
import { STRANGER_COLOR, colorOf, eventNote, letterOf, userOf, wishOwnerOf, type ColorMap } from '../common/people';
import { dateOfStamp, dayShort, timeOfStamp } from '../common/when';
import type { Clock, DataOf, Snapshot } from '../snapshot';

const WEEKDAY_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'] as const;

/** «ПН 05» → «Пн 05» */
function feedDate(iso: string): string {
  const short = dayShort(iso);
  return short.charAt(0).toUpperCase() + short.slice(1).toLowerCase();
}

/** «Сегодня», «Вчера», раньше — день недели целиком: «Суббота» */
export function feedDayLabel(iso: string, today: string): string {
  const diff = dayNo(today) - dayNo(iso);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return WEEKDAY_FULL[weekday(iso)] ?? '';
}

/** Где это было: название группы как есть; у хотелок группы нет — «Хочу» */
function placeOf(e: Activity, s: Pick<Snapshot, 'groups'>): string {
  const group = e.groupId ? s.groups.find((g) => g.id === e.groupId) : undefined;
  if (group) return group.name;
  if (e.kind.startsWith('wish.')) return 'Хочу';
  return e.kind.startsWith('idea.') ? 'Заметки' : '';
}

function personOf(s: Pick<Snapshot, 'me' | 'users'>, colors: ColorMap, id: ID): FeedPerson {
  const u = userOf(s, id);
  return u ? { name: u.name, letter: letterOf(u), color: colorOf(colors, id) } : { name: 'Кто-то', letter: '?', color: STRANGER_COLOR };
}

/** Не выводим старый заголовок из журнала, когда доступ к самой записи утрачен. */
function eventTarget(e: Activity, s: Snapshot) {
  const id = e.itemId;
  if (e.kind.endsWith('.delete')) return { gone: true, target: e.title, blocked: false };
  if (!id) return { target: e.title, blocked: false };
  const blocked = { blocked: true, target: undefined };
  const personal = e.scope === `self:${s.me.id}`;
  switch (e.kind.split('.')[0]) {
    case 'task': {
      const task = s.tasks.find((t) => t.id === id && (!personal || t.createdBy === s.me.id));
      return task ? { target: personal ? task.title : e.title ?? task.title, blocked: false } : blocked;
    }
    case 'idea': {
      const note = eventNote(e, s, s.me.id);
      return note ? { target: note.text.split('\n').map(plainLine).find(Boolean), blocked: false } : blocked;
    }
    case 'topic':
      if (!s.topics.some((t) => t.id === id)) return blocked;
      break;
    case 'watch':
      if (!s.watch.some((w) => w.id === id && w.groupId === e.groupId)) return blocked;
      break;
    case 'wish': {
      const owner = wishOwnerOf(e, s.wishes);
      if (!s.wishes.some((w) => w.id === id && w.ownerId === owner)) return blocked;
    }
  }
  return { target: e.title, blocked: false };
}

export function activityProps(s: Snapshot, colors: ColorMap, clock: Pick<Clock, 'today'>, seenBefore: string): DataOf<ActivityScreenProps> {
  const days: FeedDay[] = [];
  for (const e of s.activity) {
    const mine = e.actor === s.me.id;
    // Сюрприз: чужой подарок моей хотелки сервер мне не присылает — и если пришлёт, не показываем
    if (!mine && e.kind === 'wish.done' && (e.scope === `u:${s.me.id}` || wishOwnerOf(e, s.wishes) === s.me.id)) continue;
    const iso = dateOfStamp(e.at);
    const person = personOf(s, colors, e.actor);
    const target = eventTarget(e, s);
    const actor = userOf(s, e.actor);
    const lines = eventLines(e, actor, s.users, mine, clock.today);
    if (e.kind.startsWith('watch.') && s.watch.some((w) => w.id === e.itemId && w.groupId === e.groupId && w.kind === 'series')) {
      lines.action = lines.action.replace(/фильм$/, 'сериал');
    }
    const event: FeedEvent = {
      id: e.id,
      groupId: e.groupId,
      ...target,
      ...(!target.blocked && lines),
      person: mine ? { ...person, name: 'Вы' } : person,
      text: target.blocked ? 'Запись недоступна' : activityText(e, actor, s.users, mine),
      time: timeOfStamp(e.at),
      group: placeOf(e, s),
      // Своё никогда не новое
      fresh: isFreshEvent(e, s.me.id, seenBefore),
      mine,
    };
    const last = days[days.length - 1];
    if (last && last.id === iso) last.events.push(event);
    else days.push({ id: iso, label: feedDayLabel(iso, clock.today), date: feedDate(iso),
      shortDate: new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }), events: [event] });
  }
  return { caption: 'Все группы', days };
}
