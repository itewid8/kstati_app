import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PlanItem, TaskItem, TaskSection } from '@/screens/lists/TasksListScreen';
import { tasksListFixture } from '@/screens/fixtures/lists/tasks';
import { CLOCK, snapshot, task } from '../common/fixture';
import { colorMap } from '../common/people';
import type { Task } from '@/lib/types';
import { sectionOf, tasksListAnchor, tasksListProps, tasksListSections } from './tasksList';

const DONE = '2026-10-05T07:00:00.000Z';

/** Дела макета C-List (сегодня пн 5 октября) */
const LIST = [
  task('dent', '2026-10-05', '09:30', 'Стоматолог', ['s'], { doneAt: DONE }),
  task('parcel', '2026-10-05', null, 'Забрать посылку', ['k'], { doneAt: DONE }),
  task('yoga', '2026-09-07', '19:00', 'Йога', ['k'], { repeat: { freq: 'week', every: 1 } }),
  task('gift', '2026-10-05', null, 'Подарок Лене', ['s']),
  task('bills', '2026-10-06', null, 'Оплатить коммуналку', ['s']),
  task('dinner', '2026-10-06', '19:00', 'Ужин с Леной', ['s', 'k']),
  task('trip', '2026-10-07', null, 'Командировка', ['k'], { endDate: '2026-10-09' }),
  task('there', '2026-10-07', '07:00', 'Из Москвы в Казань', ['k'], { parentId: 'trip', doneAt: DONE }),
  task('meet', '2026-10-08', '09:00', 'Встреча с заказчиком', ['k'], { parentId: 'trip' }),
  task('back', '2026-10-09', '18:00', 'Обратно в Москву', ['k'], { parentId: 'trip' }),
  task('banya', '2026-10-10', '15:00', 'Баня', ['s', 'k']),
  task('shop', '2026-10-11', null, 'Закупка на неделю', ['s', 'k']),
  // Другая группа — не в списке
  task('other', '2026-10-05', '12:00', 'Чужое', ['d'], { groupId: 'g2' }),
];

const s = snapshot({ tasks: LIST });
const colors = colorMap(s);
const byId = (secs: TaskSection[], id: string) => secs.find((x) => x.id === id);

