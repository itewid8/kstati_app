/**
 * Личный календарь: видимость дел в группах, режимы, права, перенос дел из раздела группы.
 *   npm test
 */
import assert from 'node:assert/strict';
import { Data } from '../src/api.js';
import { MemoryStore } from '../src/store/memory.js';
import type { Group, Task, User } from '../src/store/types.js';
import { PERSONAL, visibleIn } from '../src/visibility.js';

/* ---------- правило видимости ---------- */
const G = (id: string, memberIds: string[], selectOnly?: string[]) => ({ id, memberIds, selectOnly });
const fam = G('fam', ['s', 'k']);
const fr = G('fr', ['s', 'p'], ['s']);
assert.equal(visibleIn({ createdBy: 's' }, fam), true, 'режим «Все» — видно');
assert.equal(visibleIn({ createdBy: 's' }, fr), false, '«Только выбранные» — не видно без отметки');
assert.equal(visibleIn({ createdBy: 's', share: { fr: true } }, fr), true, 'отмечено для группы');
assert.equal(visibleIn({ createdBy: 's', share: { fam: false } }, fam), false, 'скрыто от группы');
assert.equal(visibleIn({ createdBy: 's', only: true, share: { fam: true } }, fam), false, '«Только я» сильнее отметок');
assert.equal(visibleIn({ createdBy: 'x' }, fam), false, 'владелец не в группе — не видно');

/* ---------- сценарий ---------- */
const store = new MemoryStore();
// Имена встроенных методов не должны выглядеть как записи хранилища.
assert.equal(await store.getKey('toString'), null);
assert.equal(await store.getUser('valueOf'), null);
const data = new Data(store);
const now = new Date().toISOString();
const user = (id: string, name: string): User => ({ id, name, createdAt: now });
const S = user('s', 'Саня');
const K = user('k', 'Карина');
const P = user('p', 'Петя');
for (const u of [S, K, P]) await store.putUser(u);
const group = async (id: string, owner: User, members: User[], adminIds: string[] = []) => {
  const g: Group = { id, name: id, category: 'family', inviteCode: id.toUpperCase(), ownerId: owner.id, adminIds, memberIds: members.map((m) => m.id), createdAt: now };
  await store.putGroup(g);
  for (const m of members) await store.addMembership(m.id, id);
};
await group('fam', S, [S, K]);
await group('fr', P, [S, P]);

// Старое дело Сани в группе «Семья» (до личного календаря) — лежит в разделе группы
await store.putItem({ type: 'task', id: 'old1', groupId: 'fam', title: 'Старое', date: '2026-10-30', time: null, createdBy: 's', doneAt: null, createdAt: now, updatedAt: now });
assert.equal(await store.getItem('fam', 'toString'), null);

const sync = (u: User, groups: Record<string, number> = {}) => data.sync(u, { groups, owners: {}, ideas: {} }) as Promise<any>;
const ids = (r: any) => (r.tasks as Task[]).map((t) => t.id).sort();
const put = (u: User, task: Record<string, unknown>) =>
  data.apply(u, { op: 'task.put', task: { date: '2026-10-31', time: null, doneAt: null, ...task } as any });

// Перенос: старое дело теперь в личном календаре Сани, видно только «Семье» (в «Друзьях» — скрыто, хотя режим «Все»)
let rs = await sync(S);
assert.deepEqual(ids(rs), ['old1']);
assert.deepEqual(rs.tasks[0].in, ['fam'], 'старое дело — только своей группе');
assert.equal(rs.tasks[0].groupId, 'fam', 'где создано');
assert.equal(rs.revs.groups[PERSONAL], 1, 'ревизия личного календаря');
assert.deepEqual(ids(await sync(P)), [], 'Петя (Друзья) старое семейное дело не видит');
assert.deepEqual(ids(await sync(K)), ['old1']);
assert.equal(await store.getItem('fam', 'old1'), null, 'из раздела группы убрано');

