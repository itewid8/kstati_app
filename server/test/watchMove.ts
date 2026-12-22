import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memory.js';
import { HttpError } from '../src/auth.js';
import { Data } from '../src/api.js';
import { moveWatch, type MoveFilm, type WatchMove } from '../src/watchMove.js';
import { grev, irev, type Link, type WatchItem } from '../src/store/index.js';

const now = '2026-12-22T10:00:00.000Z';
const userId = 'test-user';
const base = { id: 'movie-1', groupId: 'first', title: 'Премьера', kind: 'movie', genres: ['drama'], origin: null, year: 2024, watchedAt: null };
const watch = { ...base, groupId: 'second' };
const move = { moveId: 'test-move-1', base, watch };
const original: WatchItem = { ...base, type: 'watch', rating: 7.8, kpId: 1, createdAt: now, updatedAt: now, addedBy: userId };
const prepare: MoveFilm = async (old, fields) => ({ ...old, ...fields });
async function setup() {
  const db = new MemoryStore();
  for (const id of ['first', 'second']) {
    await db.putGroup({ id, name: id, category: 'family', inviteCode: id, ownerId: userId, adminIds: [], memberIds: [userId], createdAt: now });
  }
  await db.putItem(original);
  return db;
}

const op = move as WatchMove;
const film = async (db: MemoryStore, gid: string) => (await db.getItem(gid, base.id)) as (WatchItem & { moveId?: string }) | null;
const fails = (run: Promise<void>, status: number) =>
  assert.rejects(run, (e: unknown) => e instanceof HttpError && Object.values(e).includes(status));
async function members(db: MemoryStore, gid: string, memberIds: string[]) {
  const group = await db.getGroup(gid);
  assert.ok(group);
  await db.putGroup({ ...group, memberIds });
}
function trackRevs(db: MemoryStore) {
  const keys: string[] = [];
  const incr = db.incr.bind(db);
  db.incr = async (key) => { keys.push(key); return incr(key); };
  return keys;
}
/** Сбой перед удалением оригинала: остаются обе записи. */
async function crashBeforeDelete(db: MemoryStore) {
  const remove = db.compareDeleteItem.bind(db);
  db.compareDeleteItem = async () => { throw new Error('crash'); };
  await assert.rejects(moveWatch(db, userId, op, prepare), /crash/);
  db.compareDeleteItem = remove;
  assert.ok(await film(db, 'first'));
  assert.ok(await film(db, 'second'));
}

// Успех, повтор без затирания новой правки, обратный перенос.
{
  const db = await setup();
  const revs = trackRevs(db);
  await moveWatch(db, userId, { ...op, watch: { ...op.watch, title: 'Новое имя' } }, prepare);
  assert.equal(await film(db, 'first'), null);
  const moved = await film(db, 'second');
  assert.ok(moved);
  assert.equal(moved.title, 'Новое имя');
  assert.equal(moved.moveId, op.moveId);
  assert.equal(moved.rating, original.rating);
  assert.ok(revs.includes(grev('first')) && revs.includes(grev('second')));

  await db.putItem({ ...moved, title: 'Правка после переноса' });
  await moveWatch(db, userId, op, prepare);
  assert.equal((await film(db, 'second'))?.title, 'Правка после переноса');

  const back: WatchMove = { moveId: 'test-move-2', base: { ...op.watch, title: 'Правка после переноса' }, watch: op.base };
  await moveWatch(db, userId, back, prepare);
  assert.equal(await film(db, 'second'), null);
  assert.equal((await film(db, 'first'))?.title, base.title);
}

// Неверная операция и отсутствие доступа с самого начала.
{
  const db = await setup();
  await fails(moveWatch(db, userId, { ...op, watch: { ...op.watch, id: 'other' } }, prepare), 409);
  await fails(moveWatch(db, userId, { ...op, watch: op.base }, prepare), 409);
  await fails(moveWatch(db, 'stranger', op, prepare), 403);
  assert.ok(await film(db, 'first'));
}

// Доступ отозван во время prepare.
for (const gid of ['first', 'second']) {
  const db = await setup();
  await fails(moveWatch(db, userId, op, async (old, fields) => {
    await members(db, gid, []);
    return prepare(old, fields);
  }), 403);
  assert.ok(await film(db, 'first'));
  assert.equal(await film(db, 'second'), null);
}

// Чужая коллизия.
{
  const db = await setup();
  await db.putItem({ ...original, groupId: 'second', title: 'Чужой фильм' });
  await fails(moveWatch(db, userId, op, prepare), 409);
  assert.equal((await film(db, 'second'))?.title, 'Чужой фильм');
  assert.ok(await film(db, 'first'));
}

// Правка оригинала во время переноса.
{
  const db = await setup();
  await fails(moveWatch(db, userId, op, async (old, fields) => {
    await db.putItem({ ...original, title: 'Правка' });
    return prepare(old, fields);
  }), 409);
  assert.equal((await film(db, 'first'))?.title, 'Правка');
  assert.equal(await film(db, 'second'), null);
}