describe('tasksListProps (C-List)', () => {
  test('фильтр календаря убирает личные строки, сохраняет имена в общих и не меняет якорь', () => {
    const anchor = tasksListAnchor(s, CLOCK);
    const visible = tasksListSections(s, colors, CLOCK, [], anchor, ['k'], new Map([['k', 'Карина'], ['s', 'Саша']]));
    const rows = visible.flatMap((section) => section.items);
    assert.ok(!rows.some((row) => row.id === 'parcel' || row.id === 'trip'));
    const both = rows.find((item) => item.id === 'dinner');
    assert.equal(both?.kind === 'task' && both.names, 'Саша, Карина');
    assert.ok(anchor.rows.some((r) => r.key === 'parcel'));
  });
  const props = tasksListProps({ ...s, collapsedSections: [] }, colors, CLOCK);
  const fx = tasksListFixture();

  test('шапка и разделы как в макете: СЕГОДНЯ «ПН 05», ЗАВТРА «ВТ 06», НЕДЕЛЯ «07—11»', () => {
    assert.equal(props.groupLabel, fx.groupLabel);
    assert.deepEqual(props.me, fx.me);
    assert.deepEqual(
      props.sections.map((x) => [x.id, x.label, x.date]),
      // В макете ещё свёрнутые ПРОШЛО и СДЕЛАНО — в данных макета таких дел нет
      fx.sections.filter((x) => !x.collapsed).map((x) => [x.id, x.label, x.date]),
    );
  });

  test('СЕГОДНЯ: сделанные зачёркнуты на месте, у серии — сегодняшний раз', () => {
    const today = byId(props.sections, 'today')?.items as TaskItem[];
    const want = new Map((byId(fx.sections, 'today')?.items as TaskItem[]).map((t) => [t.title, t]));
    // Макет ставит сделанные первыми; правило — по времени, без времени в начале дня (как в календаре)
    assert.deepEqual(today.map((t) => t.id), ['parcel', 'gift', 'dent', 'yoga@2026-10-05']);
    for (const t of today) {
      const w = want.get(t.title);
      assert.ok(w, t.title);
      assert.deepEqual([t.time, t.owners, t.done], [w.time, w.owners, w.done]);
    }
  });

  test('ЗАВТРА совпадает с макетом, кроме id', () => {
    const got = byId(props.sections, 'tomorrow')?.items.map((t) => ({ ...t, id: '' }));
    const want = byId(fx.sections, 'tomorrow')?.items.map((t) => ({ ...t, id: '' }));
    assert.deepEqual(got, want);
  });

  test('НЕДЕЛЯ: план «1/3», «7—9», шаги под ним; дни недели у дел', () => {
    const week = byId(props.sections, 'week')?.items ?? [];
    const plan = week[0] as PlanItem;
    const fxPlan = byId(fx.sections, 'week')?.items[0] as PlanItem;
    assert.deepEqual([plan.kind, plan.title, plan.progress, plan.range, plan.color], [fxPlan.kind, fxPlan.title, fxPlan.progress, fxPlan.range, fxPlan.color]);
    assert.deepEqual(
      plan.steps.map((x) => [x.title, x.done]),
      fxPlan.steps.map((x) => [x.title, x.done]),
    );
    // В макете дни шагов и дел недели не совпадают с датами (СР 06 при плане 7—9, СБ 15 при неделе 07—11) — проверяем правило
    assert.deepEqual(plan.steps.map((x) => x.when), ['СР 07', 'ЧТ 08', 'ПТ 09']);
    assert.deepEqual(
      week.slice(1).map((t) => (t.kind === 'task' ? [t.title, t.time, t.owners] : [])),
      [
        ['Баня', 'СБ 10', ['blue', 'pink']],
        ['Закупка на неделю', 'ВС 11', ['blue', 'pink']],
      ],
    );
  });

  test('подзадачи не повторяются отдельными строками, чужая группа не видна', () => {
    const ids = props.sections.flatMap((x) => x.items.map((t) => t.id));
    assert.ok(!ids.includes('meet') && !ids.includes('there') && !ids.includes('other'));
  });
});

