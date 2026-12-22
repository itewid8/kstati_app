import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canSaveDraft,
  draftFromSeed,
  draftFromTask,
  draftToItem,
  emptyDraft,
  initialUi,
  noteValue,
  reduceDraft,
  reduceEditor,
  repeatPresetOf,
  seriesDiff,
  titleInput,
  type DraftAction,
  type EditorDraft,
  type EditorState,
} from './draft';
import { CLOCK, DINNER, YOGA, snapshot } from './fixture';

const s = snapshot();
const apply = (d: EditorDraft, ...actions: DraftAction[]) => actions.reduce(reduceDraft, d);
const withEnd = draftFromTask({ ...DINNER, endTime: '21:00' }, s);

describe('reduceDraft — время и конец', () => {
  test('быстрый перенос на час через полночь сохраняет минуты, длительность и открытый редактор', () => {
    const draft = apply(withEnd, { type: 'day', date: '2026-12-31' }, { type: 'time', time: '23:45' });
    const ui = initialUi(draft, '2026-12-31', 'when');
    const moved = reduceEditor({ draft, ui }, { type: 'laterHour' });
    const d = moved.draft;
    assert.deepEqual([d.date, d.time, d.endDate, d.endTime], ['2027-01-01', '00:45', null, '02:45']);
    assert.equal(moved.ui.expanded, 'when');
    assert.equal(moved.ui.cursor.year, 2027);
    const noTime = apply(withEnd, { type: 'noTime' });
    assert.equal(apply(noTime, { type: 'laterHour' }), noTime);
  });

  test('конец едет за началом: время и день', () => {
    const d = apply(withEnd, { type: 'time', time: '20:00' });
    assert.equal(d.endTime, '22:00');
    assert.equal(d.endDate, null);
    const late = apply(withEnd, { type: 'time', time: '23:00' });
    assert.deepEqual([late.date, late.time, late.endDate, late.endTime], ['2026-10-10', '23:00', '2026-10-11', '01:00']);
    const moved = apply(withEnd, { type: 'day', date: '2026-10-11' });
    assert.deepEqual([moved.date, moved.time, moved.endDate, moved.endTime], ['2026-10-11', '19:00', null, '21:00']);
  });

  test('«БЕЗ ВРЕМЕНИ» и обратно — время колеса возвращается', () => {
    const off = apply(withEnd, { type: 'noTime' });
    assert.equal(off.time, null);
    assert.equal(off.endTime, null);
    const on = apply(off, { type: 'noTime' });
    assert.equal(on.time, '19:00');
  });

  test('время конца раньше начала — конец ночью; потом позже начала — снова в тот же день', () => {
    const night = apply(withEnd, { type: 'endTime', time: '01:00' });
    assert.deepEqual([night.endDate, night.endTime], ['2026-10-11', '01:00']);
    const back = apply(night, { type: 'endTime', time: '22:00' });
    assert.deepEqual([back.endDate, back.endTime], [null, '22:00']);
  });

  test('очистить конец', () => {
    const d = apply(withEnd, { type: 'clearEnd' });
    assert.deepEqual([d.endDate, d.endTime], [null, null]);
  });
});

describe('reduceDraft — повтор', () => {
  test('повтор без даты сбрасывается', () => {
    const d = apply(draftFromTask(DINNER, s), { type: 'repeat', repeat: { freq: 'day', every: 1 }, today: CLOCK.today }, { type: 'clearDate' });
    assert.equal(d.date, null);
    assert.equal(d.time, null);
    assert.equal(d.repeat, null);
  });

  test('повтор у дела без даты ставит дату на сегодня', () => {
    const d = apply(emptyDraft(s), { type: 'repeat', repeat: { freq: 'week', every: 1, weekdays: [1] }, today: CLOCK.today });
    assert.equal(d.date, CLOCK.today);
    assert.deepEqual(d.repeat, { freq: 'week', every: 1, weekdays: [1] });
  });

  test('перенос серии на другой день недели переносит и правило', () => {
    const d = apply(draftFromTask(YOGA, s, '2026-10-10'), { type: 'day', date: '2026-10-11' });
    assert.deepEqual(d.repeat?.weekdays, [7]);
  });

  test('пресеты и «НАСТРОИТЬ…»', () => {
    assert.equal(repeatPresetOf(null, '2026-10-10'), 'none');
    assert.equal(repeatPresetOf({ freq: 'week', every: 1 }, '2026-10-10'), 'week');
    assert.equal(repeatPresetOf({ freq: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] }, '2026-10-10'), 'weekdays');
    assert.equal(repeatPresetOf({ freq: 'week', every: 1, weekdays: [6], until: '2026-12-31' }, '2026-10-10'), 'custom');
    assert.equal(repeatPresetOf({ freq: 'month', every: 2 }, '2026-10-10'), 'custom');
    const st: EditorState = { draft: draftFromTask(DINNER, s), ui: initialUi(draftFromTask(DINNER, s), CLOCK.today) };
    const custom = reduceEditor(st, { type: 'repeatPreset', preset: 'custom', today: CLOCK.today });
    assert.equal(custom.ui.repeatCustom, true);
    assert.deepEqual(custom.draft.repeat, { freq: 'week', every: 1, weekdays: [6] });
    const none = reduceEditor(custom, { type: 'repeatPreset', preset: 'none', today: CLOCK.today });
    assert.equal(none.draft.repeat, null);
    assert.equal(none.ui.repeatCustom, false);
  });

  test('правка правила: шаг, дни недели (хотя бы один), окончание', () => {
    const d = apply(
      draftFromTask(YOGA, s, '2026-10-10'),
      { type: 'repeatEdit', edit: { kind: 'weekday', weekday: 6 } },
      { type: 'repeatEdit', edit: { kind: 'weekday', weekday: 2 } },
      { type: 'repeatEdit', edit: { kind: 'every', every: 2 } },
      { type: 'repeatEdit', edit: { kind: 'end', end: 'count' } },
    );
    assert.deepEqual(d.repeat, { freq: 'week', every: 2, weekdays: [2, 6], until: null, count: 10 });
    const month = apply(d, { type: 'repeatEdit', edit: { kind: 'unit', unit: 'month' } });
    assert.deepEqual(month.repeat, { freq: 'month', every: 2, until: null, count: 10 });
  });
});

