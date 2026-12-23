// Домой: даты, дела на сегодня и завтра, три последних события, поиск без сети
import { eventLines, isFreshEvent } from '@/lib/activity';
import { plainLine } from '@/lib/note';
import { addDays as shiftDate, fromISODate, toISODate } from '@/lib/dates';
import { KIND_LABEL } from '@/lib/types';
import type { Activity, ID, Task, User } from '@/lib/types';
import { PERSONAL, listViewId, scopeFilter, taskGroups } from '@/lib/visibility';
import type { HomeEvent, HomeHit, HomeKind, HomeProps } from '@/screens/home/types';
import { colorOf, eventNote, letterOf, peopleIds, userOf, wishOwnerOf } from './common/people';
import type { ColorMap } from './common/people';
import { genitive } from './common/ru';
import { instancesIn } from './common/tasks';
import { dateOfStamp, timeOfStamp } from './common/when';
import type { Snapshot } from './snapshot';

export type HomeData = Pick<HomeProps, 'dateLabel' | 'tomorrowLabel' | 'today' | 'tomorrow' | 'activity' | 'search' | 'scopes' | 'recall'>;

const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
/** Не больше результатов поиска — для производительности списка */
const LIMIT = 60;
const addDays = (iso: string, n: number) => toISODate(shiftDate(fromISODate(iso), n));

/** «Вс, 20 декабря» */
const longLabel = (iso: string) => {
  const d = fromISODate(iso);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
/** «21 дек» */
const shortLabel = (iso: string) => {
  const d = fromISODate(iso);
  return `${d.getDate()} ${MON[d.getMonth()]}`;
};

/** Без регистра, ё = е */
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
const linesOf = (...texts: (string | null | undefined)[]) => texts.flatMap((t) => (t ?? '').split('\n').map(plainLine).filter(Boolean));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Дело дня: ключ не зависит от отметки, описание в sub, цвет автора */
function taskHit(t: Task, day: string, colors: ColorMap): HomeHit {
  const hit: HomeHit = {
    key: t.occ ? `task:${t.id}@${t.occ}` : `task:${t.id}`,
    kind: 'task',
    id: t.id,
    title: t.title,
    done: !!t.doneAt,
    color: colorOf(colors, t.createdBy),
  };
  const sub = linesOf(t.note)[0];
  // Многодневное, начатое раньше, — без времени начала; в последний день — «до 15:00»
  const time = t.date === day ? t.time : t.endDate === day && t.endTime ? `до ${t.endTime}` : null;
  if (t.occ) hit.occ = t.occ;
  if (sub) hit.sub = sub;
  if (time) hit.time = time;
  return hit;
}

const idsOf = (xs: readonly { id: ID }[]) => new Set(xs.map((x) => x.id));

/** Три последних доступных события, свои — тоже */
function events(s: Snapshot, colors: ColorMap, today: string): HomeEvent[] {
  const me = s.me.id;
  const groups = idsOf(s.groups);
  const people = new Set(peopleIds(s));
  const pools: Record<string, Set<ID>> = { task: idsOf(s.tasks), watch: idsOf(s.watch), wish: idsOf(s.wishes), idea: idsOf(s.ideas), topic: idsOf(s.topics) };
  const ok = (e: Activity) => {
    const [type = '', act = ''] = String(e.kind).split('.');
    const mine = e.actor === me;
    if (e.scope.startsWith('self:') && (!mine || e.scope !== `self:${me}`)) return false;
    if (!mine && e.scope === `u:${me}`) return false;
    if (!e.scope.startsWith('self:') && !e.scope.startsWith('u:') && !groups.has(e.scope)) return false;
    if (type === 'idea' && !mine && !eventNote(e, s, me)) return false;
    if (e.groupId && !groups.has(e.groupId)) return false;
    if (e.scope.startsWith('u:') && !people.has(e.scope.slice(2))) return false;
    // Сюрприз: кто-то подарил мою хотелку
    if (e.kind === 'wish.done' && !mine && wishOwnerOf(e, s.wishes) === me) return false;
    // Запись удалили или она больше не видна — не раскрываем (у удаления название уже в событии)
    const pool = pools[type];
    return !e.itemId || act === 'delete' || !pool || pool.has(e.itemId);
  };
  const unique = new Map<string, Activity>();
  for (const e of s.activity) if (!unique.has(e.id)) unique.set(e.id, e);
  const stamp = (e: Activity) => Date.parse(e.at) || 0;
  const sorted = [...unique.values()].sort((a, b) => stamp(b) - stamp(a) || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));
  const yesterday = addDays(today, -1);
  const out: HomeEvent[] = [];
  for (const e of sorted) {
    if (out.length === 3) break;
    if (!ok(e)) continue;
    const mine = e.actor === me;
    const user = userOf(s, e.actor);
    const { action, info } = eventLines(e, user, s.users, mine, today);
    const series = e.kind.startsWith('watch.') && s.watch.some((w) => w.id === e.itemId && w.groupId === e.groupId && w.kind === 'series');
    const detail = series ? action.replace(/фильм$/, 'сериал') : action;
    if (!detail) continue;
    // Названия личных записей остаются на клиенте. В журнал уходит только идентификатор.
    let target = e.title;
    if (e.itemId && !e.kind.endsWith('.delete')) {
      if (e.kind.startsWith('idea.')) {
        const note = eventNote(e, s, me);
        target = linesOf(note?.text)[0];
      } else if (mine && e.scope === `self:${me}` && e.kind.startsWith('task.')) {
        target = s.tasks.find((t) => t.id === e.itemId && t.createdBy === me)?.title;
      }
    }
    const day = Number.isNaN(Date.parse(e.at)) ? '' : dateOfStamp(e.at);
    const time = !day ? '' : day === today ? timeOfStamp(e.at) : day === yesterday ? 'вчера' : shortLabel(day);
    out.push({ id: e.id, title: mine ? 'Вы' : (user?.name ?? 'Участник'), detail, target, time,
      info, fresh: isFreshEvent(e, me, s.activitySeen), gone: e.kind.endsWith('.delete'),
      letter: user ? letterOf(user) : '?', color: colorOf(colors, e.actor) });
  }
  return out;
}

