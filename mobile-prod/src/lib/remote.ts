/**
 * Ответ POST /sync → данные приложения. Чистый модуль (без Expo и хранилища): его проверяют тесты.
 *
 *  - Мапперы (toTask, toWatch, toWish, toTopic, toIdea, toGroup, toUser, toMe) разбирают ответ сервера
 *    без слепых приведений типов: неизвестные поля отбрасываются, недостающие получают значения по умолчанию,
 *    запись без id пропускается.
 *  - mergePull сливает ответ с тем, что на телефоне, и возвращает только поменявшиеся поля хранилища.
 *    Неизменённые записи остаются прежними объектами, а неизменённые списки — прежними массивами:
 *    иначе каждые 15 секунд перерисовывались бы все экраны.
 */
import { NetError } from './http';
import { reuse, reuseList } from './merge';
import type { Op } from './ops';
import {
  CATEGORIES,
  PERSON_COLORS,
  TASK_KINDS,
  type Gender,
  type Genre,
  type Group,
  type GroupCategory,
  type ID,
  type Idea,
  type Kind,
  type Link,
  type LinkRef,
  type LinkType,
  type Me,
  type Origin,
  type PersonColor,
  type ReminderSettings,
  type Repeat,
  type Task,
  type Celebrant,
  type SeriesOrigin,
  type TaskKind,
  type TaskReminderOverride,
  type Topic,
  type User,
  type WatchItem,
  type Wish,
} from './types';
import { PERSONAL } from './visibility';

/** Какие ревизии групп и людей уже скачаны */
/**
 * Ревизии для /sync. tasksAt / tasksSig — когда и при каком составе групп пришли дела: с ними сервер шлёт
 * только изменённые дела (нет — все)
 */
export type Revs = { groups: Record<ID, number>; owners: Record<ID, number>; tasksAt?: string; tasksSig?: string };

/* ---------- разбор значений ---------- */

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === 'string');
const nums = (v: unknown): number[] => list(v).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | null => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : null);
const record = <T>(v: unknown, item: (x: unknown) => T | null): Record<string, T> => {
  const out: Record<string, T> = {};
  for (const [k, x] of Object.entries(obj(v))) {
    const m = item(x);
    if (m !== null) out[k] = m;
  }
  return out;
};

const FREQS = ['day', 'week', 'month', 'year'] as const;
const KINDS: readonly Kind[] = ['movie', 'series', 'cartoon', 'show', 'standup'];
const GENRES: readonly Genre[] = ['comedy', 'drama', 'action', 'thriller', 'horror', 'scifi', 'detective', 'romance', 'adventure', 'documentary'];
const ORIGINS: readonly Origin[] = ['ru', 'foreign'];
const GENDERS: readonly Gender[] = ['m', 'f'];

export function toRepeat(v: unknown): Repeat | null {
  const r = obj(v);
  const freq = oneOf(r.freq, FREQS);
  if (!freq) return null;
  const every = numOrNull(r.every);
  return {
    freq,
    every: every && every >= 1 ? every : 1,
    ...(Array.isArray(r.weekdays) && { weekdays: nums(r.weekdays) }),
    ...(Array.isArray(r.monthDays) && { monthDays: nums(r.monthDays) }),
    ...(Array.isArray(r.months) && { months: nums(r.months) }),
    ...('until' in r && { until: strOrNull(r.until) }),
    ...('count' in r && { count: numOrNull(r.count) }),
  };
}

/** Дело с сервера; groupId — группа, под которой оно пришло (если в записи нет своей) */
/** Именинник с сервера: имя обязательно, id — если есть */
/** Откуда перенесено: все три поля строками */
function extOf(v: unknown): { cal: string; id: string; h: string } | null {
  const r = obj(v);
  return typeof r.cal === 'string' && typeof r.id === 'string' && typeof r.h === 'string' ? { cal: r.cal, id: r.id, h: r.h } : null;
}

/** Реальная календарная дата YYYY-MM-DD */
function isDay(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo, d);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo && dt.getUTCDate() === d;
}

