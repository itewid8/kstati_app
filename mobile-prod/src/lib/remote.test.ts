/** Ответ /sync: разбор без слепых приведений и слияние без лишних новых ссылок */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FRIENDS, KARINA, SANYA, TASKS, US } from '@/adapters/common/fixture';
import { checkedSync, isEmptyPatch, mergePull, parseSync, toIdea, toTask, toTopic, toWatch, type LocalData } from './remote';
import type { Group, Task } from './types';

test('заметка принимает вложение, фильм принимает ссылку на постер только из каталога', () => {
  const photos = ['/9j/AAAA'];
  assert.deepEqual(toIdea({ id: 'i', photos: [...photos, 'https://example.org/file', '/9j/' + 'a'.repeat(60000)] }, 's')?.photos, photos);
  const film = { id: 'f', title: 'Фильм', kpId: 123, poster: 'https://image.openmoviedb.com/poster.jpg' };
  assert.equal(toWatch(film, 'g')?.poster, film.poster);
  assert.equal(toWatch(film, 'g')?.kpId, 123);
  assert.equal(toWatch({ ...film, kpIsSeries: false }, 'g')?.kpIsSeries, false);
  assert.equal(toWatch({ ...film, kpIsSeries: 'false' }, 'g')?.kpIsSeries, undefined);
  const cdn = 'https://cdnrrviubnyuntopbez5.svc.cdn.yandex.net/get-kinopoisk-image/42/test/300x450';
  assert.equal(toWatch({ ...film, poster: cdn }, 'g')?.poster, cdn);
  assert.equal(toWatch({ ...film, poster: 'https://image.openmoviedb.com.example.org/img' }, 'g')?.poster, undefined);
});

const local = (patch: Partial<LocalData> = {}): LocalData => ({
  me: SANYA,
  users: [SANYA, KARINA],
  groups: [US, FRIENDS],
  currentGroupId: 'g1',
  tasks: TASKS,
  watch: [],
  wishes: [],
  topics: [],
  ideas: [],
  links: [],
  revs: { groups: { g1: 5, g2: 2 }, owners: { s: 1, k: 1 } },
  ideaRevs: { s: '1', k: '0|g1' },
  reminders: { enabled: true, timed: ['m60'], allDay: ['d1@20:00'] },
  overrides: {},
  wishPersonId: null,
  outbox: [],
  ...patch,
});

/** Ответ сервера, когда ничего не поменялось: те же группы, люди и ревизии, записей нет */
const quiet = (s: LocalData): unknown =>
  JSON.parse(
    JSON.stringify({
      me: s.me,
      groups: s.groups,
      users: s.users,
      revs: s.revs,
      items: {},
      wishes: {},
      prefs: { reminders: s.reminders, overrides: s.overrides },
      ideaRevs: s.ideaRevs,
      notes: {},
    }),
  );

describe('проверка ответа до изменения локальных данных', () => {
  const s = local();
  const data = quiet(s) as Record<string, unknown>;
  test('ответ без изменений проходит, неточные и чужие ответы остаются за пределами store', () => {
    assert.ok(isEmptyPatch(mergePull(s, checkedSync(data, SANYA.id)).patch));
    assert.throws(() => checkedSync(data, KARINA.id));
    for (const invalid of [{}, null, { ...data, tasks: [{}] }, { ...data, taskIds: ['a'] },
      { ...data, users: [SANYA, SANYA] }, { ...data, wishes: { u: null } }, { ...data, notes: { u: {} } }]) {
      assert.throws(() => checkedSync(invalid, SANYA.id));
    }
  });

  test('при исчезновении группы локальная копия чужого дела убирается даже без дельты', () => {
    const t: Task = { ...TASKS[0]!, id: 'gone', createdBy: KARINA.id, groupId: US.id, people: undefined, in: [US.id] };
    const current = local({ tasks: [t] });
    const res = checkedSync({ ...data, groups: [FRIENDS] }, SANYA.id);
    const { patch } = mergePull(current, res);
    assert.deepEqual(patch.tasks, []);
    assert.equal(patch.revs?.groups['@me'], -1);
  });
});