/** «От Олега», «От Лены» */
const fromName = (u?: User) => (u ? genitive(u.name, u.gender) : '');

type Rec = { scopes: readonly ID[]; hit: HomeHit; type: string; meta: string; title: string; lines: string[]; norms: string[] };

/** Все видимые записи всех групп для поиска без сети */
function records(s: Snapshot, colors: ColorMap): Rec[] {
  const me = s.me.id;
  const groups = idsOf(s.groups);
  const people = new Set(peopleIds(s));
  const nameOf = (id: ID) => (id === me ? '' : (userOf(s, id)?.name ?? ''));
  const topics = new Map(s.topics.map((t) => [t.id, t.title]));
  const topicGroups = new Map(s.topics.map((t) => [t.id, t.groupIds]));
  const groupName = (id?: ID) => s.groups.find((g) => g.id === id)?.name ?? '';
  const out: Rec[] = [];
  const inGroups = (ids: readonly ID[]) => ids.filter((g) => groups.has(g));
  const add = (hit: HomeHit, type: string, lines: string[], meta: string, scopes: readonly ID[]) => {
    if (hit.title.trim()) out.push({ scopes, hit, type, meta, lines, title: norm(hit.title), norms: lines.map(norm) });
  };
  for (const t of s.tasks) {
    if (t.createdBy !== me && !taskGroups(t, s.groups, me).length) continue;
    const shown = taskGroups(t, s.groups, me);
    const when = t.date ? `${shortLabel(t.date)}${t.time ? ` · ${t.time}` : ''}` : 'без даты';
    add({ key: `task:${t.id}`, kind: 'task', id: t.id, title: t.title, done: !t.repeat && !!t.doneAt, color: colorOf(colors, t.createdBy) }, 'Дело', linesOf(t.note), [groupName(shown.includes(t.groupId) ? t.groupId : shown[0]), when].filter(Boolean).join(' · '), shown.length ? shown : [PERSONAL]);
  }
  for (const w of s.wishes) {
    if (!people.has(w.ownerId)) continue;
    add({ key: `${w.ownerId}/${w.id}`, kind: 'wish', id: w.id, title: w.title, done: !!w.receivedAt, color: colorOf(colors, w.ownerId) }, w.ownerId === me ? 'Моё желание' : 'Желание', linesOf(w.note, w.link), w.ownerId === me ? (w.receivedAt && w.giftedBy ? `От ${fromName(userOf(s, w.giftedBy))}` : '') : nameOf(w.ownerId),
      w.ownerId === me ? [PERSONAL, ...groups] : s.groups.filter((g) => g.memberIds.includes(w.ownerId)).map((g) => g.id));
  }
  for (const w of s.watch) {
    if (!groups.has(w.groupId)) continue;
    add({ key: `watch:${w.id}`, kind: 'watch', id: w.id, title: w.title, done: !!w.watchedAt, color: colorOf(colors, w.addedBy) }, cap((w.kind && KIND_LABEL[w.kind]) || 'фильм'), linesOf(w.description), [groupName(w.groupId), w.year ? String(w.year) : ''].filter(Boolean).join(' · '), [w.groupId]);
  }
  for (const t of s.topics) {
    if (t.ownerId !== me && !t.groupIds.some((g) => groups.has(g))) continue;
    add({ key: `topic:${t.id}`, kind: 'note', id: t.id, title: t.title, color: colorOf(colors, t.ownerId) }, 'Тема', linesOf(t.body), nameOf(t.ownerId), t.groupIds.length ? inGroups(t.groupIds) : [PERSONAL]);
  }
  for (const i of s.ideas) {
    if (i.ownerId !== me) continue;
    const [title = '', ...rest] = linesOf(i.text);
    add({ key: `idea:${i.id}`, kind: 'note', id: i.id, title, color: colorOf(colors, me) }, 'Заметка', rest, i.topicId ? (topics.get(i.topicId) ?? '') : 'без темы', topicGroups.get(i.topicId ?? '')?.length ? inGroups(topicGroups.get(i.topicId ?? '') ?? []) : [PERSONAL]);
  }
  return out;
}

