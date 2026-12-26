import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Task } from './types';
import { transferOptions, transferTask } from './planTransfer';

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, groupId: 'g', createdBy: 'me', title: id, date: null, time: null, doneAt: null, createdAt: '', ...extra,
});

const data = (tasks: Task[], meId = 'me') => ({ tasks, groups: [], meId });
const ids = (tasks: readonly Task[]) => tasks.map((t) => t.id);
const byId = (tasks: readonly Task[] | null, id: string): Task => {
  const found = tasks?.find((t) => t.id === id);
  assert.ok(found, `нет дела ${id}`);
  return found;
};

// Дела, которые нельзя ни переносить, ни брать как план.
const unsuitable = (): Task[] => [
  task('repeating', { repeat: { freq: 'day', every: 1 } }),
  task('occurrence', { occ: '2026-01-01' }),
  task('foreign', { createdBy: 'other' }),
  task('ownerless', { createdBy: '' }),
];

describe('transferOptions', () => {
  test('pickPlan: сначала планы, затем обычные дела', () => {
    const tasks = [
      task('single'),
      task('source'),
      task('plan'),
      task('step', { parentId: 'plan' }),
      ...unsuitable(),
    ];
    assert.deepEqual(ids(transferOptions(data(tasks), { mode: 'pickPlan', id: 'source' })), ['plan', 'single']);
  });

  test('pickPlan: план, шаг и повтор переносить нельзя', () => {
    const tasks = [task('single'), task('plan'), task('step', { parentId: 'plan' }), ...unsuitable()];
    for (const id of ['plan', 'step', 'repeating', 'occurrence', 'ownerless', 'missing']) {
      assert.deepEqual(transferOptions(data(tasks), { mode: 'pickPlan', id }), [], id);
    }
  });

  test('pickTask: только самостоятельные дела без шагов', () => {
    const tasks = [
      task('plan'),
      task('step', { parentId: 'plan' }),
      task('otherPlan'),
      task('otherStep', { parentId: 'otherPlan' }),
      task('single'),
      ...unsuitable(),
    ];
    assert.deepEqual(ids(transferOptions(data(tasks), { mode: 'pickTask', id: 'plan' })), ['single']);
  });

  test('pickTask: назначением может быть дело без шагов', () => {
    const tasks = [task('target'), task('single')];
    assert.deepEqual(ids(transferOptions(data(tasks), { mode: 'pickTask', id: 'target' })), ['single']);
  });

  test('без прав на правку вариантов нет', () => {
    const stranger = data([task('a'), task('b')], 'stranger');
    assert.deepEqual(transferOptions(stranger, { mode: 'pickPlan', id: 'a' }), []);
    assert.deepEqual(transferOptions(stranger, { mode: 'pickTask', id: 'a' }), []);
  });
});

describe('transferTask', () => {
  test('переносит существующее дело без копии и сохраняет данные', () => {
    const source = task('source', {
      groupId: 'g2',
      date: '2026-01-02',
      time: '10:00',
      endDate: '2026-01-03',
      endTime: '11:00',
      doneAt: '2026-01-02T12:00:00.000Z',
      only: true,
      share: { friend: true },
      people: ['friend'],
      reminders: ['2026-01-02T09:00:00.000Z'],
      note: 'https://example.com',
    });
    const before = { ...source };
    const tasks = [task('plan'), task('step', { parentId: 'plan' }), source];
    const result = transferTask(data(tasks), 'source', 'plan');

    assert.ok(result);
    assert.deepEqual(ids(result), ['plan', 'step', 'source']);
    assert.deepEqual(byId(result, 'source'), { ...before, parentId: 'plan' });
    assert.equal(byId(result, 'plan').groupId, 'g');
    assert.deepEqual(source, before);
  });

  test('первый шаг превращает обычное дело в план', () => {
    const result = transferTask(data([task('source'), task('target')]), 'source', 'target');
    assert.equal(byId(result, 'source').parentId, 'target');
  });

  test('открытый шаг открывает завершённый план', () => {
    const tasks = [
      task('plan', { doneAt: '2026-01-01T00:00:00.000Z' }),
      task('step', { parentId: 'plan', doneAt: '2026-01-01T00:00:00.000Z' }),
      task('source'),
    ];
    const result = transferTask(data(tasks), 'source', 'plan');
    assert.equal(byId(result, 'plan').doneAt, null);
    assert.equal(byId(result, 'source').doneAt, null);
  });

  test('берёт обновившуюся запись, а не ту, что была при выборе', () => {
    const old = [task('source'), task('plan')];
    assert.deepEqual(ids(transferOptions(data(old), { mode: 'pickPlan', id: 'source' })), ['plan']);

    const fresh = [task('source', { title: 'Новое имя', note: 'новое' }), task('plan', { title: 'Новый план' })];
    const result = transferTask(data(fresh), 'source', 'plan');
    assert.equal(byId(result, 'source').title, 'Новое имя');
    assert.equal(byId(result, 'source').note, 'новое');
    assert.equal(byId(result, 'plan').title, 'Новый план');
  });

  test('отказывает, если пара перестала подходить', () => {
    const cases: Record<string, Task[]> = {
      'дело удалено': [task('plan')],
      'план удалён': [task('source')],
      'у дела появились шаги': [task('source'), task('plan'), task('child', { parentId: 'source' })],
      'дело уже в другом плане': [task('source', { parentId: 'x' }), task('plan'), task('x')],
      'план стал шагом': [task('source'), task('plan', { parentId: 'x' }), task('x')],
      'дело повторяется': [task('source', { repeat: { freq: 'day', every: 1 } }), task('plan')],
      'план повторяется': [task('source'), task('plan', { repeat: { freq: 'day', every: 1 } })],
      'дело стало экземпляром': [task('source', { occ: '2026-01-01' }), task('plan')],
      'авторы разные': [task('source'), task('plan', { createdBy: 'other' })],
      'автор пуст': [task('source', { createdBy: '' }), task('plan', { createdBy: '' })],
    };
    for (const [name, tasks] of Object.entries(cases)) {
      assert.equal(transferTask(data(tasks), 'source', 'plan'), null, name);
    }
  });

  test('отказывает при переносе в себя и без прав', () => {
    const tasks = [task('source'), task('plan')];
    assert.equal(transferTask(data(tasks), 'source', 'source'), null);
    assert.equal(transferTask(data(tasks, 'stranger'), 'source', 'plan'), null);
  });
});
