import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memory.js';
import type { Group, Task } from '../src/store/types.js';
import { admit, editAccess, previewAccess } from '../src/groupAccess.js';
import { ownerPart } from '../src/visibility.js';

const A = 'user-a';
const B = 'user-b';
const at = '2026-01-01T00:00:00.000Z';
const conflict = { status: 409, code: 'invite_changed' };

const makeGroup = (p: Partial<Group> = {}): Group => ({
  id: 'g1', name: 'Дом', category: 'other', inviteCode: 'TESTCODE', ownerId: A,
  adminIds: [], memberIds: [A], createdAt: at, ...p,
});
const makeTask = (id: string, p: Partial<Task> = {}, owner = B): Task => ({
  id, type: 'task', groupId: ownerPart(owner), createdBy: owner, title: id,
  date: null, time: null, doneAt: null, createdAt: at, updatedAt: at, ...p,
});

async function setup() {
  const s = new MemoryStore();
  await s.putGroup(makeGroup());
  await s.putItem(makeTask('plain'));
  await s.putItem(makeTask('shared', { share: { g1: true, g2: true } }));
  await s.putItem(makeTask('home', { home: 'g1' }));
  await s.putItem(makeTask('secret', { only: true, share: { g1: true } }));
  await s.putItem(makeTask('done', { doneAt: at }));
  await s.putItem(makeTask('alien', { share: { g1: true } }, A));
  return s;
}
async function tasks(s: MemoryStore, userId = B): Promise<Record<string, Task>> {
  const items = (await s.listItems(ownerPart(userId))) as Task[];
  return structuredClone(Object.fromEntries(items.map((t) => [t.id, t])));
}
const dump = async (s: MemoryStore) => structuredClone({
  group: await s.getGroup('g1'),
  a: await tasks(s, A),
  b: await tasks(s, B),
  index: await s.listMemberships(B),
});

// Просмотр: только нужные поля и никаких записей.
{
  const s = await setup();
  const before = await dump(s);
  assert.deepEqual(await previewAccess(s, makeGroup(), B), {
    id: 'g1', name: 'Дом', category: 'other', count: 1, member: false, selectOnly: true,
    marks: { shared: true, home: true },
  });
  assert.deepEqual(await dump(s), before);
}

// Только выбранные: частичный выбор, выполненные, only, чужие дела и повтор.
{
  const s = await setup();
  const before = await dump(s);
  const snapshot = makeGroup();
  const g = await admit(s, snapshot, B, {
    selectOnly: true, marks: { plain: true, done: true, secret: true, alien: true },
  }, false);
  assert.deepEqual(g.memberIds, [A, B]);
  assert.deepEqual(g.selectOnly, [B]);
  assert.deepEqual(snapshot, makeGroup());
  assert.deepEqual(await s.getGroup('g1'), g);
  assert.ok((await s.listMemberships(B)).includes('g1'));
  const after = await dump(s);
  assert.deepEqual(after.b.plain?.share, { g1: true });
  assert.deepEqual(after.b.done?.share, { g1: true });
  assert.equal(after.b.done?.doneAt, at);
  assert.deepEqual(after.b.shared?.share, { g2: true });
  assert.deepEqual(after.b.home?.share, { g1: false });
  assert.deepEqual(after.b.secret, before.b.secret);
  assert.deepEqual(after.a, before.a);

  assert.deepEqual(await admit(s, snapshot, B, { selectOnly: false, marks: {} }, false), g);
  assert.deepEqual(await dump(s), after);
  const p = await previewAccess(s, g, B);
  assert.equal(p.member, true);
  assert.equal(p.selectOnly, true);
  assert.deepEqual(p.marks, { plain: true, done: true, home: false });
}

// Режим «Все» с явным исключением; настройки других участников сохраняются.
{
  const s = await setup();
  const snapshot = makeGroup({ selectOnly: [A] });
  await s.putGroup(snapshot);
  const before = await tasks(s);
  const g = await admit(s, snapshot, B, { selectOnly: false, marks: { plain: false } }, false);
  assert.deepEqual(g.selectOnly, [A]);
  const after = await tasks(s);
  assert.deepEqual(after.plain?.share, { g1: false });
  assert.deepEqual(after.home, before.home);
  assert.deepEqual(after.done, before.done);
  assert.equal((await previewAccess(s, g, B)).selectOnly, false);
}

// Создание группы.
{
  const s = await setup();
  const fresh = makeGroup({ id: 'new', ownerId: B, memberIds: [B] });
  const g = await admit(s, fresh, B, { selectOnly: true, marks: { plain: true } }, true);
  assert.deepEqual(g.memberIds, [B]);
  assert.deepEqual(g.selectOnly, [B]);
  assert.deepEqual(await s.getGroup('new'), g);
  assert.ok((await s.listMemberships(B)).includes('new'));
  assert.deepEqual((await tasks(s)).plain?.share, { new: true });
}