/** Короткий фрагмент строки вокруг совпадения */
function snippet(line: string, token: string): string {
  const n = norm(line);
  const i = n.length === line.length ? Math.max(0, n.indexOf(token)) : 0;
  const from = Math.max(0, i - 20);
  const to = Math.min(line.length, i + token.length + 40);
  return `${from > 0 ? '…' : ''}${line.slice(from, to).trim()}${to < line.length ? '…' : ''}`;
}

/** Все слова запроса должны найтись; сначала совпадения в заголовке, затем в тексте */
function searchIn(recs: readonly Rec[], query: string, kind?: HomeKind, limit = LIMIT, scope?: ID): HomeHit[] {
  const tokens = norm(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const byTitle: HomeHit[] = [];
  const byText: HomeHit[] = [];
  const hit = (r: Rec, ctx: string): HomeHit => ({ ...r.hit, sub: [r.type, ctx].filter(Boolean).join(' · '), label: r.type, context: r.meta, words: tokens });
  for (const r of recs) {
    if (kind && r.hit.kind !== kind) continue;
    if (scope && !r.scopes.includes(scope)) continue;
    if (!tokens.every((tk) => r.title.includes(tk) || r.norms.some((l) => l.includes(tk)))) continue;
    const miss = tokens.find((tk) => !r.title.includes(tk));
    if (!miss) byTitle.push(hit(r, r.meta));
    else {
      const text = snippet(r.lines[r.norms.findIndex((l) => l.includes(miss))] ?? '', miss);
      byText.push({ ...hit(r, text), snippet: text, inText: true });
    }
    if (byTitle.length >= limit) break;
  }
  return [...byTitle, ...byText].slice(0, limit);
}

export function homeData(s: Snapshot, colors: ColorMap, today: string): HomeData {
  const tomorrow = addDays(today, 1);
  const scope = scopeFilter({ viewId: listViewId(s) ?? s.groups[0]?.id ?? null, groups: s.groups, meId: s.me.id });
  const day = (iso: string) => instancesIn(s.tasks, scope, iso, iso).map((t) => taskHit(t, iso, colors));
  let recs: Rec[] | null = null;
  return {
    dateLabel: longLabel(today),
    tomorrowLabel: shortLabel(tomorrow),
    today: day(today),
    tomorrow: day(tomorrow),
    activity: events(s, colors, today),
    search: (query, kind, limit, scope) => searchIn((recs ??= records(s, colors)), query, kind, limit, scope),
    scopes: [{ id: PERSONAL, name: 'Личное' }, ...s.groups.map((g) => ({ id: g.id, name: g.name }))],
    recall: (keys) => { const all = (recs ??= records(s, colors)); return keys.flatMap((k) => { const r = all.find((x) => x.hit.key === k); return r ? [{ ...r.hit, label: r.type, context: r.meta }] : []; }); },
  };
}
