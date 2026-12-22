import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventLines, isFreshEvent, markEventsRead, mergeEventReads, pendingCompletion, undoEventsRead } from './activity';
import { shortDate } from './dates';
import type { Activity, Task, User } from './types';

const at = '2026-12-20T09:00:00.000Z';
const event = (id: string, scope: string, actor = 'other'): Activity => ({
  id, scope, actor, at, kind: 'task.add', groupId: scope, title: 'Проверка', itemId: 't1',
});

const today = '2026-12-31';
const anna = { id: 'other', name: 'Анна', gender: 'f' } as User;
const oleg = { id: 'oleg', name: 'Олег', gender: 'm' } as User;
const lines = (patch: Partial<Activity>, actor: User = anna, mine = false) =>
  eventLines({ ...event('01', 'g1'), ...patch }, actor, [anna, oleg], mine, today);

test('свежее: только чужое, новее границы и не прочитанное', () => {
  assert.equal(isFreshEvent(event('02', 'g1'), 'me', '01'), true);
  assert.equal(isFreshEvent(event('02', 'g1', 'me'), 'me', '01'), false);
  assert.equal(isFreshEvent(event('01', 'g1'), 'me', '01'), false);
  assert.equal(isFreshEvent({ ...event('02', 'g1'), readAt: 5 }, 'me', '01'), false);
});

test('точечное чтение в двух группах', () => {
  const events = [event('01', 'g1'), event('02', 'g1'), event('03', 'g2'), event('04', 'g2', 'me')];
  const next = markEventsRead(events, ['01', '02', '04'], 'me', '01', 10);
  assert.deepEqual(next.map((e) => e.readAt), [undefined, 10, undefined, undefined]);
  assert.equal(next[2], events[2]);
  assert.equal(events[1].readAt, undefined);
  assert.equal(markEventsRead(next, ['02', '04'], 'me', '01', 20), next);
});

test('повторный pull сохраняет локальную отметку и отбрасывает сетевую', () => {
  const current = [{ ...event('01', 'g1'), readAt: 10 }, event('02', 'g2'), event('00', 'g1')];
  const incoming = [{ ...event('01', 'g1'), title: 'Новое имя' }, { ...event('02', 'g2'), readAt: 99 }, event('03', 'g2')];
  const merged = mergeEventReads(current, incoming);
  assert.deepEqual(merged, [{ ...incoming[0], readAt: 10 }, event('02', 'g2'), event('03', 'g2')]);
  assert.equal('readAt' in merged[1], false);
  assert.equal(merged[2], incoming[2]);
  assert.deepEqual(mergeEventReads(merged, incoming), merged);
  const clean = [event('05', 'g1')];
  assert.equal(mergeEventReads(merged, clean), clean);
});

test('частичная отмена не трогает другие правки, отметки и новые события', () => {
  const events = [
    { ...event('01', 'g1'), readAt: 10, title: 'Изменено позже' },
    { ...event('02', 'g1'), readAt: 10 },
    { ...event('03', 'g2'), readAt: 20 },
    event('04', 'g2'),
  ];
  const next = undoEventsRead(events, ['01', '03', '04'], 10);
  assert.deepEqual(next, [{ ...event('01', 'g1'), title: 'Изменено позже' }, ...events.slice(1)]);
  assert.equal('readAt' in next[0], false);
  assert.equal(next[1], events[1]);
  assert.equal(undoEventsRead(next, ['01', '03'], 10), next);
});

