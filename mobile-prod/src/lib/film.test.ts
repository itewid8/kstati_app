import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeWatchMove, moveFilmLinks, pendingMove, undoFilmLinks, watchFields } from './film';
import { opKey, type Op } from './ops';
import { enqueue } from './outbox';
import type { Group, Link, WatchItem } from './types';

const old: WatchItem = {
  id: 'film', groupId: 'one', title: 'Фильм', kind: 'movie', genres: [], year: null, origin: null,
  watchedAt: null, addedBy: 'test', createdAt: '2026-12-01', kpId: 123, description: 'Из каталога', poster: 'cover',
};
const next = { ...old, groupId: 'two' };
const group = (id: string, memberIds: string[]): Group => ({
  id, name: id, category: 'friends', inviteCode: '', ownerId: 'test', adminIds: [], memberIds,
});

test('создание, перенос и правка одного фильма сохраняют порядок в очереди', () => {
  let queue: Op[] = [];
  const push = (op: Op) => enqueue([op], {
    read: () => queue, write: (ops) => { queue = ops; }, keyOf: opKey, persistNow() {}, kick() {},
  });
  push({ op: 'watch.put', watch: watchFields(old) });
  const move = makeWatchMove(old, next, 'first', queue);
  assert.equal(move.afterMove, undefined);
  assert.deepEqual(Object.keys(move.watch).sort(), ['genres', 'groupId', 'id', 'kind', 'origin', 'title', 'watchedAt', 'year']);
  push(move);
  const afterMove = pendingMove(queue, next.id);
  assert.equal(afterMove, 'first');
  assert.equal(pendingMove(queue, 'another'), undefined);
  push({ op: 'watch.put', watch: watchFields(next), afterMove });
  push({ op: 'item.delete', id: next.id, groupId: next.groupId, afterMove });
  assert.deepEqual(queue.map((o) => o.op), ['watch.put', 'watch.move', 'item.delete']);
  const back = makeWatchMove(next, old, 'second', queue);
  assert.equal(back.afterMove, 'first');
  assert.equal(pendingMove([...queue, back], old.id), 'second');
  assert.throws(() => makeWatchMove(old, old, 'bad', []));
  assert.throws(() => makeWatchMove(old, { ...next, id: 'another' }, 'bad', []));
});

test('перенос и отмена сохраняют приватность и не воскрешают удалённые связи', () => {
  const groups = [group('one', ['test', 'other']), group('two', ['test'])];
  const link: Link = { id: 'link', ownerId: 'test', createdAt: old.createdAt,
    a: { type: 'note', id: old.id, owner: 'one' }, b: { type: 'watch', id: old.id, owner: 'one' } };
  const before = [link, { ...link, id: 'outside', ownerId: 'other' }, { ...link, id: 'deleted' }];
  const after = moveFilmLinks(before, old, next, groups);
  assert.equal(after[0]?.a, link.a);
  assert.equal(after[0]?.b.owner, 'two');
  assert.equal(after[1], before[1]);
  const changed = { ...after[0]!, createdAt: '2026-12-02' };
  assert.deepEqual(undoFilmLinks([changed], before, after), [changed]);
  assert.deepEqual(undoFilmLinks(after.slice(0, 2), before, after), before.slice(0, 2));
});
