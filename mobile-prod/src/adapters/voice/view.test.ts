import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { VoiceTaskItem } from './view';
import { CLOCK, snapshot } from '../common/fixture';
import { mmss, sheetHeader, spendNote } from './header';
import { QUOTA_DETAIL, problemSheet, quotaText } from './problem';
import { reviewTasks, voiceGroup, voiceView, type VoiceCard } from './view';

const s = snapshot();
const item = (title: string, date: string | null = '2026-10-10'): VoiceTaskItem => ({ key: title, type: 'task', data: { title, date, time: null } });
const kind = (card: VoiceCard) => voiceView(card, s, CLOCK)?.kind ?? null;

describe('voiceView — что рисует VoiceHost, а что старый CardSheet', () => {
  test('единое подтверждение для новых дел голосом, включая несколько и дубли', () => {
    assert.equal(kind({ source: 'voice', transcript: 'т', items: [item('Ужин')], editing: false }), 'tasks');
    assert.equal(kind({ source: 'voice', transcript: 'т', items: [item('Ужин'), item('Кино')], editing: false }), 'tasks');
    assert.equal(kind({ source: 'voice', transcript: 'т', items: [item('Ужин')], editing: true }), null);
    assert.equal(kind({ source: 'manual', items: [item('Ужин')], editing: false }), null);
    // «Подарок Лене» на пн 05 уже есть
    assert.equal(kind({ source: 'voice', transcript: 'т', items: [item('Подарок Лене', '2026-10-05')], editing: false }), 'tasks');
  });

  test('контекст голоса и видимость при открытых всех группах', () => {
    const g = { ...s.groups[0]!, memberIds: [s.me.id], selectOnly: [] };
    const all = { ...s, groups: ['a','b'].map(id => ({ ...g, id })), currentGroupId: '@me' };
    assert.equal(voiceGroup(all), 'a');
    assert.equal(voiceGroup({ ...all, currentGroupId: 'b' }), 'b');
    assert.equal(voiceGroup({ ...all, currentGroupId: 'lost' }), null);
    const one = item('Тренировка');
    const [row] = reviewTasks([one], all, 'a');
    assert.deepEqual(row!.visible, ['a']);
    assert.deepEqual(row!.item.data.share, { a: true, b: false });
    assert.deepEqual(reviewTasks([one], { ...all, currentGroupId: 'b' }, 'b')[0]!.visible, ['b']);
    assert.equal(one.data.share, undefined);
    const solo = { ...all, groups: [] };
    assert.equal(voiceGroup(solo), '@me');
    assert.equal(reviewTasks([one], solo, '@me')[0]!.item.data.only, true);
  });

  test('подзадача с планом идёт в редактор, без него даёт ошибку, дубль требует выбора', () => {
    const plan = s.tasks.find(t => t.id === 'dent')!;
    const child = item('Забрать справку');
    child.data.parentId = plan.id;
    const card = { source: 'voice' as const, transcript: 'т', items: [child], editing: false };
    assert.equal(kind(card), 'create');
    assert.equal(voiceView(card, { ...s, tasks: [] }, CLOCK)?.kind, 'problem');
    const copy = { ...plan, ...child.data, id: 'step', doneAt: null };
    assert.equal(voiceView(card, { ...s, tasks: [plan,copy] }, CLOCK)?.kind, 'tasks');
  });

  test('дубли в пакете и календаре учитывают время, план и статус', () => {
    const one = item('Купить мёд');
    const copy = item('купить  мед!');
    const base = { ...s.tasks[0]!, ...one.data, groupId: 'a', doneAt: null, parentId: null };
    const set = { ...s, tasks: [base] };
    const later = { ...one, data: { ...one.data, time: '10:00' } };
    assert.deepEqual(reviewTasks([copy,later,later], set, 'a').map(r => r.duplicate), [true,false,true]);
    assert.equal(reviewTasks([one], { ...set, tasks: [{...base, doneAt: CLOCK.nowIso}] }, 'a')[0]!.duplicate, false);
    const child = { ...copy, data: { ...copy.data, parentId: base.id } };
    const [step] = reviewTasks([child], { ...set, tasks: [{ ...base, only: true }] }, 'a');
    assert.equal(step!.duplicate, false);
    assert.deepEqual(step!.visible, []);
  });

  test('одна правка — удаление или перенос; пропавшая запись и несколько правок — CardSheet', () => {
    const base = { key: 'c', type: 'task' as const, candidates: ['dent'], chosen: 'dent' };
    assert.equal(kind({ source: 'voice', transcript: 'т', changes: [{ ...base, action: 'delete' }] }), 'delete');
    assert.equal(kind({ source: 'voice', transcript: 'т', changes: [{ ...base, action: 'update', patch: { time: '11:00' } }] }), 'move');
    assert.equal(kind({ source: 'voice', transcript: 'т', changes: [{ ...base, action: 'delete', chosen: 'gone' }] }), 'problem');
    const originalTask = { ...s.tasks.find(t => t.id === 'dent')!, time: '16:00' };
    assert.equal(kind({ source: 'voice', transcript: 'т', originalTask, changes: [{ ...base, action: 'delete' }] }), 'problem');
    assert.equal(kind({ source: 'voice', transcript: 'т', changes: [{ ...base, action: 'delete', occ: CLOCK.today }] }), 'problem');
    assert.equal(kind({ source: 'voice', transcript: 'т', changes: [{ ...base, action: 'delete' }, { ...base, key: 'd', action: 'mark' }] }), null);
  });

  test('ответ о планах и ошибки — всегда VoiceHost', () => {
    const plans = { title: 'т', groupNames: [], sections: [], from: '2026-10-05', to: '2026-10-05', singleDay: true };
    assert.equal(kind({ source: 'voice', transcript: 'т', plans }), 'agenda');
    assert.equal(kind({ source: 'voice', transcript: '', problem: 'silence' }), 'problem');
  });
});

