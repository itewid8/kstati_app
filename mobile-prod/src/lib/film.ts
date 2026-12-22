import type { Op, WatchOp } from './ops';
import type { Group, Link, LinkRef, WatchItem } from './types';

/** Точная страница Кинопоиска; без корректного id ссылки нет. */
export function filmUrl(item: WatchItem): string | undefined {
  const id = item.kpId;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return undefined;
  const series = item.kpIsSeries ?? (item.kind === 'series' || item.kind === 'show');
  return `https://www.kinopoisk.ru/${series ? 'series' : 'film'}/${id}/`;
}

/** Только поля, разрешённые серверу: метаданные Кинопоиска не передаём. */
export function watchFields(w: WatchItem): WatchOp {
  return {
    id: w.id,
    groupId: w.groupId,
    title: w.title,
    kind: w.kind ?? null,
    genres: w.genres ?? [],
    origin: w.origin ?? null,
    year: w.year ?? null,
    watchedAt: w.watchedAt ?? null,
  };
}

/** moveId последнего ещё не отправленного переноса фильма. */
export function pendingMove(queue: readonly Op[], id: string): string | undefined {
  let last: string | undefined;
  for (const o of queue) {
    if (o.op === 'watch.move' && o.watch.id === id) last = o.moveId;
  }
  return last;
}

/** Операция переноса того же фильма в другую группу. */
export function makeWatchMove(
  old: WatchItem,
  next: WatchItem,
  moveId: string,
  queue: readonly Op[],
): Extract<Op, { op: 'watch.move' }> {
  if (old.id !== next.id || old.groupId === next.groupId) {
    throw new Error('watch.move: нужен один фильм и разные группы');
  }
  const afterMove = pendingMove(queue, old.id);
  return {
    op: 'watch.move',
    moveId,
    base: watchFields(old),
    watch: watchFields(next),
    ...(afterMove ? { afterMove } : {}),
  };
}

/** Перевязывает концы связей на новую группу, если владелец связи состоит в обеих группах. */
export function moveFilmLinks(links: Link[], old: WatchItem, next: WatchItem, groups: readonly Group[]): Link[] {
  if (old.id !== next.id || old.groupId === next.groupId) return links;
  const from = groups.find((g) => g.id === old.groupId);
  const to = groups.find((g) => g.id === next.groupId);
  if (!from || !to) return links;
  const matches = (r: LinkRef) => r.type === 'watch' && r.id === old.id && r.owner === old.groupId;
  const move = (r: LinkRef): LinkRef => (matches(r) ? { ...r, owner: next.groupId } : r);
  return links.map((l) => {
    if (!matches(l.a) && !matches(l.b)) return l;
    if (!from.memberIds.includes(l.ownerId) || !to.memberIds.includes(l.ownerId)) return l;
    return { ...l, a: move(l.a), b: move(l.b) };
  });
}

/** Откат переноса связей: только те объекты, что с тех пор не менялись; удалённые не возвращаем. */
export function undoFilmLinks(current: Link[], before: Link[], after: Link[]): Link[] {
  const originals = new Map(before.map((l) => [l.id, l] as const));
  const restore = new Map<Link, Link>();
  for (const l of after) {
    const original = originals.get(l.id);
    if (original && original !== l) restore.set(l, original);
  }
  return current.map((l) => restore.get(l) ?? l);
}