// Новое личное дело: режим «Все» в обеих группах — видно обеим
await put(S, { id: 't1', groupId: PERSONAL, title: 'Футбол' });
assert.deepEqual(ids(await sync(P)), ['t1']);
assert.deepEqual(ids(await sync(K)), ['old1', 't1']);
// «Только я»
await put(S, { id: 't2', groupId: PERSONAL, title: 'Психолог', only: true });
assert.deepEqual(ids(await sync(K)), ['old1', 't1'], 'личное дело никому не видно');
rs = await sync(S);
assert.deepEqual(ids(rs), ['old1', 't1', 't2'], 'владелец видит все свои');
assert.equal(rs.tasks.find((t: any) => t.id === 't2').only, true);
// Домой: моё дело в двух группах показывается один раз, личное — только мне и без заголовка в журнале.
const feed = (await data.activity(S, '', true)).events;
assert.equal(feed.filter((e) => e.itemId === 't1' && e.kind === 'task.add').length, 1);
const privateEvent = feed.find((e) => e.itemId === 't2');
assert.equal(privateEvent?.scope, 'self:s');
assert.equal(privateEvent?.title, undefined);
for (const peer of [K, P]) assert.ok(!(await data.activity(peer, '', true)).events.some((e) => e.itemId === 't2'));
// Скрыть от «Семьи»
await put(S, { id: 't3', groupId: PERSONAL, title: 'Подарок Карине', share: { fam: false } });
assert.ok(!ids(await sync(K)).includes('t3'), 'Карина подарок не видит');
assert.ok(ids(await sync(P)).includes('t3'), 'Петя видит');
const kView = (await sync(K)).tasks.find((t: any) => t.id === 't1');
assert.equal(kView.share, undefined, 'чужим отметки видимости не отдаются');
assert.equal(kView.only, undefined);
assert.deepEqual(kView.in, ['fam']);

// Режим «Только выбранные» в «Друзьях»: Петя видит только отмеченное
await data.apply(S, { op: 'group.mode', id: 'fr', selectOnly: true });
assert.deepEqual(ids(await sync(P)), [], 'ничего не отмечено');
await put(S, { id: 't1', groupId: PERSONAL, title: 'Футбол', share: { fr: true } });
assert.deepEqual(ids(await sync(P)), ['t1']);
// Создано в группе — видно ей, даже при «Только выбранные»
await put(S, { id: 't4', groupId: 'fr', title: 'Шашлыки' });
assert.deepEqual(ids(await sync(P)), ['t1', 't4']);
assert.equal((await sync(S)).tasks.find((t: any) => t.id === 't4').share.fr, true);
// Чужую группу в отметках сервер не принимает
await put(S, { id: 't5', groupId: PERSONAL, title: 'Тест', share: { xxx: true } });
assert.equal((await sync(S)).tasks.find((t: any) => t.id === 't5').share, undefined);

// Ревизии: правка дела Сани меняет ревизии его групп — Карина узнаёт без лишних запросов
const before = (await sync(K)).revs.groups;
assert.equal((await sync(K, before)).tasks, undefined, 'ничего не менялось — дел не шлём');
await put(S, { id: 't1', groupId: PERSONAL, title: 'Футбол в 18', share: { fr: true } });
assert.ok((await sync(K, before)).tasks, 'поменялось — шлём');

/* ---------- права ---------- */
// Карина (не админ «Семьи») может только отметить «сделано»
await put(K, { id: 't1', ownerId: 's', groupId: 'fam', title: 'Переименовала', doneAt: now });
let t1 = (await sync(S)).tasks.find((t: any) => t.id === 't1');
assert.equal(t1.title, 'Футбол в 18', 'название не поменялось');
assert.equal(t1.doneAt, now, 'отметка прошла');
await assert.rejects(data.apply(K, { op: 'item.delete', groupId: 'fam', id: 't1', ownerId: 's' }), /Удалить дело могут/);
// Петя — создатель «Друзей», значит админ: может править дело, видное группе
await put(P, { id: 't1', ownerId: 's', groupId: 'fr', title: 'Футбол (Петя)', share: {} , only: true });
t1 = (await sync(S)).tasks.find((t: any) => t.id === 't1');
assert.equal(t1.title, 'Футбол (Петя)');
assert.equal(t1.only, undefined, 'видимость админ не меняет');
assert.equal(t1.share.fr, true);
// Дело, которое группе не видно, админ не тронет
await assert.rejects(put(P, { id: 't2', ownerId: 's', groupId: 'fr', title: 'x' }), /Нет доступа/);
// Создать дело «за другого» нельзя
await assert.rejects(put(K, { id: 'n1', ownerId: 's', groupId: 'fam', title: 'x' }), /Дело не найдено/);
// Админ удаляет
await data.apply(P, { op: 'item.delete', groupId: 'fr', id: 't4', ownerId: 's' });
assert.ok(!ids(await sync(S)).includes('t4'));

/* ---------- выход из группы ---------- */
await data.apply(S, { op: 'group.leave', id: 'fam' });
assert.deepEqual(ids(await sync(K)), [], 'дела ушедшего пропали из группы');
assert.ok(ids(await sync(S)).includes('old1'), 'у владельца остались');