/** Откуда выделен раз серии: id серии (непустой, до 64 символов, не само дело) и реальная дата; иначе — нет */
function seriesOriginOf(v: unknown, selfId: ID): SeriesOrigin | null {
  const r = obj(v);
  const id = r.id;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64 || id === selfId) return null;
  const date = r.date;
  return isDay(date) ? { id, date } : null;
}

function celebrantOf(v: unknown): Celebrant | null {
  const r = obj(v);
  const name = str(r.name).trim();
  if (!name) return null;
  const id = strOrNull(r.id);
  return id ? { id, name } : { name };
}

export function toTask(v: unknown, groupId: ID): Task | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  return {
    id,
    groupId: str(r.groupId, groupId),
    title: str(r.title),
    date: strOrNull(r.date),
    time: strOrNull(r.time),
    note: str(r.note),
    createdBy: str(r.createdBy),
    doneAt: strOrNull(r.doneAt),
    createdAt: str(r.createdAt),
    repeat: toRepeat(r.repeat),
    doneDates: strs(r.doneDates),
    skipDates: strs(r.skipDates),
    reminders: Array.isArray(r.reminders) ? strs(r.reminders) : null,
    endDate: strOrNull(r.endDate),
    endTime: strOrNull(r.endTime),
    people: strs(r.people),
    parentId: strOrNull(r.parentId),
    ...(typeof r.kind === 'string' && r.kind !== 'task' && (TASK_KINDS as readonly string[]).includes(r.kind) && { kind: r.kind as TaskKind }),
    ...(celebrantOf(r.celebrant) && { celebrant: celebrantOf(r.celebrant) }),
    ...(extOf(r.ext) && { ext: extOf(r.ext) }),
    ...(seriesOriginOf(r.seriesOrigin, id) && { seriesOrigin: seriesOriginOf(r.seriesOrigin, id) }),
    ...(r.only === true && { only: true }),
    ...(r.share !== undefined && r.share !== null && { share: record(r.share, (x) => (typeof x === 'boolean' ? x : null)) }),
    ...(Array.isArray(r.in) && { in: strs(r.in) }),
  };
}

/** Подсказка «похоже, имели в виду» с сервера: название обязательно */
function suggestionOf(v: unknown): { title: string; year: number | null } | null {
  const r = obj(v);
  const title = str(r.title).trim();
  return title ? { title, year: numOrNull(r.year) } : null;
}

export function toWatch(v: unknown, groupId: ID): WatchItem | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  return {
    id,
    groupId: str(r.groupId, groupId),
    title: str(r.title),
    kind: oneOf(r.kind, KINDS),
    genres: strs(r.genres).filter((g): g is Genre => (GENRES as readonly string[]).includes(g)),
    origin: oneOf(r.origin, ORIGINS),
    year: numOrNull(r.year),
    ...(typeof r.rating === 'number' && r.rating > 0 && { rating: r.rating }),
    ...(typeof r.kpId === 'number' && Number.isSafeInteger(r.kpId) && r.kpId > 0 && { kpId: r.kpId }),
    ...(typeof r.kpIsSeries === 'boolean' && { kpIsSeries: r.kpIsSeries }),
    ...(typeof r.poster === 'string' && /^https:\/\/(?:image\.openmoviedb\.com\/|avatars\.mds\.yandex\.net\/|cdnrrviubnyuntopbez5\.svc\.cdn\.yandex\.net\/get-kinopoisk-image\/)[^\s]{1,1000}$/.test(r.poster) && { poster: r.poster }),
    ...(typeof r.description === 'string' && r.description.trim() && { description: r.description.trim() }),
    ...(suggestionOf(r.suggestion) && { suggestion: suggestionOf(r.suggestion) }),
    addedBy: str(r.addedBy),
    watchedAt: strOrNull(r.watchedAt),
    createdAt: str(r.createdAt),
  };
}