// Дополнение каталогом допустимо, новая дата просмотра — нет.
{
  const db = await setup();
  await db.putItem({ ...original, year: 2024 });
  await moveWatch(db, userId, { ...op, base: { ...op.base, year: null } } as WatchMove, prepare);
  assert.ok(await film(db, 'second'));

  const edited = await setup();
  await edited.putItem({ ...original, watchedAt: now });
  await fails(moveWatch(edited, userId, op, prepare), 409);
  assert.equal((await film(edited, 'first'))?.watchedAt, now);
}

// Повтор после сбоя, в том числе после правки одной из копий.
{
  const db = await setup();
  await crashBeforeDelete(db);
  await moveWatch(db, userId, op, prepare);
  assert.equal(await film(db, 'first'), null);
  assert.ok(await film(db, 'second'));

  const edited = await setup();
  await crashBeforeDelete(edited);
  await edited.putItem({ ...original, title: 'Поздняя правка' });
  await fails(moveWatch(edited, userId, op, prepare), 409);
  assert.equal((await film(edited, 'first'))?.title, 'Поздняя правка');
  assert.equal(await film(edited, 'second'), null);

  const target = await setup();
  await crashBeforeDelete(target);
  const copy = await film(target, 'second');
  assert.ok(copy);
  await target.putItem({ ...copy, title: 'Правка копии' });
  await fails(moveWatch(target, userId, op, prepare), 409);
  assert.ok(await film(target, 'first'));
  assert.equal((await film(target, 'second'))?.title, 'Правка копии');
}

// Связи: только общие участники; сбои записи и ревизии исправляет повтор.
{
  const db = await setup();
  await members(db, 'first', [userId, 'friend', 'outsider']);
  await members(db, 'second', [userId, 'friend']);
  const link = (ownerId: string): Link => ({
    id: 'link-1', ownerId, createdAt: now,
    a: { type: 'watch', id: base.id, owner: 'first' },
    b: { type: 'note', id: 'note-1', owner: 'first' },
  });
  const owners = [userId, 'friend', 'outsider'];
  for (const owner of owners) await db.putLog('links#' + owner, 'link-1', link(owner), 3600);
  const other: Link = { ...link(userId), id: 'link-2', a: { type: 'note', id: base.id, owner: 'first' } };
  await db.putLog('links#' + userId, other.id, other, 3600);

  const put = db.putLog.bind(db);
  db.putLog = async () => { throw new Error('links'); };
  await assert.rejects(moveWatch(db, userId, op, prepare), /links/);
  db.putLog = put;

  const incr = db.incr.bind(db);
  db.incr = async (key) => {
    if (key === irev(userId)) throw new Error('revision');
    return incr(key);
  };
  await assert.rejects(moveWatch(db, userId, op, prepare), /revision/);
  db.incr = incr;

  const revs = trackRevs(db);
  await moveWatch(db, userId, op, prepare);
  assert.ok(revs.includes(irev(userId)) && revs.includes(irev('friend')));
  assert.ok(!revs.includes(irev('outsider')));
  for (const owner of owners) {
    const links = (await db.listLog<Link>('links#' + owner, '', 1000)).map((x) => x.value);
    const expected = link(owner);
    if (owner !== 'outsider') expected.a.owner = 'second';
    assert.deepEqual(links.find((x) => x.id === 'link-1'), expected);
    if (owner === userId) assert.deepEqual(links.find((x) => x.id === 'link-2'), other);
  }
}

// Зависимые правки и удаления не затрагивают чужую запись после отказа переноса.
{
  const db = await setup();
  const data = new Data(db, { fetch: async () => { throw new Error('unexpected lookup'); } });
  const user = { id: userId, name: 'Test', createdAt: now };
  const afterMove = op.moveId;
  const del = { op: 'item.delete', groupId: watch.groupId, id: watch.id, afterMove } as const;
  const put = { op: 'watch.put', watch: { ...watch, watchedAt: now }, afterMove } as const;
  const rejected = (request: Promise<unknown>) => assert.rejects(request, (e: unknown) => e instanceof HttpError && e.code === 'watch_conflict');
  await rejected(data.apply(user, put));
  await rejected(data.apply(user, del));
  await rejected(data.apply(user, { op: 'watch.move', ...move, afterMove: 'missing' }));
  await data.apply(user, { op: 'watch.move', ...move });
  await data.apply(user, put);
  await data.apply(user, { op: 'watch.move', ...move });
  assert.equal((await film(db, 'second'))?.watchedAt, now);
  await rejected(data.apply(user, { ...del, afterMove: 'another' }));
  await members(db, 'first', [userId, 'another']);
  await members(db, 'second', [userId, 'another']);
  await rejected(data.apply({ ...user, id: 'another' }, { op: 'watch.move', ...move }));
  await data.apply(user, del);
  assert.equal(await film(db, 'second'), null);
}
console.log('watchMove: ok');