describe('окно ошибки', () => {
  test('только причина; лимит — без «ещё раз»; микрофон — настройки', () => {
    assert.deepEqual(problemSheet({ transcript: '', problem: 'silence' }), { phrase: '', text: 'Не расслышал', action: 'retry' });
    assert.deepEqual(problemSheet({ transcript: 'позвони Маше', problem: 'unknownPerson', person: 'Маше' }), {
      phrase: 'позвони Маше',
      text: 'Не нашёл человека «Маше»',
      action: 'retry',
    });
    assert.equal(problemSheet({ transcript: '', problem: 'offline' }).text, 'Нет связи');
    assert.equal(problemSheet({ transcript: '', problem: 'micDenied' }).action, 'settings');
    const limit = problemSheet({ transcript: '', problem: 'info', query: quotaText({ limit: 30, used: 30 }), detail: QUOTA_DETAIL });
    assert.deepEqual(limit, { phrase: '', text: 'Лимит на сегодня: 30 из 30', action: null });
    assert.equal(quotaText(null, ''), 'Лимит на сегодня исчерпан');
  });

  test('не понял, не нашёл, нет связи — «ДОБАВИТЬ» со сказанным; лимит и тишина — без', () => {
    assert.deepEqual(problemSheet({ transcript: 'купить хлеб', problem: 'notUnderstood' }).add, { prompt: 'Добавить как…', title: 'Купить хлеб' });
    assert.deepEqual(problemSheet({ transcript: 'отметь молоко', problem: 'notFound', query: 'молоко' }).add, {
      prompt: 'Добавить вручную',
      title: 'Молоко',
    });
    assert.equal(problemSheet({ transcript: 'кино в субботу', problem: 'offline' }).add?.title, 'Кино в субботу');
    assert.equal(problemSheet({ transcript: '', problem: 'silence' }).add, undefined);
    assert.equal(problemSheet({ transcript: '', problem: 'info', query: 'Лимит', detail: QUOTA_DETAIL }).add, undefined);
  });
});

describe('шапка', () => {
  test('длительность и ярлык', () => {
    assert.equal(mmss(4200), '00:04');
    assert.equal(mmss(75_000), '01:15');
    assert.deepEqual(sheetHeader([1, 2], 3000, 'Удалить'), { duration: '00:03', levels: [1, 2], badge: 'Удалить' });
    assert.deepEqual(sheetHeader([], 0, undefined, true), { duration: '00:00', levels: [], live: true });
    assert.equal(spendNote({ tokens: 1840, rub: 0.372 }), '1 840 ток · 0,37 ₽');
    assert.equal(spendNote({ tokens: 87, rub: 0, charged: false, left: 30, limit: 30 }), 'Без списания · 87 ток.\nИспользовано 0 из 30 · Осталось 30');
    assert.equal(spendNote({ tokens: 87, rub: 0, charged: true, left: 0, limit: 100 }), '1 команда · 87 ток.\nИспользовано 100 из 100 · Осталось 0');
    assert.equal(spendNote({ tokens: 0, rub: 0 }), '0 ток · 0 ₽');
  });
});