/** Хотелка; ownerId — человек, под которым она пришла */
export function toWish(v: unknown, ownerId: ID): Wish | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  const giftedBy = strOrNull(r.giftedBy);
  const giftedAt = strOrNull(r.giftedAt);
  return {
    id,
    ownerId: str(r.ownerId, ownerId),
    title: str(r.title),
    note: str(r.note),
    link: str(r.link),
    receivedAt: strOrNull(r.receivedAt),
    createdAt: str(r.createdAt),
    ...(giftedBy && { giftedBy }),
    ...(giftedAt && { giftedAt }),
  };
}

export function toTopic(v: unknown, ownerId: ID): Topic | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  return {
    id,
    ownerId: str(r.ownerId, ownerId),
    title: str(r.title),
    groupIds: strs(r.groupIds),
    createdAt: str(r.createdAt),
    // Нет поля — не трогаем архив; null — не в архиве
    ...('archivedAt' in r && { archivedAt: strOrNull(r.archivedAt) }),
    ...(typeof r.updatedAt === 'string' && { updatedAt: r.updatedAt }),
    // Папка-родитель и ручной порядок: нет поля — корень и порядок не задан
    ...('parentId' in r && { parentId: strOrNull(r.parentId) }),
    ...('sortOrder' in r && { sortOrder: typeof r.sortOrder === 'number' && Number.isFinite(r.sortOrder) ? r.sortOrder : null }),
    // Текст самой темы (сервер не присылает пустой)
    ...(typeof r.body === 'string' && r.body && { body: r.body }),
  };
}

const LINK_TYPES: readonly LinkType[] = ['task', 'watch', 'wish', 'note'];
function toLinkRef(v: unknown): LinkRef | null {
  const r = obj(v);
  const type = LINK_TYPES.find((t) => t === r.type);
  const id = strOrNull(r.id);
  const owner = strOrNull(r.owner);
  return type && id && owner ? { type, id, owner } : null;
}
export function toLink(v: unknown, ownerId: ID): Link | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  const a = toLinkRef(r.a);
  const b = toLinkRef(r.b);
  if (!id || !a || !b || a.type === b.type) return null;
  return { id, ownerId: str(r.ownerId, ownerId), a, b, createdAt: str(r.createdAt) };
}

export function toIdea(v: unknown, ownerId: ID): Idea | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  const createdAt = str(r.createdAt);
  return {
    id,
    ownerId: str(r.ownerId, ownerId),
    topicId: strOrNull(r.topicId),
    text: str(r.text),
    ...('sortOrder' in r && { sortOrder: typeof r.sortOrder === 'number' && Number.isFinite(r.sortOrder) ? r.sortOrder : null }),
    ...(Array.isArray(r.photos) && { photos: r.photos.slice(0, 3).filter((p): p is string => typeof p === 'string' && p.length <= 60000 && p.startsWith('/9j/')) }),
    createdAt,
    updatedAt: str(r.updatedAt, createdAt),
  };
}

export function toGroup(v: unknown): Group | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  return {
    id,
    name: str(r.name),
    category: oneOf<GroupCategory>(r.category, CATEGORIES) ?? 'other',
    inviteCode: str(r.inviteCode),
    memberIds: strs(r.memberIds),
    ownerId: str(r.ownerId),
    adminIds: strs(r.adminIds),
    ...(Array.isArray(r.selectOnly) && { selectOnly: strs(r.selectOnly) }),
  };
}

const toColor = (v: unknown): PersonColor | null =>
  oneOf(v, PERSON_COLORS) ?? (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? (v as PersonColor) : null);

export function toUser(v: unknown): User | null {
  const r = obj(v);
  const id = strOrNull(r.id);
  if (!id) return null;
  const nick = strOrNull(r.nick);
  const gender = oneOf(r.gender, GENDERS);
  const color = toColor(r.color);
  const avatar = strOrNull(r.avatar);
  return {
    id,
    name: str(r.name),
    ...(nick && { nick }),
    ...(gender && { gender }),
    ...(color && { color }),
    ...(avatar && { avatar }),
  };
}

