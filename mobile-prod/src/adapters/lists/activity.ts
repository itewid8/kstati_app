/**
 * C-Activity: что сделали другие и я сам во всех группах за 30 дней, по дням (новые сверху).
 * «Новое» — чужое, свежее отметки просмотра (seenBefore). Своё — «Вы» и mine, никогда не новое.
 */
import { dayNo } from '@/lib/calendarLayout';
import { activityText } from '@/lib/activity';
import type { Activity, ID } from '@/lib/types';
import { weekday } from '@/screens/calendar/format';
import type { ActivityScreenProps, FeedDay, FeedEvent, FeedPerson } from '@/screens/lists/ActivityScreen';
import { STRANGER_COLOR, colorOf, letterOf, userOf, wishOwnerOf, type ColorMap } from '../common/people';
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

export function activityProps(s: Snapshot, colors: ColorMap, clock: Pick<Clock, 'today'>, seenBefore: string): DataOf<ActivityScreenProps> {
  const days: FeedDay[] = [];
  for (const e of s.activity) {
    const mine = e.actor === s.me.id;
    // Сюрприз: чужой подарок моей хотелки сервер мне не присылает — и если пришлёт, не показываем
    if (!mine && e.kind === 'wish.done' && (e.scope === `u:${s.me.id}` || wishOwnerOf(e, s.wishes) === s.me.id)) continue;
    const iso = dateOfStamp(e.at);
    const person = personOf(s, colors, e.actor);
    const event: FeedEvent = {
      id: e.id,
      person: mine ? { ...person, name: 'Вы' } : person,
      text: activityText(e, userOf(s, e.actor), s.users, mine),
      time: timeOfStamp(e.at),
      group: placeOf(e, s),
      // Своё никогда не новое
      fresh: !mine && e.id > seenBefore,
      mine,
    };
    const last = days[days.length - 1];
    if (last && last.id === iso) last.events.push(event);
    else days.push({ id: iso, label: feedDayLabel(iso, clock.today), date: feedDate(iso), events: [event] });
  }
  return { caption: 'Все группы', days };
}
