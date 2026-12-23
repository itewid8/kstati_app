/** saveItems → saveDraftItems: id сохранённых записей; [] — ничего не сохранено */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { TASKS } from '@/adapters/common/fixture';
import { applyChangeList, editSeriesOcc, saveCompletedTask, saveDraftItems, type Lists } from './edits';
import { occurrences } from './recur';
import type { DraftItem, Task } from './types';

const lists = (): Lists => ({
  tasks: TASKS,
  wishes: [{ id: 'w1', ownerId: 's', title: 'Книга', note: '', link: '', receivedAt: null, createdAt: '' }],
  watch: [],
  topics: [{ id: 't1', ownerId: 's', title: 'Отпуск', groupIds: [], createdAt: '' }],
  ideas: [],
  overrides: {},
});
const ctx = (currentGroupId: string | null) => ({ meId: 's', currentGroupId, now: '2026-10-05T10:00:00.000Z' });
const newTask = (title: string, parentId: string | null = null): DraftItem => ({ key: title, type: 'task', data: { title, date: null, time: null, parentId } });

describe('saveDraftItems', () => {
  test('после переименования у фильма не остаётся постер и описание прежнего названия', () => {
    const data = { title: 'Кино', kind: null, genres: [], origin: null, year: null };
    const first = saveDraftItems(lists(), [{ key: 'm', type: 'watch', data }], ctx('g1')).lists;
    const item = first.watch[0]!;
    Object.assign(item, { kpId: 42, kpIsSeries: true, poster: 'poster.jpg', description: 'Старый фильм', rating: 8 });
    const remake = saveDraftItems(first, [{ key: 'm', id: item.id, type: 'watch', data: { ...data, year: 2024 } }], ctx('g1')).lists.watch[0]!;
    assert.equal(remake.year, 2024);
    for (const key of ['kpId', 'kpIsSeries', 'poster', 'rating', 'description']) assert.ok(!(key in remake), key);
    const renamed = saveDraftItems(first, [{ key: 'm', id: item.id, type: 'watch', data: { ...data, title: 'Новый фильм' } }], ctx('g1')).lists;
    assert.equal(renamed.watch[0]?.kpId, undefined);
    assert.equal(renamed.watch[0]?.poster, undefined);
    assert.equal(renamed.watch[0]?.description, undefined);
    assert.equal(first.watch[0]?.kpId, 42);
  });
  test('новое дело: id созданной записи', () => {
    const r = saveDraftItems(lists(), [newTask('Купить хлеб')], ctx('g1'));
    assert.equal(r.ids.length, 1);
    const t = r.lists.tasks.find((x) => x.id === r.ids[0]);
    assert.equal(t?.title, 'Купить хлеб');
    assert.equal(t?.groupId, 'g1');
  });

  test('нет текущей группы и нет плана — дело в личном календаре, «Смотреть» не сохраняется', () => {
    const r = saveDraftItems(lists(), [newTask('Купить хлеб')], ctx(null));
    assert.equal(r.ids.length, 1);
    assert.equal(r.lists.tasks.find((x) => x.id === r.ids[0])?.groupId, '@me');
    const w = saveDraftItems(lists(), [{ key: 'm', type: 'watch', data: { title: 'Кино', kind: null, genres: [], origin: null, year: null } }], ctx(null));
    assert.deepEqual([...w.ids], []);
  });

  test('подзадача без текущей группы сохраняется в группу плана', () => {
    const r = saveDraftItems(lists(), [newTask('Билеты', 'trip')], ctx(null));
    assert.equal(r.ids.length, 1);
    assert.equal(r.lists.tasks.find((x) => x.id === r.ids[0])?.groupId, 'g1');
  });

  test('правка: прежний id; записи уже нет — не сохранено', () => {
    const edit: DraftItem = { key: 'gift', type: 'task', id: 'gift', data: { title: 'Подарок', date: null, time: null } };
    assert.deepEqual([...saveDraftItems(lists(), [edit], ctx('g1')).ids], ['gift']);
    assert.deepEqual([...saveDraftItems(lists(), [{ ...edit, id: 'gone' }], ctx('g1')).ids], []);
  });

  test('список голосом: новая тема с пунктами; правка — текст существующей темы', () => {
    const body = '- [ ] Молоко\n- [ ] Хлеб';
    const r = saveDraftItems(lists(), [{ key: 'l', type: 'topic', data: { title: 'Список продуктов', body } }], ctx('g1'));
    assert.equal(r.lists.topics.find((t) => t.id === r.ids[0])?.body, body);
    const id = r.ids[0]!;
    const e = saveDraftItems(r.lists, [{ key: 'e', type: 'topic', id, data: { title: 'Список продуктов', body: '- [ ] Молоко', changes: ['− Хлеб'] } }], ctx('g1'));
    assert.deepEqual([...e.ids], [id]);
    assert.equal(e.lists.topics.find((t) => t.id === id)?.body, '- [ ] Молоко');
  });

  test('несколько записей — id по порядку; ideaTopicId — тема первой идеи', () => {
    const items: DraftItem[] = [
      { key: 'w', type: 'wish', data: { title: 'Хочу', note: '', link: '' } },
      { key: 'i', type: 'idea', data: { title: 'Море', topicId: null, newTopic: 'Отпуск' } },
      newTask('Дело'),
    ];
    const r = saveDraftItems(lists(), items, ctx('g1'));
    assert.equal(r.ids.length, 3);
    assert.equal(r.lists.wishes.find((x) => x.id === r.ids[0])?.title, 'Хочу');
    assert.equal(r.lists.ideas.find((x) => x.id === r.ids[1])?.text, 'Море');
    assert.equal(r.lists.tasks.find((x) => x.id === r.ids[2])?.title, 'Дело');
    assert.equal(r.ids.ideaTopicId, 't1');
    assert.ok(Array.isArray(r.ids));
  });
});