/** Мой профиль: только поля, которые сервер прислал (остальное на телефоне не трогаем) */
export function toMe(v: unknown): Partial<Me> {
  const r = obj(v);
  const u = toUser(v);
  return {
    ...(u ?? {}),
    ...('email' in r && { email: strOrNull(r.email) }),
    ...(typeof r.hasPassword === 'boolean' && { hasPassword: r.hasPassword }),
    ...(typeof r.vk === 'boolean' && { vk: r.vk }),
  };
}

export function toReminderSettings(v: unknown): ReminderSettings | null {
  const r = obj(v);
  if (!Array.isArray(r.timed) && !Array.isArray(r.allDay)) return null;
  return { enabled: typeof r.enabled === 'boolean' ? r.enabled : true, timed: strs(r.timed), allDay: strs(r.allDay) };
}

const mapList = <T>(v: unknown, key: ID, map: (x: unknown, key: ID) => T | null): T[] =>
  list(v).flatMap((x) => {
    const m = map(x, key);
    return m ? [m] : [];
  });

/* ---------- ответ /sync ---------- */

export type SyncResponse = {
  me: Partial<Me>;
  groups: Group[];
  users: User[];
  revs: Revs;
  /** Дела и «Смотреть» групп, где ревизия поменялась */
  items: Record<ID, { tasks: Task[]; watch: WatchItem[] }>;
  /** Видимые мне дела (только если что-то поменялось); нет — дела не менялись. С taskIds — только изменённые */
  tasks?: Task[];
  /** id всех видимых дел: прислали только изменённые — остальные берём свои, которых нет в списке — убираем */
  taskIds?: ID[];
  tasksAt?: string;
  tasksSig?: string;
  wishes: Record<ID, Wish[]>;
  /** Личные напоминания; null — сервер их ещё не знает */
  prefs: { reminders: ReminderSettings | null; overrides: Record<ID, TaskReminderOverride> } | null;
  /** Нет — сервер не знает про идеи (старая версия) */
  ideaRevs?: Record<ID, string>;
  /** Заметки и связи людей (связи хранятся у того, кто связал) */
  notes: Record<ID, { topics: Topic[]; ideas: Idea[]; links: Link[] }>;
};

const revNum = (x: unknown) => numOrNull(x);

export function parseSync(v: unknown): SyncResponse {
  const r = obj(v);
  const revs = obj(r.revs);
  const items: SyncResponse['items'] = {};
  for (const [gid, raw] of Object.entries(obj(r.items))) {
    const all = list(raw);
    items[gid] = {
      tasks: mapList(all.filter((x) => obj(x).type === 'task'), gid, toTask),
      watch: mapList(all.filter((x) => obj(x).type === 'watch'), gid, toWatch),
    };
  }
  const wishes: SyncResponse['wishes'] = {};
  for (const [owner, raw] of Object.entries(obj(r.wishes))) wishes[owner] = mapList(raw, owner, toWish);
  const notes: SyncResponse['notes'] = {};
  for (const [owner, raw] of Object.entries(obj(r.notes))) {
    const n = obj(raw);
    notes[owner] = { topics: mapList(n.topics, owner, toTopic), ideas: mapList(n.ideas, owner, toIdea), links: mapList(n.links, owner, toLink) };
  }
  const p = r.prefs === null || r.prefs === undefined ? null : obj(r.prefs);
  return {
    me: toMe(r.me),
    groups: mapList(r.groups, '', toGroup),
    users: mapList(r.users, '', toUser),
    revs: { groups: record(revs.groups, revNum), owners: record(revs.owners, revNum) },
    items,
    ...(Array.isArray(r.tasks) && { tasks: mapList(r.tasks, PERSONAL, toTask) }),
    ...(Array.isArray(r.taskIds) && { taskIds: strs(r.taskIds) }),
    ...(typeof r.tasksAt === 'string' && { tasksAt: r.tasksAt }),
    ...(typeof r.tasksSig === 'string' && { tasksSig: r.tasksSig }),
    wishes,
    prefs: p && { reminders: toReminderSettings(p.reminders), overrides: record(p.overrides, (x) => (Array.isArray(x) ? strs(x) : null)) },
    ...(r.ideaRevs !== undefined && r.ideaRevs !== null && { ideaRevs: record(r.ideaRevs, strOrNull) }),
    notes,
  };
}