describe('reduceDraft — люди и напоминания', () => {
  test('последнего участника не снять', () => {
    const d = apply(emptyDraft(s), { type: 'togglePerson', id: 'sanya' });
    assert.deepEqual(d.people, ['sanya']);
  });

  test('«для меня» — личные, «для всех» — общие; пустые общие — снова у каждого свои', () => {
    const d = apply(draftFromTask(DINNER, s), { type: 'reminders', scope: 'all', specs: ['m30'] });
    assert.deepEqual(d.shared, ['m30']);
    assert.deepEqual(d.mine, ['m120', 'd1@20:00']);
    assert.equal(apply(d, { type: 'reminders', scope: 'all', specs: [] }).shared, null);
    assert.deepEqual(apply(d, { type: 'reminders', scope: 'me', specs: [] }).mine, []);
  });
});

describe('draftToItem', () => {
  test('черновик без правок сохраняет дело как было (и мои напоминания)', () => {
    const item = draftToItem(draftFromTask(DINNER, s));
    assert.deepEqual(item, {
      key: 'dinner',
      type: 'task',
      id: 'dinner',
      data: {
        title: 'Ужин у родителей',
        date: '2026-10-10',
        time: '19:00',
        note: 'Взять торт из «Север-Метрополь»',
        repeat: null,
        mine: ['m120', 'd1@20:00'],
        shared: null,
        endDate: null,
        endTime: null,
        people: ['sanya', 'karina'],
        parentId: null,
        kind: 'task',
        celebrant: null,
        only: false,
        share: {},
      },
    });
  });

  test('сначала вид «день рождения», потом дата — ежегодно, пока повтор не отключили явно', () => {
    const draft = apply(emptyDraft(s), { type: 'kind', kind: 'birthday' });
    const dated = apply(draft, { type: 'day', date: '2026-12-23' });
    assert.deepEqual(dated.repeat, { freq: 'year', every: 1 });
    const once = apply(dated,
      { type: 'repeat', repeat: null, today: CLOCK.today },
      { type: 'clearDate' },
      { type: 'day', date: '2026-12-25' },
    );
    assert.equal(once.repeat, null);
  });

  test('тип: день рождения — на весь день и каждый год; обратно в «дело» повтор и дата остаются', () => {
    const d = reduceDraft(draftFromTask(DINNER, s), { type: 'kind', kind: 'birthday' });
    assert.deepEqual([d.kind, d.time, d.endTime, d.endDate, d.repeat], ['birthday', null, null, null, { freq: 'year', every: 1 }]);
    const back = reduceDraft(d, { type: 'kind', kind: 'task' });
    assert.deepEqual([back.kind, back.date, back.repeat], ['task', '2026-10-10', { freq: 'year', every: 1 }]);
    assert.equal(reduceDraft(draftFromTask(DINNER, s), { type: 'kind', kind: 'trip' }).time, '19:00', 'путешествие время не трогает');
  });

  test('раз серии: правка меняет всю серию, сдвиг даты — от начала серии', () => {
    const open = draftFromTask(YOGA, s, '2026-10-10');
    assert.equal(open.date, '2026-10-10');
    assert.equal(draftToItem(open).data.date, '2026-09-05');
    const moved = draftToItem(apply(open, { type: 'day', date: '2026-10-11' }, { type: 'time', time: '11:00' }));
    assert.equal(moved.data.date, '2026-09-06');
    assert.equal(moved.data.time, '11:00');
    assert.equal(moved.data.endTime, '12:30');
    assert.deepEqual(moved.data.repeat?.weekdays, [7]);
    // Повтор сняли — дело остаётся на дате открытого раза
    const once = draftToItem(apply(open, { type: 'repeat', repeat: null, today: CLOCK.today }));
    assert.equal(once.data.date, '2026-10-10');
    assert.equal(once.data.repeat, null);
  });

  test('новое дело: без id, название без пробелов по краям', () => {
    const item = draftToItem(apply(emptyDraft(s, { date: '2026-10-06', time: '12:00' }), { type: 'title', title: '  Купить хлеб ' }));
    assert.equal(item.id, undefined);
    assert.equal(item.key, 'new');
    assert.equal(item.data.title, 'Купить хлеб');
    assert.deepEqual(item.data.people, ['sanya']);
  });
});