describe('разделы списка', () => {
  test('sectionOf: прошло, сегодня (и идущее с прошлых дней), завтра, до воскресенья, позже, без даты', () => {
    const t = (date: string | null, endDate: string | null = null) => ({ date, time: null, endDate, endTime: null });
    assert.equal(sectionOf(t('2026-10-04'), CLOCK.today), 'past');
    assert.equal(sectionOf(t('2026-10-03', '2026-10-06'), CLOCK.today), 'today');
    assert.equal(sectionOf(t('2026-10-05'), CLOCK.today), 'today');
    assert.equal(sectionOf(t('2026-10-06'), CLOCK.today), 'tomorrow');
    assert.equal(sectionOf(t('2026-10-11'), CLOCK.today), 'week');
    assert.equal(sectionOf(t('2026-10-12'), CLOCK.today), 'later');
    assert.equal(sectionOf(t(null), CLOCK.today), 'none');
    // В субботу «неделя» кончается завтра
    assert.equal(sectionOf(t('2026-10-12'), '2026-10-10'), 'later');
  });

  test('ПРОШЛО: несделанное; сделанное из прошлого и без даты — в СДЕЛАНО (свежие сверху). БЕЗ ДАТЫ — новые сверху', () => {
    const secs = tasksListSections(
      snapshot({
        tasks: [
          task('late', '2026-10-01', null, 'Просрочено', ['s']),
          task('oldDone', '2026-10-01', null, 'Сделано на неделе', ['s'], { doneAt: '2026-10-02T09:00:00.000Z' }),
          task('ancient', '2026-09-20', null, 'Сделано давно', ['s'], { doneAt: '2026-09-21T09:00:00.000Z' }),
          task('justDone', '2026-10-02', null, 'Сделано сейчас', ['s'], { doneAt: DONE }),
          task('n1', null, null, 'Раньше', ['s'], { createdAt: '2026-09-01T09:00:00.000Z' }),
          task('n2', null, null, 'Позже', ['s'], { createdAt: '2026-09-20T09:00:00.000Z' }),
          task('later', '2026-10-20', null, 'Потом', ['o']),
        ],
      }),
      colors,
      CLOCK,
    );
    assert.deepEqual(
      secs.map((x) => [x.id, x.date, x.items.map((i) => [i.id, i.kind === 'task' ? i.time : ''])]),
      [
        ['past', '01', [['late', '1 ОКТ']]],
        ['none', '02', [['n2', '—'], ['n1', '—']]],
        ['later', '01', [['later', '20 ОКТ']]],
        ['done', '03', [['justDone', '2 ОКТ'], ['oldDone', '1 ОКТ'], ['ancient', '20 СЕН']]],
      ],
    );
  });

  test('серия: отмеченные прошлые разы — в СДЕЛАНО, ближайший неотмеченный — на своём месте; свёрнутые разделы помечены', () => {
    const secs = tasksListSections(
      snapshot({ tasks: [task('yoga', '2026-09-21', '19:00', 'Йога', ['s'], { repeat: { freq: 'week', every: 1 }, doneDates: ['2026-09-21', '2026-09-28'] })] }),
      colors,
      CLOCK,
      ['done'],
    );
    assert.deepEqual(
      secs.map((x) => [x.id, !!x.collapsed, x.items.map((i) => [i.id, i.kind === 'task' && i.done])]),
      [
        ['today', false, [['yoga@2026-10-05', false]]],
        ['done', true, [['yoga@2026-09-28', true], ['yoga@2026-09-21', true]]],
      ],
    );
  });
});