// Устаревший снимок группы.
{
  const s = await setup();
  await s.putGroup(makeGroup({ name: 'Новое имя' }));
  const before = await dump(s);
  await assert.rejects(admit(s, makeGroup(), B, { selectOnly: true, marks: {} }, false), conflict);
  assert.deepEqual(await dump(s), before);
}

// Конфликт CAS группы: полный откат, блокировка снята, повтор успешен.
{
  const s = await setup();
  const before = await dump(s);
  const put = s.comparePutGroup.bind(s);
  const choice = { selectOnly: true, marks: { plain: true } };
  s.comparePutGroup = async () => false;
  await assert.rejects(admit(s, makeGroup(), B, choice, false), conflict);
  assert.deepEqual(await dump(s), before);
  s.comparePutGroup = put;
  assert.ok((await admit(s, makeGroup(), B, choice, false)).memberIds.includes(B));
}

// Конфликт CAS второго дела: первое дело возвращено, членства нет.
{
  const s = await setup();
  const before = await dump(s);
  const put = s.comparePutItem.bind(s);
  let calls = 0;
  s.comparePutItem = async (next, expected) => (++calls === 2 ? false : put(next, expected));
  await assert.rejects(
    admit(s, makeGroup(), B, { selectOnly: true, marks: { plain: true, done: true } }, false), conflict,
  );
  assert.ok(calls > 2);
  assert.deepEqual(await dump(s), before);
}

// Ответ на успешную запись потерян, блокировка не снялась: результат всё равно успешен.
{
  const s = await setup();
  const put = s.comparePutGroup.bind(s);
  s.comparePutGroup = async (next, expected) => {
    await put(next, expected);
    throw new Error('network');
  };
  s.deleteCounter = async () => { throw new Error('network'); };
  const g = await admit(s, makeGroup(), B, { selectOnly: true, marks: { plain: true } }, false);
  assert.deepEqual(g.memberIds, [A, B]);
  assert.deepEqual((await tasks(s)).plain?.share, { g1: true });
  assert.ok((await s.listMemberships(B)).includes('g1'));
}

const accessConflict = { status: 409, code: 'access_changed' };

async function setupMember(selectOnly: boolean) {
  const s = await setup();
  const group = makeGroup({ memberIds: [A, B], selectOnly: selectOnly ? [A, B] : [A] });
  await s.putGroup(group);
  await s.addMembership(B, 'g1');
  await s.putItem(makeTask('closed', { share: { g1: false, g2: true } }));
  await s.putItem(makeTask('closed2', { share: { g1: false } }));
  const { selectOnly: mode, marks } = await previewAccess(s, group, B);
  return { s, group, previous: { selectOnly: mode, marks } };
}

/** Следит, чтобы закрытые дела не открывались ни после одной записи. */
function watch(s: MemoryStore, hidden: string[]) {
  const log: string[] = [];
  const leaks: string[] = [];
  const check = async () => {
    const g = await s.getGroup('g1');
    const all = await tasks(s);
    for (const id of hidden) {
      const t = all[id];
      const visible = t?.share?.g1 ?? (t?.home === 'g1' || !(g?.selectOnly ?? []).includes(B));
      if (visible) leaks.push(id);
    }
  };
  const putItem = s.comparePutItem.bind(s);
  const putGroup = s.comparePutGroup.bind(s);
  s.comparePutItem = async (next, expected) => {
    const ok = await putItem(next, expected);
    if (ok) { log.push('item'); await check(); }
    return ok;
  };
  s.comparePutGroup = async (next, expected) => {
    const ok = await putGroup(next, expected);
    if (ok) { log.push('group'); await check(); }
    return ok;
  };
  return { log, leaks };
}

// Изменение доступа: не участник.
{
  const s = await setup();
  const before = await dump(s);
  await assert.rejects(
    editAccess(s, makeGroup({ memberIds: [A, B] }), B, { selectOnly: false, marks: {} }, { selectOnly: true, marks: {} }),
    { status: 403 },
  );
  assert.deepEqual(await dump(s), before);
}