describe('applyChangeList', () => {
  test('перенос одного раза серии: раз выпадает, появляется отдельное дело с той же длительностью', () => {
    const r = applyChangeList(
      lists(),
      [{ key: 'a', action: 'update', type: 'task', candidates: ['yoga'], chosen: 'yoga', occ: '2026-10-05', patch: { time: '18:00' } }],
      { meId: 's', now: '2026-10-05T10:00:00.000Z' },
    );
    const yoga = r.lists.tasks.find((t) => t.id === 'yoga');
    assert.deepEqual(yoga?.skipDates, ['2026-10-05']);
    const moved = r.lists.tasks.find((t) => t.title === 'Йога' && t.id !== 'yoga');
    assert.equal(moved?.date, '2026-10-05');
    assert.equal(moved?.time, '18:00');
    assert.equal(moved?.endTime, '19:00');
    assert.equal(moved?.repeat, null);
    assert.equal(r.deleted, 0);
  });
});

describe('editSeriesOcc (правка раза серии из окна)', () => {
  const yoga: Task = {
    id: 'yoga', groupId: 'g1', createdBy: 's', title: 'Йога', date: '2026-10-05', time: '19:00', endTime: '20:00', doneAt: null, createdAt: '',
    repeat: { freq: 'week', every: 1, weekdays: [1] }, doneDates: ['2026-10-05', '2026-10-26'], skipDates: ['2026-11-02'],
  };
  const base = (): Lists => ({ ...lists(), tasks: [yoga], overrides: { yoga: ['m15'] } as Lists['overrides'] });
  const item = (data: Partial<Extract<DraftItem, { type: 'task' }>['data']>): Extract<DraftItem, { type: 'task' }> => ({
    key: 'yoga', type: 'task', id: 'yoga', data: { title: 'Йога', date: '2026-10-19', time: '19:00', endTime: '20:00', note: '', repeat: yoga.repeat, ...data },
  });

  test('только этот раз: раз выпадает из серии, вместо него — отдельное дело с правками, в той же группе', () => {
    const r = editSeriesOcc(base(), 'yoga', '2026-10-19', 'one', item({ time: '20:00', endTime: '21:00' }), '2026-10-10T10:00:00.000Z');
    const s = r.lists.tasks.find((t) => t.id === 'yoga')!;
    const one = r.lists.tasks.find((t) => t.id === r.id)!;
    assert.deepEqual(s.skipDates, ['2026-10-19', '2026-11-02']);
    assert.deepEqual([one.date, one.time, one.endTime, one.repeat, one.groupId, one.doneAt], ['2026-10-19', '20:00', '21:00', null, 'g1', null]);
    assert.deepEqual(r.lists.overrides[r.id!], ['m15'], 'свои напоминания — как у серии');
  });

  test('только этот раз, отмеченный сделанным: новое дело тоже сделано', () => {
    const r = editSeriesOcc(base(), 'yoga', '2026-10-26', 'one', item({ date: '2026-10-26', title: 'Йога в зале' }), '2026-10-27T10:00:00.000Z');
    const one = r.lists.tasks.find((t) => t.id === r.id)!;
    assert.equal(one.title, 'Йога в зале');
    assert.ok(one.doneAt);
  });

  test('этот и все следующие: прежняя серия кончается накануне, новая — с правками; отметки после раза переезжают', () => {
    const r = editSeriesOcc(base(), 'yoga', '2026-10-19', 'following', item({ date: '2026-10-20', time: '08:00', endTime: '09:00', repeat: { freq: 'week', every: 1, weekdays: [2] } }), '');
    const old = r.lists.tasks.find((t) => t.id === 'yoga')!;
    const next = r.lists.tasks.find((t) => t.id === r.id)!;
    assert.equal(old.repeat?.until, '2026-10-18');
    assert.deepEqual([old.doneDates, old.skipDates], [['2026-10-05'], []]);
    assert.deepEqual([next.date, next.time, next.repeat?.weekdays], ['2026-10-20', '08:00', [2]]);
    assert.deepEqual([next.doneDates, next.skipDates], [['2026-10-27'], ['2026-11-03']], 'со сдвигом на день');
  });

  test('этот и следующие у серии со счётчиком: счётчик становится датой последнего раза', () => {
    const counted: Task = { ...yoga, repeat: { freq: 'week', every: 1, weekdays: [1], count: 4 }, doneDates: [], skipDates: [] };
    const r = editSeriesOcc({ ...base(), tasks: [counted] }, 'yoga', '2026-10-19', 'following', item({ repeat: counted.repeat }), '');
    const next = r.lists.tasks.find((t) => t.id === r.id)!;
    assert.deepEqual([next.repeat?.count, next.repeat?.until], [null, '2026-10-26']);
  });

  test('не серия — ничего не меняется', () => {
    const r = editSeriesOcc({ ...base(), tasks: [{ ...yoga, repeat: null }] }, 'yoga', '2026-10-19', 'one', item({}), '');
    assert.equal(r.id, null);
  });
});