describe('раскладка закреплена до повторного входа', () => {
  type Change = (list: Task[]) => Task[];
  const patch =
    (id: string, p: Partial<Task>): Change =>
    (list) =>
      list.map((t) => (t.id === id ? { ...t, ...p } : t));
  const rows = (secs: TaskSection[]) => secs.map((x) => [x.id, x.items.map((i) => [i.id, i.kind === 'task' && i.done])]);
  /** Вход со списком before, затем изменения; закреплённая раскладка и обычная (повторный вход) */
  const run = (before: Task[], ...changes: Change[]) => {
    const anchor = tasksListAnchor(snapshot({ tasks: before }), CLOCK);
    const after = snapshot({ tasks: changes.reduce((list, f) => f(list), before) });
    return {
      anchor,
      after,
      pinned: rows(tasksListSections(after, colors, CLOCK, [], anchor)),
      fresh: rows(tasksListSections(after, colors, CLOCK)),
    };
  };

  test('строка, пришедшая после входа, сохраняет раздел при отметке и после смены даты', () => {
    const empty = tasksListAnchor(snapshot({ tasks: [] }), CLOCK);
    const t = task('new', null, null, 'Позвонить', ['s']);
    const added = tasksListAnchor(snapshot({ tasks: [t] }), CLOCK, empty);
    const check = (item: Task, anchor: typeof added) =>
      rows(tasksListSections(snapshot({ tasks: [{ ...item, doneAt: DONE }] }), colors, CLOCK, [], anchor));
    assert.deepEqual(check(t, added), [['none', [['new', true]]]]);
    const moved = { ...t, date: '2026-10-04' };
    const updated = tasksListAnchor(snapshot({ tasks: [moved] }), CLOCK, added);
    assert.deepEqual(check(moved, updated), [['past', [['new', true]]]]);
  });

  test('без даты: отмеченное остаётся в БЕЗ ДАТЫ, снятое — в СДЕЛАНО; в другой день якорь не действует', () => {
    const r = run(
      [
        task('n1', null, null, 'Открытое', ['s'], { createdAt: '2026-09-01T09:00:00.000Z' }),
        task('n2', null, null, 'Сделанное', ['s'], { createdAt: '2026-09-20T09:00:00.000Z', doneAt: '2026-09-21T09:00:00.000Z' }),
      ],
      patch('n1', { doneAt: DONE }),
      patch('n2', { doneAt: null }),
    );
    assert.deepEqual(r.pinned, [['none', [['n1', true]]], ['done', [['n2', false]]]]);
    assert.deepEqual(r.fresh, [['none', [['n2', false]]], ['done', [['n1', true]]]]);
    const tomorrow = { today: '2026-10-06' };
    assert.deepEqual(rows(tasksListSections(r.after, colors, tomorrow, [], r.anchor)), rows(tasksListSections(r.after, colors, tomorrow)));
  });

  test('прошедшее: отметка не уносит в СДЕЛАНО, снятое не уходит из СДЕЛАНО, порядок прежний', () => {
    const r = run(
      [
        task('a', '2026-10-01', null, 'А', ['s']),
        task('b', '2026-10-02', null, 'Б', ['s']),
        task('c', '2026-09-30', null, 'В', ['s'], { doneAt: DONE }),
      ],
      patch('a', { doneAt: DONE }),
      patch('c', { doneAt: null }),
    );
    assert.deepEqual(r.pinned, [['past', [['a', true], ['b', false]]], ['done', [['c', false]]]]);
    assert.deepEqual(r.fresh, [['past', [['c', false], ['b', false]]], ['done', [['a', true]]]]);
  });

  test('серия: сегодняшний и будущий раз отмечаются на месте, снятый прошедший не пропадает', () => {
    const r = run(
      [
        task('yoga', '2026-09-21', '19:00', 'Йога', ['s'], { repeat: { freq: 'week', every: 1 }, doneDates: ['2026-09-28'] }),
        task('run', '2026-10-07', null, 'Бег', ['s'], { repeat: { freq: 'week', every: 1 } }),
      ],
      patch('yoga', { doneDates: ['2026-10-05'] }),
      patch('run', { doneDates: ['2026-10-07'] }),
    );
    assert.deepEqual(r.pinned, [
      ['today', [['yoga@2026-10-05', true]]],
      ['week', [['run@2026-10-07', true]]],
      ['done', [['yoga@2026-09-28', false]]],
    ]);
    assert.deepEqual(r.fresh, [
      ['today', [['yoga@2026-10-05', true]]],
      ['later', [['yoga@2026-10-12', false], ['run@2026-10-14', false]]],
    ]);
  });

  test('отмена: отметить и снять — строка там же, где при входе', () => {
    const r = run(
      [task('a', '2026-10-01', null, 'А', ['s']), task('n', null, null, 'Б', ['s']), task('t', '2026-10-06', null, 'В', ['s'])],
      patch('a', { doneAt: DONE }),
      patch('n', { doneAt: DONE }),
      patch('a', { doneAt: null }),
    );
    assert.deepEqual(r.pinned, [['past', [['a', false]]], ['none', [['n', true]]], ['tomorrow', [['t', false]]]]);
  });

  test('новая дата, название, добавление и удаление отражаются сразу', () => {
    const r = run(
      [task('a', '2026-10-01', null, 'А', ['s']), task('b', '2026-10-02', null, 'Б', ['s']), task('c', '2026-10-03', null, 'В', ['s'])],
      patch('a', { date: '2026-10-06' }),
      patch('b', { title: 'Б2', doneAt: DONE }),
      (list) => [...list.filter((t) => t.id !== 'c'), task('d', '2026-10-01', null, 'Г', ['s'])],
    );
    assert.deepEqual(r.pinned, [['past', [['d', false], ['b', true]]], ['tomorrow', [['a', false]]]]);
    const past = tasksListSections(r.after, colors, CLOCK, [], r.anchor)[0];
    assert.equal(past.items[1].title, 'Б2');
  });
});