/* ---------- тип дела ---------- */
await put(S, { id: 'bd1', groupId: PERSONAL, title: 'ДР Маши', kind: 'birthday', repeat: { freq: 'year', every: 1 } });
const bd = (await sync(S)).tasks.find((t: Task) => t.id === 'bd1');
assert.equal(bd.kind, 'birthday');
await put(S, { id: 'bd1', groupId: PERSONAL, title: 'ДР Маши (без поля типа)' });
assert.equal((await sync(S)).tasks.find((t: Task) => t.id === 'bd1').kind, 'birthday', 'без поля тип не стирается');
await put(S, { id: 'bd1', groupId: PERSONAL, title: 'ДР Маши', kind: 'task' });
assert.equal((await sync(S)).tasks.find((t: Task) => t.id === 'bd1').kind, undefined, 'обычное дело — поля нет');

/* ---------- именинник ---------- */
const bd2 = async () => (await sync(S)).tasks.find((t: Task) => t.id === 'bd2');
await put(S, { id: 'bd2', groupId: PERSONAL, title: 'ДР Пети', kind: 'birthday', celebrant: { name: 'Петя' } });
assert.deepEqual((await bd2()).celebrant, { name: 'Петя' });
await put(S, { id: 'bd2', groupId: PERSONAL, title: 'ДР Пети' });
assert.deepEqual((await bd2()).celebrant, { name: 'Петя' }, 'без поля именинник не стирается');
await put(S, { id: 'bd2', groupId: PERSONAL, title: 'ДР', kind: 'birthday', celebrant: { id: 'чужой', name: 'Чужой' } });
assert.deepEqual((await bd2()).celebrant, { name: 'Чужой' }, 'id не из круга — только имя');
await put(S, { id: 'bd2', groupId: PERSONAL, title: 'ДР', kind: 'important' });
assert.equal((await bd2()).celebrant, undefined, 'не день рождения — без именинника');

/* ---------- откуда перенесено (календарь телефона) ---------- */
const ex1 = async (who: User) => (await sync(who)).tasks.find((t: Task) => t.id === 'ex1');
const EXT = { cal: '7', id: '1234', h: 'abc' };
await put(S, { id: 'ex1', groupId: PERSONAL, title: 'Стоматолог', ext: EXT });
assert.deepEqual((await ex1(S)).ext, EXT);
await put(S, { id: 'ex1', groupId: PERSONAL, title: 'Стоматолог (без поля «откуда»)' });
assert.deepEqual((await ex1(S)).ext, EXT, 'без поля «откуда» не стирается');
await put(S, { id: 'ex1', groupId: PERSONAL, title: 'Стоматолог', ext: null });
assert.equal((await ex1(S)).ext, undefined, 'null — убрать');

/* ---------- исключение серии ---------- */
{
  const M = user('m', 'Маша');
  await store.putUser(M);
  await group('sx', S, [S, M]);
  const so = async (who: User, id: string) => (await sync(who)).tasks.find((t: Task) => t.id === id);
  const ORIG = { id: 'ser1', date: '2026-11-05' };
  // Серии ещё нет на сервере — ссылка всё равно принимается
  await put(S, { id: 'so1', groupId: 'fr', title: 'Встреча (перенос)', seriesOrigin: ORIG });
  assert.deepEqual((await so(S, 'so1')).seriesOrigin, ORIG, 'владелец получает ссылку');
  assert.equal(await store.getItem('u:s', 'ser1'), null, 'серия не создаётся');
  assert.ok(await so(P, 'so1'), 'Петя видит дело');
  assert.equal((await so(P, 'so1')).seriesOrigin, undefined, 'чужим ссылка не отдаётся');
  const gi = await data.groupItems(P, 'fr');
  assert.ok(gi.some((t) => t.id === 'so1'));
  assert.ok(!gi.some((t) => t.id === 'so1' && 'seriesOrigin' in t), 'и в голосовом контексте');
  // Админ не снимает и не подменяет
  await put(P, { id: 'so1', ownerId: 's', groupId: 'fr', title: 'Админ', seriesOrigin: null });
  assert.deepEqual((await so(S, 'so1')).seriesOrigin, ORIG, 'админ не снимает');
  await put(P, { id: 'so1', ownerId: 's', groupId: 'fr', title: 'Админ', seriesOrigin: { id: 'other', date: '2026-01-01' } });
  assert.deepEqual((await so(S, 'so1')).seriesOrigin, ORIG, 'админ не подменяет');
  // Старый клиент без поля
  await put(S, { id: 'so1', groupId: 'fr', title: 'Без поля' });
  assert.deepEqual((await so(S, 'so1')).seriesOrigin, ORIG, 'без поля не стирается');
  // Участник (не админ)
  await put(S, { id: 'so2', groupId: 'sx', title: 'Йога (перенос)', seriesOrigin: ORIG });
  await put(M, { id: 'so2', ownerId: 's', groupId: 'sx', title: 'x', doneAt: now, seriesOrigin: null });
  assert.deepEqual((await so(S, 'so2')).seriesOrigin, ORIG, 'участник не затирает');
  assert.equal((await so(M, 'so2')).seriesOrigin, undefined, 'участнику не отдаётся');
  // Ссылка на себя
  await put(S, { id: 'so3', groupId: PERSONAL, title: 'Сам', seriesOrigin: { id: 'so3', date: '2026-11-05' } });
  assert.equal((await so(S, 'so3')).seriesOrigin, undefined, 'ссылка на себя не сохраняется');
  // Снятие
  await put(S, { id: 'so1', groupId: 'fr', title: 'Встреча', seriesOrigin: null });
  assert.equal((await so(S, 'so1')).seriesOrigin, undefined, 'null — убрать');
}