describe('draftFromSeed', () => {
  test('голос → новое дело', () => {
    const d = draftFromSeed({ title: 'Ужин у родителей', date: '2026-10-10', time: '19:00', people: ['sanya', 'karina'] }, s);
    assert.equal(d.id, null);
    assert.equal(d.groupId, 'g1');
    assert.deepEqual([d.date, d.time, d.lastTime], ['2026-10-10', '19:00', '19:00']);
    assert.deepEqual(d.people, ['sanya', 'karina']);
  });

  test('голос → правка существующего: поля seed поверх дела', () => {
    const d = draftFromSeed({ id: 'dinner', title: 'Ужин у родителей', date: '2026-10-09', time: '14:00' }, s);
    assert.equal(d.id, 'dinner');
    assert.equal(d.note, 'Взять торт из «Север-Метрополь»');
    assert.deepEqual([d.date, d.time], ['2026-10-09', '14:00']);
    assert.deepEqual(d.mine, ['m120', 'd1@20:00']);
  });
});

describe('reduceEditor — что раскрыто', () => {
  const base: EditorState = { draft: draftFromTask(DINNER, s), ui: initialUi(draftFromTask(DINNER, s), CLOCK.today) };

  test('раскрыта только одна строка; повторный тап сворачивает', () => {
    const a = reduceEditor(base, { type: 'toggle', field: 'when', today: CLOCK.today });
    const b = reduceEditor(a, { type: 'toggle', field: 'who', today: CLOCK.today });
    assert.equal(b.ui.expanded, 'who');
    assert.equal(reduceEditor(b, { type: 'toggle', field: 'who', today: CLOCK.today }).ui.expanded, null);
  });

  test('календарь листается и идёт за выбранным днём', () => {
    const a = reduceEditor(reduceEditor(base, { type: 'toggle', field: 'when', today: CLOCK.today }), { type: 'shift', dir: 1 });
    assert.deepEqual(a.ui.cursor, { year: 2026, month: 10 });
    const dec = reduceEditor(reduceEditor(a, { type: 'shift', dir: 1 }), { type: 'shift', dir: 1 });
    assert.deepEqual(dec.ui.cursor, { year: 2027, month: 0 });
    const picked = reduceEditor(dec, { type: 'day', date: '2026-12-31' });
    assert.deepEqual(picked.ui.cursor, { year: 2026, month: 11 });
    const year = reduceEditor(reduceEditor(picked, { type: 'dateView' }), { type: 'shift', dir: -1 });
    assert.deepEqual([year.ui.dateView, year.ui.cursor], ['year', { year: 2025, month: 11 }]);
    const month = reduceEditor(year, { type: 'pickMonth', month: 3 });
    assert.deepEqual([month.ui.dateView, month.ui.cursor], ['month', { year: 2025, month: 3 }]);
  });
});

