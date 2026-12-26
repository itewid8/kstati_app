/**
 * «Недавно удалённые»: всё, что удалили (дела, хотелки, «Смотреть», темы, заметки), 30 дней лежит здесь.
 * Попадает сюда из одного места — «ВЕРНУТЬ» после удаления (store.withUndo): что исчезло из списков, то и удалено.
 * Вернуть — записи снова в списках (синхронизация отправит их на сервер с теми же id); удалить навсегда — только отсюда.
 * Тема возвращается вместе с заметками, удалёнными вместе с ней; план — с подзадачами.
 */
import type { ID, Idea, Task, Topic, WatchItem, Wish } from './types';
import { splitTitle, plainLine } from './note';
import { PERSONAL } from './visibility';

export type TrashKind = 'task' | 'wish' | 'watch' | 'topic' | 'idea';
export type TrashEntry =
  | { kind: 'task'; item: Task; deletedAt: string; batch: string }
  | { kind: 'wish'; item: Wish; deletedAt: string; batch: string }
  | { kind: 'watch'; item: WatchItem; deletedAt: string; batch: string }
  | { kind: 'topic'; item: Topic; deletedAt: string; batch: string }
  | { kind: 'idea'; item: Idea; deletedAt: string; batch: string };

export type TrashLists = { tasks: Task[]; wishes: Wish[]; watch: WatchItem[]; topics: Topic[]; ideas: Idea[] };

export const TRASH_DAYS = 30;
const MAX = 1000;
const DAY_MS = 86_400_000;

/** Фильм уникален только внутри группы: одинаковый id в другой группе — другая запись */
const itemKey = (kind: TrashKind, item: { id: ID }) => (kind === 'watch' ? `${(item as WatchItem).groupId}:${item.id}` : item.id);
export const trashKey = (e: Pick<TrashEntry, 'kind' | 'item'>) => `${e.kind}:${itemKey(e.kind, e.item)}`;
/** Внутренний ключ: папки и заметки разных владельцев с одинаковым id — разные записи */
const ownerKey = (kind: TrashKind, item: { id: ID }) =>
  kind === 'topic' || kind === 'idea' ? `${(item as Topic | Idea).ownerId}:${item.id}` : itemKey(kind, item);
const recordKey = (e: Pick<TrashEntry, 'kind' | 'item'>) => `${e.kind}:${ownerKey(e.kind, e.item)}`;

const LIST: Record<TrashKind, keyof TrashLists> = { task: 'tasks', wish: 'wishes', watch: 'watch', topic: 'topics', idea: 'ideas' };

/** Что исчезло из списков между before и after — в корзину (одной пачкой) */
export function removedEntries(before: Partial<TrashLists>, after: TrashLists, now: string, batch: string): TrashEntry[] {
  const out: TrashEntry[] = [];
  (Object.keys(LIST) as TrashKind[]).forEach((kind) => {
    const key = LIST[kind];
    const was = before[key] as { id: ID }[] | undefined;
    if (!was) return;
    const still = new Set((after[key] as { id: ID }[]).map((x) => ownerKey(kind, x)));
    for (const item of was) if (!still.has(ownerKey(kind, item))) out.push({ kind, item, deletedAt: now, batch } as TrashEntry);
  });
  return out;
}

/** Новые записи в начало; одна запись — один раз; старше 30 дней и сверх 1000 — уходят */
export function addToTrash(trash: readonly TrashEntry[], add: readonly TrashEntry[], now = Date.now()): TrashEntry[] {
  const keys = new Set(add.map(trashKey));
  return [...add, ...trash.filter((e) => !keys.has(trashKey(e)))].filter((e) => now - Date.parse(e.deletedAt) < TRASH_DAYS * DAY_MS).slice(0, MAX);
}

/** Выбранные + то, что удалено вместе с ними (заметки темы, подзадачи плана) */
export function withDependents(trash: readonly TrashEntry[], keys: ReadonlySet<string>): Set<string> {
  const out = new Set(keys);
  // Очередь растёт по ходу обхода: так находим вложенное на любой глубине
  const queue = trash.filter((e) => keys.has(trashKey(e)));
  const seen = new Set(queue.map(recordKey));
  for (const e of queue) {
    for (const d of trash) {
      if (d.batch !== e.batch || seen.has(recordKey(d))) continue;
      const inside =
        (e.kind === 'topic' && d.kind === 'idea' && d.item.topicId === e.item.id && d.item.ownerId === e.item.ownerId) ||
        (e.kind === 'topic' && d.kind === 'topic' && d.item.parentId === e.item.id && d.item.ownerId === e.item.ownerId) ||
        (e.kind === 'task' && d.kind === 'task' && d.item.parentId === e.item.id);
      if (!inside) continue;
      out.add(trashKey(d));
      seen.add(recordKey(d));
      queue.push(d);
    }
  }
  return out;
}

/**
 * Есть ли доступ к записи (срок не в счёт): есть вход, запись своя (сервер не даст создать чужое);
 * фильм и групповое дело — только из группы, где я участник; личное дело (@me) — можно
 */