/**
 * Ответ /sync, который можно применять; иначе NetError: данные на телефоне остаются, синхронизация повторится
 * (пустой {} при HTTP 200 разобрался бы в пустые списки, и mergePull стёр бы группы и хотелки).
 * Обязательны me.id (мой), users, groups, revs.groups/owners, items, wishes, prefs (null — сервер их не знает).
 * Необязательны notes/ideaRevs (старый сервер), tasks/taskIds/tasksAt/tasksSig (дела не менялись); items — только изменённые группы.
 * Запись, потерянная при разборе, или повтор id — тоже ошибка
 */
export function checkedSync(raw: unknown, meId: string): SyncResponse {
  const bad = (): never => {
    throw new NetError('bad_response /sync');
  };
  const isObj = (v: unknown): v is Raw => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isStrs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
  const given = (v: unknown) => v !== undefined && v !== null;
  const r = isObj(raw) ? raw : bad();
  if (!meId || !isObj(r.me) || r.me.id !== meId) bad();
  if (!Array.isArray(r.users) || !Array.isArray(r.groups)) bad();
  const revs = isObj(r.revs) ? r.revs : bad();
  const isRevs = (v: unknown) => isObj(v) && Object.values(v).every((x) => numOrNull(x) !== null);
  if (!isRevs(revs.groups) || !isRevs(revs.owners)) bad();
  const isLists = (v: unknown) => isObj(v) && Object.values(v).every((x) => Array.isArray(x));
  if (!isLists(r.items) || !isLists(r.wishes)) bad();
  if (r.prefs === undefined) bad();
  if (r.prefs !== null) {
    const p = isObj(r.prefs) ? r.prefs : bad();
    if (!isObj(p.overrides) || !Object.values(p.overrides).every((x) => isStrs(x))) bad();
    if (given(p.reminders) && !toReminderSettings(p.reminders)) bad();
  }
  if (given(r.tasks) && !Array.isArray(r.tasks)) bad();
  if (given(r.taskIds) && (!isStrs(r.taskIds) || !Array.isArray(r.tasks))) bad();
  if ((given(r.tasksAt) && typeof r.tasksAt !== 'string') || (given(r.tasksSig) && typeof r.tasksSig !== 'string')) bad();
  if (given(r.ideaRevs) && !(isObj(r.ideaRevs) && Object.values(r.ideaRevs).every((x) => typeof x === 'string'))) bad();
  if (given(r.notes)) {
    if (!isObj(r.notes)) bad();
    for (const n of Object.values(obj(r.notes)))
      if (!isObj(n) || !Array.isArray(n.topics) || !Array.isArray(n.ideas) || (given(n.links) && !Array.isArray(n.links))) bad();
  }

  const res = parseSync(r);
  // Всё, что было в ответе, разобралось, и id не повторяются
  const whole = (got: readonly { id: ID }[], src: unknown) => got.length === list(src).length && new Set(got.map((x) => x.id)).size === got.length;
  if (res.me.id !== meId || !whole(res.users, r.users) || !whole(res.groups, r.groups)) bad();
  const rawItems = obj(r.items);
  for (const [gid, x] of Object.entries(res.items)) if (!whole([...x.tasks, ...x.watch], rawItems[gid])) bad();
  const rawWishes = obj(r.wishes);
  for (const [owner, l] of Object.entries(res.wishes)) if (!whole(l, rawWishes[owner])) bad();
  if (res.tasks && !whole(res.tasks, r.tasks)) bad();
  if (res.taskIds && new Set(res.taskIds).size !== res.taskIds.length) bad();
  const rawNotes = obj(r.notes);
  for (const [owner, n] of Object.entries(res.notes)) {
    const x = obj(rawNotes[owner]);
    if (!whole(n.topics, x.topics) || !whole(n.ideas, x.ideas) || !whole(n.links, x.links)) bad();
  }
  return res;
}