describe('saveCompletedTask (правка вместе с отметкой)', () => {
  type TaskItem = Extract<DraftItem, { type: 'task' }>;
  const START = '2090-03-01';
  const OCC = '2090-03-03';
  const single: Task = {
    id: 'd1', groupId: 'g1', createdBy: 's', title: 'Зарядка', note: '', date: START, time: '08:00', endTime: '09:00', doneAt: null, createdAt: '', repeat: null,
  };
  const daily: Task = { ...single, repeat: { freq: 'day', every: 1 }, doneDates: [], skipDates: [] };
  const withTask = (t: Task): Lists => ({ ...lists(), tasks: [t] });
  const edit = (t: Task, data: Partial<TaskItem['data']> = {}): TaskItem => ({
    key: t.id, type: 'task', id: t.id, data: { title: t.title, date: t.date, time: '08:00', endTime: '09:00', note: '', repeat: t.repeat, ...data },
  });
  const byId = (l: Lists, id: string) => l.tasks.find((t) => t.id === id)!;

  test('обычное дело: название меняется вместе с выполнением и снятием', () => {
    const done = saveCompletedTask(withTask(single), edit(single, { title: 'Бег' }), ctx('g1'), true)!;
    assert.equal(done.id, 'd1');
    assert.equal(byId(done.lists, 'd1').title, 'Бег');
    assert.ok(byId(done.lists, 'd1').doneAt);
    const undone = saveCompletedTask(done.lists, edit(single, { title: 'Плавание' }), ctx('g1'), false)!;
    assert.equal(undone.id, 'd1');
    assert.equal(byId(undone.lists, 'd1').title, 'Плавание');
    assert.ok(!byId(undone.lists, 'd1').doneAt);
  });

  test('обычное сохранение не трогает статус', () => {
    const doneAt = '2090-03-01T09:00:00.000Z';
    for (const t of [single, { ...single, doneAt }]) {
      const r = saveDraftItems(withTask(t), [edit(t, { title: 'Бег' })], ctx('g1'));
      assert.equal(byId(r.lists, 'd1').title, 'Бег');
      assert.equal(byId(r.lists, 'd1').doneAt, t.doneAt);
    }
    const s: Task = { ...daily, doneDates: [OCC] };
    const r = saveDraftItems(withTask(s), [edit(s, { title: 'Бег' })], ctx('g1'));
    assert.deepEqual(byId(r.lists, 'd1').doneDates, [OCC]);
  });

  test('только этот раз: статус у отдельного дела, в серии — пропуск', () => {
    for (const done of [true, false]) {
      const s: Task = { ...daily, doneDates: done ? [] : [OCC] };
      const r = saveCompletedTask(withTask(s), edit(s, { title: 'Бег', date: OCC }), ctx('g1'), done, OCC, 'one')!;
      assert.notEqual(r.id, 'd1');
      const one = byId(r.lists, r.id);
      assert.deepEqual([one.title, one.date, one.repeat, !!one.doneAt], ['Бег', OCC, null, done]);
      const rest = byId(r.lists, 'd1');
      assert.deepEqual([rest.title, rest.doneAt, rest.skipDates], ['Зарядка', null, [OCC]]);
    }
  });

  test('этот и следующие: отметка только на выбранном дне новой серии', () => {
    for (const done of [true, false]) {
      const s: Task = { ...daily, doneDates: done ? [START] : [START, OCC] };
      const r = saveCompletedTask(withTask(s), edit(s, { title: 'Бег', date: OCC }), ctx('g1'), done, OCC, 'following')!;
      assert.notEqual(r.id, 'd1');
      const next = byId(r.lists, r.id);
      assert.deepEqual([next.title, next.date, next.doneDates ?? []], ['Бег', OCC, done ? [OCC] : []]);
      assert.ok(!next.doneAt, 'серия целиком не выполнена');
      const old = byId(r.lists, 'd1');
      assert.deepEqual([old.title, old.repeat?.until, old.doneDates], ['Зарядка', '2090-03-02', [START]]);
    }
  });

  test('вся серия со сдвигом начала: отметка сдвигается вместе с выбранным разом', () => {
    const r = saveCompletedTask(withTask(daily), edit(daily, { title: 'Бег', date: '2090-03-02' }), ctx('g1'), true, OCC)!;
    assert.equal(r.id, 'd1');
    assert.equal(r.lists.tasks.length, 1);
    const s = byId(r.lists, 'd1');
    assert.deepEqual([s.title, s.date, s.doneDates], ['Бег', '2090-03-02', ['2090-03-04']]);
    assert.ok(!s.doneAt, 'серия целиком не выполнена');
  });

  test('возврат исключения к исходному: склейка с серией, статус — на её дне', () => {
    for (const done of [true, false]) {
      const s: Task = { ...daily, doneDates: done ? [] : [OCC] };
      const one = editSeriesOcc(withTask(s), 'd1', OCC, 'one', edit(s, { title: 'Бег', date: OCC }), ctx('g1').now);
      const back = edit(byId(one.lists, one.id!), { title: 'Зарядка' });
      const r = saveCompletedTask(one.lists, back, ctx('g1'), done)!;
      assert.equal(r.id, 'd1');
      assert.deepEqual(r.lists.tasks.map((t) => [t.id, t.doneAt, t.skipDates, t.doneDates ?? []]), [['d1', null, [], done ? [OCC] : []]]);
    }
  });

  test('нет дела или раз пропущен — null, списки не меняются', () => {
    const l = withTask({ ...daily, skipDates: [OCC] });
    const before = JSON.stringify(l);
    assert.equal(saveCompletedTask(l, { ...edit(single), id: 'gone' }, ctx('g1'), true), null);
    for (const scope of ['one', 'following', undefined] as const) {
      const item = edit(daily, { title: 'Бег', date: scope ? OCC : START });
      assert.equal(saveCompletedTask(l, item, ctx('g1'), true, OCC, scope), null, scope ?? 'вся серия');
    }
    assert.equal(JSON.stringify(l), before);
  });
});