describe('mergePull', () => {
  test('ничего не поменялось — пустой патч (нет setState и перерисовок)', () => {
    const s = local();
    const { patch, uploadPrefs } = mergePull(s, parseSync(quiet(s)));
    assert.deepEqual(Object.keys(patch), []);
    assert.ok(isEmptyPatch(patch));
    assert.equal(uploadPrefs, false);
  });

  test('дела группы, созданной на телефоне во время запроса, не пропадают', () => {
    const fresh: Group = { id: 'gNew', name: 'Новая', category: 'other', inviteCode: '', memberIds: ['s'], ownerId: 's', adminIds: [] };
    const mine: Task = { ...TASKS[0]!, id: 'newTask', groupId: 'gNew' };
    const s = local({
      groups: [US, FRIENDS, fresh],
      tasks: [...TASKS, mine],
      outbox: [
        { op: 'group.create', group: { id: 'gNew', name: 'Новая', category: 'other' } },
        { op: 'task.put', task: { id: 'newTask', groupId: 'gNew', title: '', date: null, time: null, doneAt: null, repeat: null, doneDates: [], skipDates: [], reminders: null, endDate: null, endTime: null, people: [], parentId: null } },
      ],
    });
    const raw = quiet(local()); // сервер группу ещё не знает
    const { patch } = mergePull(s, parseSync(raw));
    const tasks = patch.tasks ?? s.tasks;
    assert.ok(tasks.some((t) => t.id === 'newTask'));
    assert.ok((patch.groups ?? s.groups).some((g) => g.id === 'gNew'));
  });

  test('неотправленная правка группы: её записи с сервера не берём', () => {
    const s = local({ outbox: [{ op: 'item.delete', groupId: 'g1', id: 'gift' }], tasks: TASKS.filter((t) => t.id !== 'gift') });
    const raw = quiet(s) as { items: Record<string, unknown[]>; revs: { groups: Record<string, number> } };
    raw.revs.groups.g1 = 9;
    raw.items.g1 = TASKS.map((t) => ({ ...t, type: 'task' }));
    const { patch } = mergePull(s, parseSync(raw));
    assert.equal(patch.tasks, undefined);
    assert.equal(patch.revs, undefined);
  });
});

describe('связи', () => {
  const link = { id: 'l1', ownerId: 'k', a: { type: 'task', id: 't1', owner: 'k' }, b: { type: 'note', id: 'n1', owner: 'k' }, createdAt: '' };
  test('приходят с заметками того, кто связал; одинаковые типы отбрасываются', () => {
    const s = local();
    const raw = quiet(s) as { ideaRevs: Record<string, string>; notes: Record<string, unknown> };
    raw.ideaRevs.k = '1|g1';
    raw.notes.k = { topics: [], ideas: [], links: [link, { ...link, id: 'l2', b: { type: 'task', id: 't2', owner: 'k' } }] };
    const { patch } = mergePull(s, parseSync(raw));
    assert.deepEqual(patch.links?.map((l) => l.id), ['l1']);
  });
  test('неотправленное удаление чужой связи: связи этого человека с сервера не берём', () => {
    const s = local({ outbox: [{ op: 'link.delete', id: 'l1', ownerId: 'k' }] });
    const raw = quiet(s) as { ideaRevs: Record<string, string>; notes: Record<string, unknown> };
    raw.ideaRevs.k = '1|g1';
    raw.notes.k = { topics: [], ideas: [], links: [link] };
    assert.equal(mergePull(s, parseSync(raw)).patch.links, undefined);
  });
});

describe('мапперы', () => {
  test('дело: значения по умолчанию, чужие поля отбрасываются, без id — пропуск', () => {
    const t = toTask({ id: 'x', title: 'Дело', type: 'task', updatedAt: 'z', repeat: { freq: 'week', weekdays: [1, 'x'] }, junk: 1 }, 'g1');
    assert.deepEqual(t, {
      id: 'x',
      groupId: 'g1',
      title: 'Дело',
      date: null,
      time: null,
      note: '',
      createdBy: '',
      doneAt: null,
      createdAt: '',
      repeat: { freq: 'week', every: 1, weekdays: [1] },
      doneDates: [],
      skipDates: [],
      reminders: null,
      endDate: null,
      endTime: null,
      people: [],
      parentId: null,
    });
    assert.equal(toTask({ title: 'без id' }, 'g1'), null);
    assert.equal(toTask(null, 'g1'), null);
  });

  test('«Смотреть»: неизвестный жанр и вид отбрасываются', () => {
    const w = toWatch({ id: 'w', title: 'Фильм', kind: 'opera', genres: ['drama', 'opera'], origin: 'ru', year: '2020' }, 'g2');
    assert.equal(w?.groupId, 'g2');
    assert.equal(w?.kind, null);
    assert.deepEqual(w?.genres, ['drama']);
    assert.equal(w?.year, null);
  });

  test('тема: archivedAt только если сервер его прислал', () => {
    assert.equal('archivedAt' in toTopic({ id: 't', title: 'Т' }, 's')!, false);
    assert.equal(toTopic({ id: 't', title: 'Т', archivedAt: null }, 's')?.archivedAt, null);
  });

  test('ответ без полей не падает', () => {
    const r = parseSync({});
    assert.deepEqual(r.groups, []);
    assert.equal(r.prefs, null);
    assert.equal(r.ideaRevs, undefined);
  });
});

