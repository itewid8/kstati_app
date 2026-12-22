import { createHash } from 'node:crypto';
import { HttpError } from './auth.js';
import { grev, irev, type Item, type Link, type LinkRef, type Store, type WatchItem } from './store/index.js';

/** Поля, которые можно изменить через редактор фильма. */
type WatchFields = Pick<WatchItem, 'id' | 'groupId' | 'title' | 'kind' | 'genres' | 'origin' | 'year' | 'watchedAt'>;
export type WatchMove = { moveId: string; base: WatchFields; watch: WatchFields; afterMove?: string };
export type MoveFilm = (old: WatchItem, fields: WatchFields) => Promise<WatchItem>;

const LINK_TTL = 100 * 365 * 24 * 3600;
const conflict = () => new HttpError(409, 'watch_conflict', 'Фильм изменился или уже есть в целевой группе');
const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** Совпадение полей редактора; пустые жанры, страну и год мог дополнить каталог. */
function same(expected: WatchFields, actual: WatchFields): boolean {
  const equal = (a: unknown, b: unknown) => (empty(a) && empty(b)) || JSON.stringify(a) === JSON.stringify(b);
  return (['title', 'watchedAt'] as const).every((k) => equal(expected[k], actual[k]))
    && (['genres', 'origin', 'year', 'kind'] as const).every((k) => empty(expected[k]) || equal(expected[k], actual[k]));
}

async function moveLinks(s: Store, id: string, from: string, to: string): Promise<void> {
  const [source, target] = await Promise.all([s.getGroup(from), s.getGroup(to)]);
  const owners = new Set((source?.memberIds ?? []).filter((u) => target?.memberIds.includes(u)));
  const points = (r: LinkRef, owner: string) => r.type === 'watch' && r.id === id && r.owner === owner;
  const moved = (r: LinkRef): LinkRef => (points(r, from) ? { ...r, owner: to } : r);
  for (const owner of owners) {
    const key = 'links#' + owner;
    let touched = false;
    for (const { value: link } of await s.listLog<Link>(key, '', 1000)) {
      if (points(link.a, from) || points(link.b, from)) {
        await s.putLog(key, link.id, { ...link, a: moved(link.a), b: moved(link.b) }, LINK_TTL);
        touched = true;
      } else if (points(link.a, to) || points(link.b, to)) {
        // Связь могла быть переписана до сбоя, а ревизия ещё нет.
        touched = true;
      }
    }
    if (touched) await s.incr(irev(owner));
  }
}

/** Переносит фильм без транзакции: вставка, условное удаление оригинала, затем ревизии и связи. */
export async function moveWatch(s: Store, userId: string, op: WatchMove, prepare: MoveFilm): Promise<void> {
  const { base, watch, moveId } = op;
  const { id, groupId: from } = base;
  const to = watch.groupId;
  if (!moveId || watch.id !== id || from === to) throw conflict();

  const checkAccess = async () => {
    const groups = await Promise.all([s.getGroup(from), s.getGroup(to)]);
    if (groups.some((g) => !g?.memberIds.includes(userId))) {
      throw new HttpError(403, 'not_member', 'Нет доступа к одной из групп');
    }
  };
  const moveOrigin = createHash('sha256').update(JSON.stringify([userId, from, to, id, moveId])).digest('hex');
  const own = (i: Item | null): i is WatchItem => i?.type === 'watch' && i.moveId === moveId && i.moveOrigin === moveOrigin;
  const bump = async () => {
    await s.incr(grev(from));
    await s.incr(grev(to));
  };
  const finish = async () => {
    await bump();
    await moveLinks(s, id, from, to);
  };
  // Параллельный повтор той же операции мог уже закончить перенос.
  const completed = async () => !(await s.getItem(from, id)) && own(await s.getItem(to, id));
  const rollback = async (copy: Item) => {
    if (await s.compareDeleteItem(copy)) await bump();
  };

  await checkAccess();
  const old = await s.getItem(from, id);
  const existing = await s.getItem(to, id);
  if (existing && !own(existing)) throw conflict();
  if (!old && existing) return finish();
  if (!old || old.type !== 'watch' || (op.afterMove && old.moveId !== op.afterMove)) throw conflict();
  // Копию после сбоя уже изменили в целевой группе: сохраняем обе записи.
  if (existing && !same(watch, existing)) throw conflict();
  if (!same(base, old)) {
    if (existing) await rollback(existing);
    throw conflict();
  }

  const prepared = await prepare(structuredClone(old), watch);
  const next: WatchItem = { ...prepared, id, groupId: to, type: 'watch', moveId, moveOrigin };
  await checkAccess();
  // Оставшуюся после сбоя копию обновляем из актуального оригинала.
  if (!(await s.comparePutItem(next, existing))) {
    if (await completed()) return finish();
    throw conflict();
  }
  if (!(await s.compareDeleteItem(old)) && !(await completed())) {
    await rollback(next);
    throw conflict();
  }
  await finish();
}