describe('возврат выделенного раза в серию', () => {
  const series: Task = {
    id: 's1', groupId: 'g1', createdBy: 's', title: 'Тренировка', note: '', date: '2026-12-21', time: '18:00', endTime: '19:00', doneAt: null, createdAt: '',
    repeat: { freq: 'week', every: 1, weekdays: [1, 2, 3], until: '2026-12-23' }, doneDates: [], skipDates: [],
  };
  const start = (): Lists => ({ ...lists(), tasks: [series], overrides: {} });
  const sctx = { meId: 's', currentGroupId: 'g1', now: '2026-12-20T10:00:00.000Z' };
  const draft = (id: string, data: Partial<Extract<DraftItem, { type: 'task' }>['data']>): Extract<DraftItem, { type: 'task' }> => ({
    key: id, type: 'task', id, data: { title: 'Тренировка', date: '2026-12-22', time: '18:00', endTime: '19:00', note: '', repeat: null, ...data },
  });
  const timesOn = (tasks: Task[], d: string) =>
    tasks.flatMap((t) => (t.repeat ? occurrences(t, d, d).map(() => t.time) : t.date === d ? [t.time] : []));

  test('one на 19:00, вручную вернули 18:00 — раз снова в серии; серия на 20:00 — по одному занятию в день', () => {
    const one = editSeriesOcc(start(), 's1', '2026-12-22', 'one', draft('s1', { time: '19:00', endTime: '20:00', repeat: series.repeat }), sctx.now);
    const eid = one.id!;
    assert.deepEqual(one.lists.tasks.find((t) => t.id === eid)?.seriesOrigin, { id: 's1', date: '2026-12-22' });
    const kept = saveDraftItems(one.lists, [draft(eid, {})], { ...sctx, linkedTaskIds: new Set([eid]) });
    assert.ok(kept.lists.tasks.some((t) => t.id === eid), 'связанное дело не склеивается');
    const back = saveDraftItems(one.lists, [draft(eid, {})], sctx);
    assert.deepEqual([...back.ids], ['s1']);
    assert.deepEqual(back.lists.tasks.map((t) => t.id), ['s1']);
    assert.deepEqual(back.lists.tasks[0]?.skipDates, []);
    const all = saveDraftItems(back.lists, [draft('s1', { date: '2026-12-21', time: '20:00', endTime: '21:00', repeat: series.repeat })], sctx);
    for (const d of ['2026-12-21', '2026-12-22', '2026-12-23']) assert.deepEqual(timesOn(all.lists.tasks, d), ['20:00'], d);
  });

  test('голосом: перенос раза и обратно — раз снова в серии, отметка сохраняется', () => {
    const c = { meId: 's', now: sctx.now };
    const marked: Lists = { ...start(), tasks: [{ ...series, doneDates: ['2026-12-22'] }] };
    const moved = applyChangeList(marked, [{ key: 'a', action: 'update', type: 'task', candidates: ['s1'], chosen: 's1', occ: '2026-12-22', patch: { time: '19:00' } }], c);
    const e = moved.lists.tasks.find((t) => t.id !== 's1')!;
    assert.deepEqual(e.seriesOrigin, { id: 's1', date: '2026-12-22' });
    assert.ok(e.doneAt);
    const back = applyChangeList(moved.lists, [{ key: 'b', action: 'update', type: 'task', candidates: [e.id], chosen: e.id, patch: { time: '18:00' } }], c);
    assert.deepEqual(back.lists.tasks.map((t) => [t.id, t.skipDates, t.doneDates]), [['s1', [], ['2026-12-22']]]);
  });

  type TD = Partial<Extract<DraftItem, { type: 'task' }>['data']>;
  /** Выделить 22-е (на 19:00) из серии через окно дела */
  const split = (l: Lists, data: TD = {}) =>
    editSeriesOcc(l, 's1', '2026-12-22', 'one', draft('s1', { time: '19:00', endTime: '20:00', ...data }), sctx.now);
  const alone = (l: Lists, id: string) => l.tasks.some((t) => t.id === id);

  test('регрессия: пустые люди серии = [автор] у исключения из карточки — 22-е возвращается', () => {
    const one = split(start(), { people: ['s'] });
    const back = saveDraftItems(one.lists, [draft(one.id!, { people: ['s'] })], sctx);
    assert.deepEqual([...back.ids], ['s1']);
    assert.deepEqual(back.lists.tasks.map((t) => [t.id, t.skipDates]), [['s1', []]]);
  });

  test('регрессия: share {g1: false} — явное скрытие, не «как в серии»; only: false и пустой share — как без них', () => {
    const one = split(start());
    assert.ok(alone(saveDraftItems(one.lists, [draft(one.id!, { share: { g1: false } })], sctx).lists, one.id!));
    assert.deepEqual([...saveDraftItems(one.lists, [draft(one.id!, { only: false, share: {} })], sctx).ids], ['s1']);
    const hid = split({ ...start(), tasks: [{ ...series, share: { g1: false } }] });
    assert.deepEqual([...saveDraftItems(hid.lists, [draft(hid.id!, {})], sctx).ids], ['s1'], 'одинаковое скрытие');
  });

  test('исключение после «этот и следующие» переходит в новую серию и возвращается в неё', () => {
    const one = editSeriesOcc(start(), 's1', '2026-12-23', 'one', draft('s1', { date: '2026-12-23', time: '19:00', endTime: '20:00' }), sctx.now);
    const eid = one.id!;
    const fol = editSeriesOcc(one.lists, 's1', '2026-12-22', 'following', draft('s1', { time: '20:00', endTime: '21:00', repeat: series.repeat }), sctx.now);
    const nid = fol.id!;
    assert.deepEqual(fol.lists.tasks.find((t) => t.id === eid)?.seriesOrigin, { id: nid, date: '2026-12-23' });
    assert.deepEqual(fol.lists.tasks.find((t) => t.id === nid)?.skipDates, ['2026-12-23']);
    const back = saveDraftItems(fol.lists, [draft(eid, { date: '2026-12-23', time: '20:00', endTime: '21:00' })], sctx);
    assert.deepEqual([...back.ids], [nid]);
    assert.ok(!alone(back.lists, eid));
    assert.deepEqual(back.lists.tasks.find((t) => t.id === nid)?.skipDates, []);
  });

  test('«этот и следующие» переносит происхождение только своего исключения с пропуском в серии', () => {
    const stray: Task = { ...series, id: 'x', repeat: null, date: '2026-12-23', seriesOrigin: { id: 's1', date: '2026-12-23' } };
    const go = (s: Task, x: Task) =>
      editSeriesOcc({ ...start(), tasks: [s, x] }, 's1', '2026-12-22', 'following', draft('s1', { repeat: series.repeat }), sctx.now).lists.tasks.find((t) => t.id === 'x')?.seriesOrigin;
    assert.deepEqual(go(series, stray), { id: 's1', date: '2026-12-23' }, 'в серии нет пропуска');
    assert.deepEqual(go({ ...series, skipDates: ['2026-12-23'] }, { ...stray, createdBy: 'k' }), { id: 's1', date: '2026-12-23' }, 'чужое');
  });

  test('заметка и напоминания не теряются: раз остаётся отдельным; пустая заметка — как без неё', () => {
    const one = split(start());
    const eid = one.id!;
    const kept = (d: TD) => alone(saveDraftItems(one.lists, [draft(eid, d)], sctx).lists, eid);
    assert.ok(kept({ note: 'Взять коврик' }), 'заметка');
    assert.ok(kept({ shared: [] }), 'общие: не напоминать');
    assert.ok(kept({ mine: [] }), 'свои: не напоминать');
    assert.ok(kept({ mine: ['m30'] }), 'свои');
    const { note: _note, ...bare } = series;
    const two = split({ ...start(), tasks: [bare] });
    assert.deepEqual([...saveDraftItems(two.lists, [draft(two.id!, { note: '' })], sctx).ids], ['s1']);
  });

  test('подзадача: раз в плане или с подзадачами не возвращается в серию', () => {
    const plan: Task = { id: 'plan', groupId: 'g1', createdBy: 's', title: 'План', date: null, time: null, doneAt: null, createdAt: '' };
    const one = split({ ...start(), tasks: [series, plan] });
    const inPlan = saveDraftItems(one.lists, [draft(one.id!, { parentId: 'plan' })], sctx);
    assert.equal(inPlan.lists.tasks.find((t) => t.id === one.id)?.parentId, 'plan');
    const kid: Task = { ...plan, id: 'kid', title: 'Шаг', parentId: one.id! };
    assert.ok(alone(saveDraftItems({ ...one.lists, tasks: [...one.lists.tasks, kid] }, [draft(one.id!, {})], sctx).lists, one.id!));
  });

  test('возврат раза не трогает пропуск другой даты', () => {
    const one = split({ ...start(), tasks: [{ ...series, skipDates: ['2026-12-23'] }] });
    const back = saveDraftItems(one.lists, [draft(one.id!, {})], sctx);
    assert.deepEqual(back.lists.tasks.map((t) => [t.id, t.skipDates]), [['s1', ['2026-12-23']]]);
  });

  test('без происхождения (связь снята) — дело не склеивается с серией', () => {
    const one = split(start());
    const loose: Lists = { ...one.lists, tasks: one.lists.tasks.map((t) => (t.id === one.id ? { ...t, seriesOrigin: null } : t)) };
    const r = saveDraftItems(loose, [draft(one.id!, {})], sctx);
    assert.deepEqual([...r.ids], [one.id]);
    assert.equal(r.lists.tasks.length, 2);
  });

  test('чужое исключение не убирается — ни карточкой, ни голосом', () => {
    const one = split(start());
    const eid = one.id!;
    assert.ok(alone(saveDraftItems(one.lists, [draft(eid, {})], { ...sctx, meId: 'k' }).lists, eid));
    const v = applyChangeList(one.lists, [{ key: 'v', action: 'update', type: 'task', candidates: [eid], chosen: eid, patch: { time: '18:00' } }], { meId: 'k', now: sctx.now });
    assert.ok(alone(v.lists, eid));
  });

  test('выделенный раз стал своей серией — seriesOrigin: null и в карточке, и голосом', () => {
    const one = split(start());
    const eid = one.id!;
    const rep = { freq: 'day' as const, every: 1 };
    const card = saveDraftItems(one.lists, [draft(eid, { repeat: rep })], sctx);
    assert.equal(card.lists.tasks.find((t) => t.id === eid)?.seriesOrigin, null);
    const voice = applyChangeList(one.lists, [{ key: 'r', action: 'update', type: 'task', candidates: [eid], chosen: eid, patch: { repeat: rep } }], { meId: 's', now: sctx.now });
    assert.equal(voice.lists.tasks.find((t) => t.id === eid)?.seriesOrigin, null);
  });
});