describe('mergePull — личный календарь', () => {
  const v3 = (s: LocalData, extra: Record<string, unknown> = {}) => {
    const q = quiet(s) as Record<string, any>;
    return { ...q, revs: { ...q.revs, groups: { ...q.revs.groups, '@me': 7 } }, ...extra };
  };
  test('все дела приходят одним списком и заменяют свои; видимость и in разбираются', () => {
    const s = local({ revs: { groups: { g1: 5, g2: 2, '@me': 6 }, owners: { s: 1, k: 1 } } });
    const mine = { type: 'task', id: 'p1', groupId: '@me', title: 'Психолог', date: null, time: null, createdBy: 's', doneAt: null, createdAt: 'x', only: true, in: [] };
    const theirs = { type: 'task', id: 'k1', groupId: 'g1', title: 'Йога', date: null, time: null, createdBy: 'k', doneAt: null, createdAt: 'x', in: ['g1'] };
    const { patch } = mergePull(s, parseSync(v3(s, { tasks: [mine, theirs] })));
    assert.deepEqual(patch.tasks?.map((t) => t.id), ['p1', 'k1']);
    assert.equal(patch.tasks?.[0]?.only, true);
    assert.deepEqual(patch.tasks?.[1]?.in, ['g1']);
    assert.equal(patch.revs?.groups['@me'], 7);
  });
  test('дела не прислали — свои остаются (и личные тоже)', () => {
    const personal: Task = { ...TASKS[0]!, id: 'p1', groupId: '@me' };
    const s = local({ tasks: [...TASKS, personal], revs: { groups: { g1: 5, g2: 2, '@me': 7 }, owners: { s: 1, k: 1 } } });
    const { patch } = mergePull(s, parseSync(v3(s)));
    assert.equal(patch.tasks, undefined);
  });
  test('есть неотправленные правки дел — список с сервера не берём, «@me» сбрасываем', () => {
    const s = local({ outbox: [{ op: 'task.put', task: { id: 't1', groupId: 'g1', title: 'x', date: null, time: null, doneAt: null, repeat: null, doneDates: [], skipDates: [], reminders: null, endDate: null, endTime: null, people: [], parentId: null } }] });
    const { patch } = mergePull(s, parseSync(v3(s, { tasks: [] })));
    assert.equal(patch.tasks, undefined);
    assert.equal(patch.revs?.groups['@me'], -1);
  });
  test('только изменённые дела: остальные — прежние объекты, пропавшие убираются, отметка запоминается', () => {
    const s = local({ revs: { groups: { g1: 5, g2: 2, '@me': 6 }, owners: { s: 1, k: 1 }, tasksAt: '2026-11-01T00:00:00.000Z', tasksSig: 'sig1' } });
    const keepIds = TASKS.slice(1).map((t) => t.id);
    const changed = { ...JSON.parse(JSON.stringify(TASKS[1])), type: 'task', title: 'Изменено' };
    const { patch } = mergePull(s, parseSync(v3(s, { tasks: [changed], taskIds: keepIds, tasksAt: '2026-11-07T10:00:00.000Z', tasksSig: 'sig1' })));
    assert.deepEqual(patch.tasks?.map((t) => t.id), keepIds, 'первого дела нет в списке — убрано');
    assert.equal(patch.tasks?.[0]?.title, 'Изменено');
    for (const t of patch.tasks!.slice(1)) assert.equal(t, s.tasks.find((x) => x.id === t.id), 'неизменённые — те же объекты');
    assert.equal(patch.revs?.tasksAt, '2026-11-07T10:00:00.000Z');
    assert.equal(patch.revs?.groups['@me'], 7);
  });
  test('сервер видит дело, которого у нас нет, — отметка сбрасывается: в следующий раз всё целиком', () => {
    const s = local({ revs: { groups: { g1: 5, g2: 2, '@me': 6 }, owners: { s: 1, k: 1 }, tasksAt: '2026-11-01T00:00:00.000Z', tasksSig: 'sig1' } });
    const { patch } = mergePull(s, parseSync(v3(s, { tasks: [], taskIds: [...TASKS.map((t) => t.id), 'новое'], tasksAt: '2026-11-07T10:00:00.000Z', tasksSig: 'sig1' })));
    assert.equal(patch.revs?.tasksAt, undefined);
    assert.equal(patch.revs?.groups['@me'], -1);
    assert.deepEqual(patch.tasks?.map((t) => t.id) ?? s.tasks.map((t) => t.id), TASKS.map((t) => t.id), 'свои дела на месте');
  });
  test('личный календарь как текущий вид сохраняется', () => {
    const s = local({ currentGroupId: '@me' });
    const { patch } = mergePull(s, parseSync(v3(s)));
    assert.equal(patch.currentGroupId, undefined);
  });
});