// Все → выбранные: сначала режим; повтор успешен, другой выбор по старому снимку — конфликт.
{
  const { s, group, previous } = await setupMember(false);
  const before = await dump(s);
  const seen = watch(s, ['closed', 'closed2']);
  const choice = { selectOnly: true, marks: { plain: true, secret: true, alien: true } };
  const g = await editAccess(s, group, B, previous, choice);
  assert.equal(seen.log[0], 'group');
  assert.deepEqual(seen.leaks, []);
  assert.deepEqual(g, { ...group, selectOnly: [A, B] });
  const after = await dump(s);
  assert.deepEqual(after.group, g);
  assert.deepEqual(after.index, before.index);
  assert.deepEqual(after.a, before.a);
  assert.deepEqual(after.b.secret, before.b.secret);
  assert.deepEqual(after.b.plain?.share, { g1: true });
  assert.deepEqual(after.b.shared?.share, { g2: true });
  assert.deepEqual(after.b.closed?.share, { g2: true });
  assert.deepEqual(after.b.home?.share, { g1: false });

  assert.deepEqual(await editAccess(s, group, B, previous, choice), g);
  assert.deepEqual(await dump(s), after);
  await assert.rejects(editAccess(s, group, B, previous, { selectOnly: true, marks: {} }), accessConflict);
  assert.deepEqual(await dump(s), after);
}

// Выбранные → все: сначала исключения, режим последним.
const openChoice = { selectOnly: false, marks: { plain: false, done: false, closed: false, closed2: false } };
{
  const { s, group, previous } = await setupMember(true);
  const seen = watch(s, ['plain', 'done', 'closed', 'closed2']);
  const g = await editAccess(s, group, B, previous, openChoice);
  assert.equal(seen.log.at(-1), 'group');
  assert.equal(seen.log.filter((x) => x === 'group').length, 1);
  assert.deepEqual(seen.leaks, []);
  assert.deepEqual(g.selectOnly, [A]);
  const after = await tasks(s);
  assert.deepEqual(after.plain?.share, { g1: false });
  assert.deepEqual(after.done?.share, { g1: false });
  assert.deepEqual(after.shared?.share, { g2: true });
}

// Режим прежний: меняется только отметка.
{
  const { s, group, previous } = await setupMember(true);
  const g = await editAccess(s, group, B, previous, {
    selectOnly: true, marks: { ...previous.marks, plain: true },
  });
  assert.deepEqual(g, group);
  assert.deepEqual((await tasks(s)).plain?.share, { g1: true });
}

// Конфликт третьего дела: хотя бы одно исключение уже снято. Проверяем удачный и неудачный откат.
for (const undoFails of [false, true]) {
  const { s, group, previous } = await setupMember(false);
  const before = await dump(s);
  const seen = watch(s, ['closed', 'closed2']);
  const put = s.comparePutItem.bind(s);
  let calls = 0;
  s.comparePutItem = async (next, expected) => {
    calls += 1;
    return calls === 3 || (undoFails && calls > 3) ? false : put(next, expected);
  };
  // Меняются только home, closed и closed2.
  await assert.rejects(
    editAccess(s, group, B, previous, { selectOnly: true, marks: { shared: true, home: true } }), accessConflict,
  );
  assert.ok(calls > 3);
  assert.deepEqual(seen.leaks, []);
  if (undoFails) assert.deepEqual((await s.getGroup('g1'))?.selectOnly, [A, B]);
  else assert.deepEqual(await dump(s), before);
}

// Конфликт группы при открытии: полный откат и успешная новая попытка.
{
  const { s, group, previous } = await setupMember(true);
  const before = await dump(s);
  const put = s.comparePutGroup.bind(s);
  s.comparePutGroup = async () => false;
  await assert.rejects(editAccess(s, group, B, previous, openChoice), accessConflict);
  assert.deepEqual(await dump(s), before);
  s.comparePutGroup = put;
  assert.deepEqual((await editAccess(s, group, B, previous, openChoice)).selectOnly, [A]);
}

// Режим параллельно открыт другим запросом: добавленные запреты остаются.
{
  const { s, group, previous } = await setupMember(true);
  s.comparePutGroup = async () => {
    await s.putGroup({ ...group, selectOnly: [A] });
    return false;
  };
  await assert.rejects(editAccess(s, group, B, previous, openChoice), accessConflict);
  const after = await tasks(s);
  assert.deepEqual(after.plain?.share, { g1: false });
  assert.deepEqual(after.done?.share, { g1: false });
  assert.deepEqual(after.shared?.share, { g1: true, g2: true });
}

// Ответ на успешную запись группы потерян: изменение считается сохранённым.
{
  const { s, group, previous } = await setupMember(true);
  const put = s.comparePutGroup.bind(s);
  s.comparePutGroup = async (next, expected) => {
    await put(next, expected);
    throw new Error('network');
  };
  const g = await editAccess(s, group, B, previous, openChoice);
  assert.deepEqual(g.selectOnly, [A]);
  assert.deepEqual((await tasks(s)).plain?.share, { g1: false });
}

console.log('groupAccess: ok');