test('перенос: прежнее значение показываем, только когда оно известно', () => {
  const move: Partial<Activity> = { kind: 'task.edit', date: today, time: '18:30', fields: ['time'] };
  assert.deepEqual(lines({ ...move, previousTime: '18:00' }), { action: 'перенесла дело', info: '18:00 → 18:30' });
  assert.deepEqual(lines({ ...move, previousTime: null }, oleg), { action: 'перенёс дело', info: 'без времени → 18:30' });
  assert.deepEqual(lines(move, anna, true), { action: 'перенесли дело', info: 'Сегодня в 18:30' });
  assert.deepEqual(
    lines({ ...move, date: '2027-01-01', fields: ['date', 'time'], previousDate: today, previousTime: '18:00' }),
    { action: 'перенесла дело', info: 'Сегодня в 18:00 → Завтра в 18:30' },
  );
  assert.deepEqual(
    lines({ ...move, fields: ['title', 'time'], previousTime: '18:00' }),
    { action: 'изменила дело', info: 'название · 18:00 → 18:30' },
  );
});

test('добавление дела: сегодня, завтра, дата и без даты', () => {
  assert.deepEqual(lines({ date: today, time: '15:30' }), { action: 'добавила дело', info: 'Сегодня в 15:30' });
  assert.equal(lines({ date: '2027-01-01', time: '15:30' }).info, 'Завтра в 15:30');
  assert.equal(lines({ date: '2027-01-05', time: '15:30' }).info, `${shortDate('2027-01-05')} в 15:30`);
  assert.equal(lines({ date: today }).info, 'Сегодня');
  assert.deepEqual(lines({}), { action: 'добавила дело' });
});

test('краткие действия без имени и названия', () => {
  assert.deepEqual(lines({ kind: 'watch.add' }, oleg), { action: 'добавил фильм' });
  assert.deepEqual(lines({ kind: 'idea.edit' }, anna, true), { action: 'изменили заметку' });
  assert.deepEqual(lines({ kind: 'wish.done' }, oleg), { action: 'отметил желание как подаренное' });
  assert.deepEqual(lines({ kind: 'member.leave' }), { action: 'вышла из группы' });
});

const stamp = Date.parse(at);
const task = (patch: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Баня', groupId: '@me', createdBy: 'me', date: today, time: '18:30', doneAt: at, createdAt: at, ...patch,
});

test('ожидающее выполнение: личное дело без названия и не свежее', () => {
  const source = task();
  const before = { ...source };
  const e = pendingCompletion(source, 'me', stamp);
  assert.ok(e);
  assert.deepEqual(e, {
    id: `${at}#local:t1`, at, scope: 'self:me', actor: 'me', kind: 'task.done', itemId: 't1', date: today, time: '18:30',
  });
  assert.equal(isFreshEvent(e, 'me', ''), false);
  assert.deepEqual(source, before);
});

test('ожидающее выполнение: повтор в группе берёт дату повторения', () => {
  const source = task({ createdBy: 'other', doneAt: null, doneDates: ['2027-01-05'] });
  assert.deepEqual(pendingCompletion(source, 'me', stamp, '2027-01-05', 'g1'), {
    id: `${at}#local:t1`, at, scope: 'g1', actor: 'me', kind: 'task.done', itemId: 't1',
    groupId: 'g1', title: 'Баня', date: '2027-01-05', time: '18:30',
  });
  assert.equal(pendingCompletion(source, 'me', stamp, '2027-01-06', 'g1'), undefined);
  assert.equal(pendingCompletion(source, 'me', stamp, undefined, 'g1'), undefined);
});

test('ожидающее выполнение: неподходящие данные не дают события', () => {
  assert.equal(pendingCompletion(undefined, 'me', stamp), undefined);
  assert.equal(pendingCompletion(task({ doneAt: null }), 'me', stamp), undefined);
  assert.equal(pendingCompletion(task(), 'me', stamp, today), undefined);
  assert.equal(pendingCompletion(task({ createdBy: 'other' }), 'me', stamp), undefined);
  assert.equal(pendingCompletion(task({ createdBy: '' }), '', stamp), undefined);
  for (const bad of [NaN, Infinity, 8.64e15 + 1]) assert.equal(pendingCompletion(task(), 'me', bad), undefined);
  const undated = pendingCompletion(task({ date: null, time: null }), 'me', stamp);
  assert.ok(undated);
  assert.equal('date' in undated, false);
  assert.equal('time' in undated, false);
});