describe('seriesOrigin', () => {
  const base = { id: 'x1', title: 'Йога' };
  test('корректный объект принимается, лишние свойства отбрасываются', () => {
    const t = toTask({ ...base, seriesOrigin: { id: 'ser1', date: '2026-03-04', junk: 1 } }, 'g1');
    assert.deepEqual(t?.seriesOrigin, { id: 'ser1', date: '2026-03-04' });
    assert.deepEqual(Object.keys(t!.seriesOrigin!).sort(), ['date', 'id']);
    assert.deepEqual(toTask({ ...base, seriesOrigin: { id: 'a'.repeat(64), date: '2024-02-29' } }, 'g1')?.seriesOrigin, {
      id: 'a'.repeat(64),
      date: '2024-02-29',
    });
  });
  test('отсутствие, null и некорректные данные игнорируются', () => {
    assert.equal('seriesOrigin' in toTask(base, 'g1')!, false);
    const bad: unknown[] = [
      undefined,
      null,
      'ser1',
      42,
      true,
      [],
      ['ser1', '2026-01-01'],
      {},
      { id: 'ser1' },
      { date: '2026-01-01' },
      { id: '', date: '2026-01-01' },
      { id: 'a'.repeat(65), date: '2026-01-01' },
      { id: 5, date: '2026-01-01' },
      { id: null, date: '2026-01-01' },
      { id: 'x1', date: '2026-01-01' },
      { id: 'ser1', date: '2026-02-30' },
      { id: 'ser1', date: '2025-02-29' },
      { id: 'ser1', date: '2026-13-01' },
      { id: 'ser1', date: '2026-00-10' },
      { id: 'ser1', date: '2026-1-01' },
      { id: 'ser1', date: '2026-01-01T00:00:00Z' },
      { id: 'ser1', date: ' 2026-01-01' },
      { id: 'ser1', date: 20260101 },
      { id: 'ser1', date: null },
    ];
    for (const v of bad) {
      const t = toTask({ ...base, seriesOrigin: v }, 'g1');
      assert.ok(t, JSON.stringify(v));
      assert.equal('seriesOrigin' in t, false, `seriesOrigin: ${JSON.stringify(v)}`);
    }
  });

  const raw = (id: string, seriesOrigin: unknown) => ({
    type: 'task',
    id,
    groupId: '@me',
    title: 'Йога',
    date: '2026-03-05',
    time: null,
    createdBy: 's',
    doneAt: null,
    createdAt: 'x',
    seriesOrigin,
  });

  test('полный sync: корректное происхождение сохраняется, некорректное отбрасывается', () => {
    const s = local({ revs: { groups: { g1: 5, g2: 2, '@me': 6 }, owners: { s: 1, k: 1 } } });
    const res = {
      ...(quiet(s) as Record<string, unknown>),
      tasks: [raw('so1', { id: 'ser1', date: '2026-03-04', extra: true }), raw('so2', { id: 'ser1', date: '2026-02-31' }), raw('so3', null)],
    };
    const { patch } = mergePull(s, parseSync(res));
    assert.deepEqual(patch.tasks?.map((t) => t.id), ['so1', 'so2', 'so3']);
    assert.deepEqual(patch.tasks?.[0]?.seriesOrigin, { id: 'ser1', date: '2026-03-04' });
    assert.equal('seriesOrigin' in patch.tasks![1]!, false);
    assert.equal('seriesOrigin' in patch.tasks![2]!, false);
  });

  test('частичный sync: изменённые дела разбираются, неизменённые — прежние объекты', () => {
    const s = local({ revs: { groups: { g1: 5, g2: 2, '@me': 6 }, owners: { s: 1, k: 1 }, tasksAt: '2026-11-01T00:00:00.000Z', tasksSig: 'sig1' } });
    const changed = { ...JSON.parse(JSON.stringify(TASKS[1])), type: 'task', seriesOrigin: { id: 'ser1', date: 'вчера' } };
    const ids = [...TASKS.map((t) => t.id), 'so1'];
    const res = {
      ...(quiet(s) as Record<string, unknown>),
      tasks: [changed, raw('so1', { id: 'ser1', date: '2026-03-04', junk: 'x' })],
      taskIds: ids,
      tasksAt: '2026-11-07T10:00:00.000Z',
      tasksSig: 'sig1',
    };
    const { patch } = mergePull(s, parseSync(res));
    assert.deepEqual(patch.tasks?.map((t) => t.id), ids);
    const so1 = patch.tasks!.find((t) => t.id === 'so1');
    assert.deepEqual(so1?.seriesOrigin, { id: 'ser1', date: '2026-03-04' });
    const ch = patch.tasks!.find((t) => t.id === TASKS[1]!.id);
    assert.equal('seriesOrigin' in ch!, false);
    for (const t of patch.tasks!) {
      if (t.id === 'so1' || t.id === TASKS[1]!.id) continue;
      assert.equal(t, s.tasks.find((x) => x.id === t.id), 'неизменённые — те же объекты');
    }
  });
});
