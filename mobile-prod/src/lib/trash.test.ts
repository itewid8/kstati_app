import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { addToTrash, canRestore, daysLeft, removedEntries, restore, trashKey, trashTitle, type TrashEntry, type TrashLists } from './trash';
import type { Idea, Task, Topic, WatchItem, Wish } from './types';

const task = (id: string, parentId: string | null = null): Task => ({ id, groupId: 'g', title: id, date: null, time: null, createdBy: 'me', doneAt: null, createdAt: '2026-10-01', parentId });
const topic = (id: string): Topic => ({ id, ownerId: 'me', title: `Тема ${id}`, groupIds: [], createdAt: '2026-10-01' });
const idea = (id: string, topicId: string | null): Idea => ({ id, ownerId: 'me', topicId, text: `# Заметка ${id}\nтекст`, createdAt: '2026-10-01', updatedAt: '2026-10-01' });
const empty = (): TrashLists => ({ tasks: [], wishes: [], watch: [], topics: [], ideas: [] });
const NOW = '2026-10-31T10:00:00.000Z';

describe('недавно удалённые', () => {
  test('что исчезло — в корзину одной пачкой', () => {
    const before = { tasks: [task('a'), task('b')], ideas: [idea('i', null)] };
    const after = { ...empty(), tasks: [task('b')] };
    const got = removedEntries(before, after, NOW, 'p1');
    assert.deepEqual(got.map(trashKey), ['task:a', 'idea:i']);
    assert.ok(got.every((e) => e.batch === 'p1'));
  });

  test('тема возвращается с заметками, план — с подзадачами; потерянный план — без него', () => {
    const before = { topics: [topic('t')], ideas: [idea('i1', 't'), idea('i2', 't')], tasks: [task('p'), task('s', 'p')] };
    const trash = removedEntries(before, empty(), NOW, 'p1');
    const r = restore(empty(), trash, new Set(['topic:t', 'task:p']));
    assert.equal(r.count, 5);
    assert.equal(r.trash.length, 0);
    assert.deepEqual(r.lists.ideas.map((i) => i.topicId), ['t', 't']);
    const only = restore(empty(), trash, new Set(['task:s']));
    assert.equal(only.lists.tasks[0]!.parentId, null);
    const lone = restore(empty(), trash, new Set(['idea:i1']));
    assert.equal(lone.lists.ideas[0]!.topicId, null);
  });

  test('30 дней и без повторов', () => {
    const old = removedEntries({ tasks: [task('x')] }, empty(), '2026-09-01T00:00:00.000Z', 'p0');
    const fresh = removedEntries({ tasks: [task('x'), task('y')] }, empty(), NOW, 'p1');
    const t = addToTrash(old, fresh, Date.parse(NOW));
    assert.deepEqual(t.map(trashKey), ['task:x', 'task:y']);
    assert.equal(addToTrash(old, [], Date.parse(NOW)).length, 0, 'старше 30 дней — ушло');
    assert.equal(daysLeft({ deletedAt: NOW }, Date.parse(NOW) + 86_400_000 * 2.5), 28);
  });

  test('название заметки — из заголовка', () => {
    const [e] = removedEntries({ ideas: [idea('i', null)] }, empty(), NOW, 'p');
    assert.equal(trashTitle(e!), 'Заметка i');
  });

  const film = (id: string, groupId: string) => ({ id, groupId, title: id }) as unknown as WatchItem;
  const wish = (id: string, ownerId = 'me') => ({ id, ownerId, title: id }) as unknown as Wish;

  test('вернуть нельзя: просрочено, без входа, фильм без группы, чужое, дело недоступной группы', () => {
    const now = Date.parse(NOW);
    const groups = [{ id: 'g', memberIds: ['me'] }];
    const [f] = removedEntries({ watch: [film('film', 'g')] }, empty(), NOW, 'p');
    assert.equal(canRestore(f!, 'me', groups, now), true);
    assert.equal(canRestore(f!, 'me', [], now), false, 'группы больше нет');
    assert.equal(canRestore(f!, 'me', [{ id: 'g', memberIds: ['u2'] }], now), false, 'уже не участник');
    assert.equal(canRestore(f!, undefined, groups, now), false, 'без входа');
    assert.equal(canRestore(f!, 'me', groups, now + 30 * 86_400_000), false, '30 суток прошло');
    const [their] = removedEntries({ topics: [{ ...topic('x'), ownerId: 'u2' }] }, empty(), NOW, 'p');
    assert.equal(canRestore(their!, 'me', groups, now), false);
    const [theirWish] = removedEntries({ wishes: [wish('w', 'u2')] }, empty(), NOW, 'p');
    assert.equal(canRestore(theirWish!, 'me', groups, now), false);
    const [personal] = removedEntries({ tasks: [{ ...task('p'), groupId: '@me' }] }, empty(), NOW, 'p');
    assert.equal(canRestore(personal!, 'me', [], now), true);
    const [grp] = removedEntries({ tasks: [task('q')] }, empty(), NOW, 'p');
    assert.equal(canRestore(grp!, 'me', [], now), false);
    assert.equal(canRestore(grp!, 'me', groups, now), true);
  });

  test('фильмы с одинаковым id в разных группах — разные записи', () => {
    const after = { ...empty(), watch: [film('film', 'g2')] };
    const one = removedEntries({ watch: [film('film', 'g'), film('film', 'g2')] }, after, NOW, 'p1');
    assert.deepEqual(one.map(trashKey), ['watch:g:film'], 'удалён только фильм группы g');
    const back = restore(after, one, new Set(['watch:g:film']));
    assert.equal(back.count, 1);
    assert.deepEqual(back.lists.watch.map((w) => w.groupId), ['g2', 'g'], 'в другой группе сохранился');
    assert.equal(back.trash.length, 0);

    const other = removedEntries(after, empty(), NOW, 'p2');
    const both = addToTrash(one, other, Date.parse(NOW));
    assert.deepEqual(both.map(trashKey), ['watch:g2:film', 'watch:g:film'], 'в корзине не вытесняют друг друга');
    const single = restore(empty(), both, new Set(['watch:g:film']));
    assert.equal(single.count, 1);
    assert.deepEqual(single.lists.watch.map((w) => w.groupId), ['g']);
    assert.deepEqual(single.trash.map(trashKey), ['watch:g2:film']);
  });

  test('недоступное остаётся в корзине, остальное возвращается отдельно, без дублей', () => {
    const now = Date.parse(NOW);
    const ok = (e: TrashEntry) => canRestore(e, 'me', [], now);
    const trash = removedEntries(
      { watch: [film('film', 'g')], wishes: [wish('w')], topics: [{ ...topic('t'), ownerId: 'u2' }], ideas: [idea('i', 't')] },
      empty(),
      NOW,
      'p',
    );
    const lost = restore(empty(), trash, new Set(['watch:g:film']), ok);
    assert.equal(lost.count, 0);
    assert.equal(lost.lists.watch.length, 0);
    assert.equal(lost.trash.length, trash.length);
    const r = restore(empty(), trash, new Set(['watch:g:film', 'wish:w', 'topic:t']), ok);
    assert.equal(r.count, 1);
    assert.deepEqual(r.lists.wishes.map((w) => w.id), ['w']);
    assert.deepEqual(r.trash.map(trashKey), ['watch:g:film', 'topic:t', 'idea:i'], 'заметка чужой темы через тему не вернулась');
    const again = restore({ ...empty(), wishes: [wish('w')] }, trash, new Set(['wish:w']), ok);
    assert.equal(again.count, 0);
    assert.equal(again.lists.wishes.length, 1);
    assert.ok(!again.trash.some((e) => trashKey(e) === 'wish:w'));
  });
});