/* ---------- только изменённые дела ---------- */
{
  // Все дела «давно» (иначе в запас 10 минут попадёт всё)
  for (const u of [S, K, P]) {
    for (const it of await store.listItems(`u:${u.id}`)) await store.putItem({ ...it, updatedAt: '2026-01-01T00:00:00.000Z' });
  }
  const full = await data.sync(S, { groups: {}, owners: {}, ideas: {} }) as any;
  assert.ok(full.tasks.length > 3 && full.taskIds === undefined, 'без отметки — всё целиком');
  const known = () => ({ groups: { [PERSONAL]: -1 }, owners: {}, ideas: {}, tasksAt: full.tasksAt, tasksSig: full.tasksSig });
  await put(S, { id: 'bd1', groupId: PERSONAL, title: 'ДР Маши изменён' });
  const d = await data.sync(S, known()) as any;
  assert.deepEqual(d.tasks.map((t: Task) => t.id), ['bd1'], 'только изменённое');
  assert.deepEqual([...d.taskIds].sort(), full.tasks.map((t: Task) => t.id).sort(), 'и id всех видимых');
  await data.apply(S, { op: 'item.delete', groupId: PERSONAL, id: 'bd2' });
  const d2 = await data.sync(S, known()) as any;
  assert.ok(!d2.taskIds.includes('bd2'), 'удалённого нет в списке id — телефон уберёт');
  // Поменялся состав групп или режим — видимость старых дел другая: снова всё
  await data.apply(S, { op: 'group.mode', id: 'fr', selectOnly: false });
  const d3 = await data.sync(S, known()) as any;
  assert.equal(d3.taskIds, undefined, 'режим группы поменялся — всё целиком');
  assert.notEqual(d3.tasksSig, full.tasksSig);
}

console.log('✓ личный календарь: видимость, режимы, права, перенос, тип дела, откуда перенесено, исключение серии, только изменённое');

{
  // Два клиента одной встречи. Первый меняет время, второй ещё видит старое.
  await group('team', S, [S, K], [K.id]);
  const initial = { id: 'offline', groupId: 'team', ownerId: S.id, title: 'Встреча', note: '', date: '2026-12-21', time: '15:30', doneAt: null };
  const edit = (u: User, base: typeof initial | null, task: typeof initial) =>
    data.apply(u, { op: 'task.put', base, task });
  const read = async () => (await sync(S)).tasks.find((t: Task) => t.id === initial.id) as Task | undefined;
  const moved = { ...initial, time: '17:30' };
  await edit(S, null, initial);
  await edit(S, null, initial);
  await edit(S, initial, moved);
  const note = { ...initial, note: 'Текст' };
  await edit(K, initial, note);
  await edit(K, initial, note);
  assert.equal((await read())?.time, moved.time);
  assert.equal((await read())?.note, note.note);
  await assert.rejects(edit(K, initial, { ...initial, time: '16:00' }), { code: 'task_conflict' });
  await assert.rejects(data.apply(S, { op: 'item.delete', id: initial.id, groupId: 'team', ownerId: S.id, base: initial }), { code: 'task_conflict' });
  assert.equal((await read())?.time, moved.time);
  const current = { ...note, time: moved.time };
  const simultaneous = await Promise.allSettled([edit(S, current, { ...current, note: 'А' }), edit(K, current, { ...current, note: 'Б' })]);
  assert.equal(simultaneous.filter((r) => r.status === 'fulfilled').length, 1);
  await group('team', S, [S, K]);
  await assert.rejects(edit(K, current, { ...current, title: 'После смены роли' }), { code: 'forbidden' });
  await data.apply(S, { op: 'item.delete', id: initial.id, groupId: 'team', ownerId: S.id });
  await assert.rejects(edit(S, current, note), { code: 'task_missing' });
  assert.equal(await read(), undefined);
  console.log('✓ синхронизация двух клиентов, повторы, конкуренция, смена прав и удаление');
}