describe('название и описание — правка прямо в окне', () => {
  test('новое дело открывается пустым: без названия сохранить нельзя', () => {
    const d = emptyDraft(s, { date: '2026-10-06', time: '12:00' });
    assert.equal(d.title, '');
    assert.equal(canSaveDraft(d), false);
    assert.equal(canSaveDraft(apply(d, { type: 'title', title: '   ' })), false);
    assert.equal(canSaveDraft(apply(d, { type: 'title', title: 'К' })), true);
  });

  test('название по буквам: пробелы по краям остаются, пока печатают, — убирает сохранение', () => {
    const d = apply(emptyDraft(s), { type: 'title', title: 'Купить' }, { type: 'title', title: 'Купить ' }, { type: 'title', title: 'Купить х' });
    assert.equal(d.title, 'Купить х');
    assert.equal(apply(d, { type: 'title', title: 'Купить хлеб ' }).title, 'Купить хлеб ');
    assert.equal(draftToItem(apply(d, { type: 'title', title: 'Купить хлеб ' })).data.title, 'Купить хлеб');
  });

  test('название — одна строка: перевод строки из вставки становится пробелом', () => {
    assert.equal(titleInput('Ужин\nу родителей'), 'Ужин у родителей');
    assert.equal(titleInput('Ужин  \r\n\n  у родителей'), 'Ужин у родителей');
    assert.equal(titleInput('Ужин  у родителей'), 'Ужин  у родителей');
    assert.equal(apply(emptyDraft(s), { type: 'title', title: 'Йога\n' }).title, 'Йога ');
  });

  test('стёрли название у существующего дела — сохранить нельзя, остальное не тронуто', () => {
    const dinner = draftFromTask(DINNER, s);
    assert.equal(canSaveDraft(dinner), true);
    const cleared = apply(dinner, { type: 'title', title: '' });
    assert.equal(canSaveDraft(cleared), false);
    assert.deepEqual({ ...cleared, title: dinner.title }, dinner);
  });

  test('то же название — черновик тот же (окно не перерисовывается)', () => {
    const st: EditorState = { draft: draftFromTask(DINNER, s), ui: initialUi(draftFromTask(DINNER, s), CLOCK.today) };
    assert.equal(reduceEditor(st, { type: 'title', title: 'Ужин у родителей' }), st);
    assert.equal(reduceEditor(st, { type: 'note', note: st.draft.note }), st);
    // Правка названия не сворачивает раскрытую строку
    const open = reduceEditor(st, { type: 'toggle', field: 'when', today: CLOCK.today });
    assert.equal(reduceEditor(open, { type: 'title', title: 'Ужин' }).ui, open.ui);
  });

  test('описание как есть, пока печатают; одни пробелы — пусто', () => {
    const d = emptyDraft(s);
    assert.equal(noteValue(d), null);
    assert.equal(noteValue(apply(d, { type: 'note', note: '  \n' })), null);
    assert.equal(noteValue(apply(d, { type: 'note', note: 'Взять торт\n' })), 'Взять торт\n');
    assert.equal(draftToItem(apply(d, { type: 'title', title: 'Ужин' }, { type: 'note', note: ' Взять торт\n' })).data.note, 'Взять торт');
  });
});

describe('reduceDraft — именинник', () => {
  test('имя ведёт название «ДР <имя>», пока его не переписали; участник выбирается и снимается', () => {
    const bd = apply(emptyDraft(s, { date: '2026-10-06' }), { type: 'kind', kind: 'birthday' });
    let d = apply(bd, { type: 'celebrantName', name: 'Петя' });
    assert.deepEqual([d.title, d.celebrant], ['ДР Петя', { name: 'Петя' }]);
    d = apply(d, { type: 'celebrantPick', id: 'karina', name: 'Карина' });
    assert.deepEqual([d.title, d.celebrant], ['ДР Карина', { id: 'karina', name: 'Карина' }]);
    d = apply(d, { type: 'celebrantPick', id: 'karina', name: 'Карина' });
    assert.deepEqual([d.title, d.celebrant], ['', null]);
    d = apply(d, { type: 'title', title: 'Юбилей бабушки' }, { type: 'celebrantName', name: 'Бабушка' });
    assert.equal(d.title, 'Юбилей бабушки', 'своё название не трогаем');
    const item = draftToItem(d);
    assert.deepEqual(item.type === 'task' && item.data.celebrant, { name: 'Бабушка' });
    const other = draftToItem(apply(d, { type: 'kind', kind: 'important' }));
    assert.equal(other.type === 'task' && other.data.celebrant, null, 'не день рождения — без именинника');
  });
});

describe('seriesDiff (что спросить при сохранении раза серии)', () => {
  const base = draftFromTask(YOGA, s, '2026-10-10');
  test('ничего не меняли', () => assert.deepEqual(seriesDiff(base, base), { changed: false, rule: false, endOnly: false }));
  test('перенесли раз — правка без смены правила: можно «только этот раз»', () => {
    assert.deepEqual(seriesDiff({ ...base, time: '11:00' }, base), { changed: true, rule: false, endOnly: false });
  });
  test('поменяли правило повтора — «только этот раз» не предлагаем', () => {
    const d = { ...base, repeat: { ...base.repeat!, every: 2 } };
    assert.deepEqual(seriesDiff(d, base), { changed: true, rule: true, endOnly: false });
  });
  test('поменяли только конец серии — правка всей серии без вопроса', () => {
    const d = { ...base, repeat: { ...base.repeat!, until: '2026-11-30' } };
    assert.deepEqual(seriesDiff(d, base), { changed: true, rule: true, endOnly: true });
  });
});