function hasAccess(e: TrashEntry, meId: ID | undefined, groups: readonly { id: ID; memberIds: ID[] }[]): boolean {
  if (!meId) return false;
  const me: ID = meId;
  const member = (gid: ID | null | undefined) => !!gid && groups.some((g) => g.id === gid && g.memberIds.includes(me));
  switch (e.kind) {
    case 'watch':
      return member(e.item.groupId);
    case 'task':
      return e.item.createdBy === me && (e.item.groupId === PERSONAL || member(e.item.groupId));
    default:
      return e.item.ownerId === me;
  }
}

/** Почему нельзя вернуть: нет доступа (важнее срока: название не раскрываем) или истекли 30 дней; можно — null */
export function restoreBlock(e: TrashEntry, meId: ID | undefined, groups: readonly { id: ID; memberIds: ID[] }[], now = Date.now()): 'access' | 'expired' | null {
  if (!hasAccess(e, meId, groups)) return 'access';
  return now - Date.parse(e.deletedAt) < TRASH_DAYS * DAY_MS ? null : 'expired';
}

/** Можно ли вернуть запись сейчас: есть доступ и не старше 30 дней */
export const canRestore = (e: TrashEntry, meId: ID | undefined, groups: readonly { id: ID; memberIds: ID[] }[], now = Date.now()): boolean =>
  restoreBlock(e, meId, groups, now) === null;

/**
 * Вернуть записи keys в списки. ok — можно ли вернуть запись (canRestore): нельзя — остаётся в корзине,
 * и удалённое вместе с ней через неё не возвращается. Уже есть в списках — не удваиваем (из корзины уходит).
 * Потерянные тема/план — заметка «Без темы», дело без плана. count — сколько реально добавлено
 */
export function restore(
  lists: TrashLists,
  trash: readonly TrashEntry[],
  keys: ReadonlySet<string>,
  ok: (e: TrashEntry) => boolean = () => true,
): { lists: TrashLists; trash: TrashEntry[]; count: number } {
  const okKeys = new Set(trash.filter((e) => keys.has(trashKey(e)) && ok(e)).map(trashKey));
  // Недоступная папка с тем же id не должна тянуть за собой своё содержимое
  const reachable = trash.filter((e) => (e.kind !== 'topic' && e.kind !== 'idea') || ok(e));
  const all = withDependents(reachable, okKeys);
  const back = trash.filter((e) => all.has(trashKey(e)) && ok(e));
  const taken = new Set(back.map(recordKey));
  const next: TrashLists = { tasks: [...lists.tasks], wishes: [...lists.wishes], watch: [...lists.watch], topics: [...lists.topics], ideas: [...lists.ideas] };
  let count = 0;
  const has = (k: keyof TrashLists, id: ID) => (next[k] as { id: ID }[]).some((x) => x.id === id);
  const hasOwned = (k: 'topics' | 'ideas', id: ID, ownerId: ID) =>
    (next[k] as { id: ID; ownerId: ID }[]).some((x) => x.id === id && x.ownerId === ownerId);
  const hasWatch = (w: WatchItem) => next.watch.some((x) => x.id === w.id && x.groupId === w.groupId);
  const hasWish = (w: Wish) => next.wishes.some((x) => x.id === w.id && x.ownerId === w.ownerId);
  for (const e of back)
    if (e.kind === 'topic' && !hasOwned('topics', e.item.id, e.item.ownerId)) {
      const { parentId: parent, ownerId } = e.item;
      const hasParent =
        !parent ||
        hasOwned('topics', parent, ownerId) ||
        back.some((x) => x.kind === 'topic' && x.item.id === parent && x.item.ownerId === ownerId);
      next.topics.push(hasParent ? e.item : { ...e.item, parentId: null });
      count++;
    }
  for (const e of back)
    if (e.kind === 'task' && !e.item.parentId && !has('tasks', e.item.id)) {
      next.tasks.push(e.item);
      count++;
    }
  for (const e of back) {
    if (e.kind === 'task' && e.item.parentId && !has('tasks', e.item.id)) {
      next.tasks.push(has('tasks', e.item.parentId) ? e.item : { ...e.item, parentId: null });
      count++;
    }
    if (e.kind === 'idea' && !hasOwned('ideas', e.item.id, e.item.ownerId)) {
      next.ideas.unshift(e.item.topicId && !hasOwned('topics', e.item.topicId, e.item.ownerId) ? { ...e.item, topicId: null } : e.item);
      count++;
    }
    if (e.kind === 'wish' && !hasWish(e.item)) {
      next.wishes.push(e.item);
      count++;
    }
    if (e.kind === 'watch' && !hasWatch(e.item)) {
      next.watch.push(e.item);
      count++;
    }
  }
  return { lists: next, trash: trash.filter((e) => !taken.has(recordKey(e))), count };
}

/** Название записи для списка корзины */
export function trashTitle(e: TrashEntry): string {
  if (e.kind === 'idea') {
    const { title, body } = splitTitle(e.item.text);
    return title || plainLine(body.split('\n').find((l) => l.trim()) ?? '') || 'Пустая заметка';
  }
  return e.item.title || 'Без названия';
}

export const TRASH_LABEL: Record<TrashKind, string> = { task: 'Дело', wish: 'Хочу', watch: 'Смотреть', topic: 'Папка', idea: 'Заметка' };

/** Сколько дней осталось до удаления навсегда */
export const daysLeft = (e: Pick<TrashEntry, 'deletedAt'>, now = Date.now()) => Math.max(0, TRASH_DAYS - Math.floor((now - Date.parse(e.deletedAt)) / DAY_MS));