/* ---------- слияние ---------- */

/**
 * Дела из ответа: без taskIds — весь список; с taskIds — изменённые поверх своих, порядок — как у сервера.
 * missing — сервер считает видимым дело, которого у нас нет и которое не прислали: нужен полный список
 */
export function mergeTasks(local: readonly Task[], incoming: readonly Task[], ids: readonly ID[] | undefined): { tasks: Task[]; missing: boolean } {
  if (!ids) return { tasks: [...incoming], missing: false };
  const changed = new Map(incoming.map((t) => [t.id, t]));
  const mine = new Map(local.map((t) => [t.id, t]));
  let missing = false;
  const tasks: Task[] = [];
  for (const id of ids) {
    const t = changed.get(id) ?? mine.get(id);
    if (t) tasks.push(t);
    else missing = true;
  }
  return { tasks, missing };
}

/** Группы и люди, по которым есть неотправленные правки: их записи с сервера не берём */
export function pendingScopes(outbox: readonly Op[], meId: string | undefined) {
  const groups = new Set<ID>();
  const owners = new Set<ID>();
  let ideas = false;
  const linkOwners = new Set<ID>();
  for (const o of outbox) {
    if (o.op.startsWith('topic.') || o.op.startsWith('idea.')) {
      ideas = true;
      continue;
    }
    // Связи приходят с заметками того, кто связал
    if (o.op === 'link.put') {
      ideas = true;
      continue;
    }
    if (o.op === 'link.delete') {
      linkOwners.add(o.ownerId);
      continue;
    }
    if (o.op === 'task.put') groups.add(o.task.groupId);
    else if (o.op === 'watch.put') groups.add(o.watch.groupId);
    else if (o.op === 'watch.move') {
      groups.add(o.base.groupId);
      groups.add(o.watch.groupId);
      ideas = true;
    }
    else if (o.op === 'item.delete') groups.add(o.groupId);
    else if (o.op === 'wish.put' || o.op === 'wish.delete') {
      if (meId) owners.add(meId);
    }
    // Подарок меняет хотелку владельца, а не группу
    else if (o.op === 'wish.gift') owners.add(o.ownerId);
    else if ('id' in o && typeof o.id === 'string') groups.add(o.id);
  }
  const ideaOwners = new Set<ID>(linkOwners);
  if (ideas && meId) ideaOwners.add(meId);
  return { groups, owners, ideaOwners };
}

/** Что из хранилища нужно для слияния */
export type LocalData = {
  me: Me | null;
  users: User[];
  groups: Group[];
  currentGroupId: ID | null;
  tasks: Task[];
  watch: WatchItem[];
  wishes: Wish[];
  topics: Topic[];
  ideas: Idea[];
  links: Link[];
  revs: Revs;
  ideaRevs: Record<ID, string>;
  reminders: ReminderSettings;
  overrides: Record<ID, TaskReminderOverride>;
  wishPersonId: ID | null;
  outbox: readonly Op[];
};

export type PullPatch = Partial<Omit<LocalData, 'outbox' | 'me'>> & { me?: Me };

/**
 * Слить ответ /sync с телефоном. patch — только поля, которые действительно поменялись (пусто — setState не нужен).
 * uploadPrefs — сервер ещё не знает личных напоминаний: их надо отправить
 */
export function mergePull(s: LocalData, res: SyncResponse): { patch: PullPatch; uploadPrefs: boolean } {
  // Правки, сделанные за время запроса, не затираем: эти группы заберём в следующий раз
  const pending = pendingScopes(s.outbox, s.me?.id);
  const ownerIds = new Set(Object.keys(res.revs.owners));
  const meId = s.me?.id ?? res.me.id ?? '';
  // Неотправленные правки профиля и групп: устаревший ответ их не откатывает, а вышедшую группу не возвращает
  let pendingProfile = false;
  const leaving = new Set<ID>();
  const editing = new Set<ID>();
  for (const o of s.outbox) {
    const op: string = o.op;
    const id = 'id' in o && typeof o.id === 'string' ? o.id : null;
    if (op === 'profile') pendingProfile = true;
    else if (id && op === 'group.leave') leaving.add(id);
    else if (id && (op === 'group.update' || op === 'group.mode')) editing.add(id);
  }

  // Группы, созданные на телефоне и ещё не отправленные, сохраняем
  const serverGroupIds = new Set(res.groups.map((g) => g.id));
  const localOnly = s.groups.filter((g) => !serverGroupIds.has(g.id) && s.outbox.some((o) => o.op === 'group.create' && o.group.id === g.id));
  const localGroups = new Map(s.groups.map((g) => [g.id, g]));
  const groups = [...res.groups.map((g) => (editing.has(g.id) ? (localGroups.get(g.id) ?? g) : g)), ...localOnly].filter((g) => !leaving.has(g.id));
  // Записи живых групп (включая только что созданные на телефоне) остаются
  const alive = new Set(groups.map((g) => g.id));
  const currentGroupId = alive.has(s.currentGroupId ?? '') || s.currentGroupId === PERSONAL ? s.currentGroupId : (groups[0]?.id ?? PERSONAL);

  const fromServer = Object.entries(res.items).filter(([gid]) => !pending.groups.has(gid));
  const replaced = new Set(fromServer.map(([gid]) => gid));
  const keep = <T extends { groupId: ID }>(local: T[]) => local.filter((x) => alive.has(x.groupId) && !replaced.has(x.groupId));
  const watch = [...keep(s.watch), ...fromServer.flatMap(([, x]) => x.watch)];
  // Дела: сервер шлёт все видимые дела одним списком, когда что-то поменялось.
  // Есть неотправленные правки дел — свой список не трогаем, а ревизию личного календаря сбрасываем: заберём заново
  const pendingTasks = s.outbox.some((o) => o.op === 'task.put' || (o.op === 'item.delete' && !s.watch.some((w) => w.id === o.id)));
  const { tasks, missing } = res.tasks && !pendingTasks ? mergeTasks(s.tasks, res.tasks, res.taskIds) : { tasks: s.tasks, missing: false };
  const tasksTaken = !!res.tasks && !pendingTasks;
  // Пропавшая группа (вышли, исключили, удалили): чужие дела, видимые только через неё, убираем, даже если дела не пришли
  // (счётчики не поменялись). Явный отзыв (share[группа] === false) видимости не даёт. Убрали — ревизию дел сбрасываем
  const gone = new Set([...s.groups.map((g) => g.id), ...leaving].filter((g) => !alive.has(g)));
  const lost = (t: Task) =>
    t.createdBy !== meId &&
    !t.people?.includes(meId) &&
    [t.groupId, ...(t.in ?? [])].some((g) => gone.has(g)) &&
    ![t.groupId, ...(t.in ?? [])].some((g) => alive.has(g) && t.share?.[g] !== false);
  const visibleTasks = gone.size > 0 && (!tasksTaken || leaving.size > 0) ? tasks.filter((t) => !lost(t)) : tasks;
  const dropped = visibleTasks.length !== tasks.length;

  const wishFromServer = Object.entries(res.wishes).filter(([owner]) => !pending.owners.has(owner));
  const replacedOwners = new Set(wishFromServer.map(([o]) => o));
  const wishes = [
    ...s.wishes.filter((w) => ownerIds.has(w.ownerId) && !replacedOwners.has(w.ownerId)),
    ...wishFromServer.flatMap(([, l]) => l),
  ];

  // Ревизии: для групп с неотправленными правками оставляем старые — заберём их заново
  const revs: Revs = {
    groups: Object.fromEntries(
      Object.entries(res.revs.groups).map(([g, r]) => [
        g,
        pending.groups.has(g) || (g === PERSONAL && (pendingTasks || missing)) ? (g === PERSONAL ? -1 : (s.revs.groups[g] ?? -1)) : r,
      ]),
    ),
    owners: Object.fromEntries(Object.entries(res.revs.owners).map(([o, r]) => [o, pending.owners.has(o) ? (s.revs.owners[o] ?? -1) : r])),
  };
  // Отметка дел: взяли — новая; каких-то видимых дел у нас нет (стали видны без правки) — без отметки: в следующий раз всё целиком
  const tasksAt = dropped ? undefined : tasksTaken ? (missing ? undefined : res.tasksAt) : s.revs.tasksAt;
  const tasksSig = dropped ? undefined : tasksTaken ? (missing ? undefined : res.tasksSig) : s.revs.tasksSig;
  if (dropped) revs.groups[PERSONAL] = -1;
  if (tasksAt) revs.tasksAt = tasksAt;
  if (tasksSig) revs.tasksSig = tasksSig;

  const merged: PullPatch = {
    users: reuseList(s.users, pendingProfile && s.me ? res.users.map((u) => (u.id === s.me?.id ? (toUser(s.me) ?? u) : u)) : res.users),
    groups: reuseList(s.groups, groups),
    currentGroupId,
    tasks: reuseList(s.tasks, visibleTasks),
    watch: reuseList(s.watch, watch),
    wishes: reuseList(s.wishes, wishes),
    revs: reuse(s.revs, revs),
    wishPersonId: s.wishPersonId && ownerIds.has(s.wishPersonId) ? s.wishPersonId : null,
  };
  if (s.me) {
    // Профиль ещё не отправлен: эти поля берём свои (и удалённые не возвращаем)
    const fresh: Partial<Me> = { ...res.me };
    if (pendingProfile) for (const k of ['name', 'nick', 'gender', 'color', 'avatar'] as const) delete fresh[k];
    merged.me = reuse(s.me, { ...s.me, ...fresh });
  }
  else if (res.me.id) merged.me = { ...res.me, id: res.me.id, name: res.me.name ?? '' };

  // Идеи: люди, у которых поменялось, — заменяем целиком; людей не из моих групп — убираем.
  // Сервер ещё не знает про идеи (старая версия) — ничего не трогаем
  if (res.ideaRevs) {
    const ideaRevsIn = res.ideaRevs;
    const notesIn = Object.entries(res.notes).filter(([owner]) => !pending.ideaOwners.has(owner));
    const notesReplaced = new Set(notesIn.map(([o]) => o));
    const keepNote = (ownerId: ID) => ownerId in ideaRevsIn && !notesReplaced.has(ownerId);
    merged.topics = reuseList(s.topics, [...s.topics.filter((t) => keepNote(t.ownerId)), ...notesIn.flatMap(([, n]) => n.topics)]);
    merged.ideas = reuseList(s.ideas, [...s.ideas.filter((i) => keepNote(i.ownerId)), ...notesIn.flatMap(([, n]) => n.ideas)]);
    merged.links = reuseList(s.links, [...s.links.filter((l) => keepNote(l.ownerId)), ...notesIn.flatMap(([, n]) => n.links)]);
    const ideaRevs = Object.fromEntries(
      Object.entries(ideaRevsIn).map(([o, r]) => [o, pending.ideaOwners.has(o) ? (s.ideaRevs[o] ?? '') : r]),
    );
    merged.ideaRevs = reuse(s.ideaRevs, ideaRevs);
  }

  // Личные напоминания: если сервер их ещё не знает — отправляем свои; если знает и у нас нет неотправленных правок — берём с сервера
  const pendingPrefs = s.outbox.some((o) => o.op === 'prefs');
  if (res.prefs && !pendingPrefs) {
    merged.overrides = reuse(s.overrides, res.prefs.overrides);
    if (res.prefs.reminders) merged.reminders = reuse(s.reminders, res.prefs.reminders);
  }
  const uploadPrefs = res.prefs === null && !pendingPrefs;

  // В патч — только то, что поменялось по ссылке
  const patch: PullPatch = {};
  const cur = s as unknown as Record<string, unknown>;
  const out = patch as Record<string, unknown>;
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && cur[k] !== v) out[k] = v;
  return { patch, uploadPrefs };
}

/** Есть ли что применять */
export const isEmptyPatch = (p: PullPatch) => Object.keys(p).length === 0;
