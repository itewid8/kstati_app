import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { endLabel, orderSpecs, remindLabel, remindSummary, remindWhen, repeatText, subtaskMeta, untilLabel } from './labels';

describe('напоминания', () => {
  test('короткие подписи (C-EditRemind)', () => {
    assert.deepEqual(
      ['m15', 'm30', 'm60', 'm90', 'm0', 'd0@09:00', 'd0@14:00', 'd1@20:00', 'd2@18:00', 'd7@20:00', 'M1@20:00'].map(remindLabel),
      [
        'За 15 мин',
        'За 30 мин',
        'За 1 ч',
        'За 1 ч 30 мин',
        'В начале',
        'Утром в 9:00',
        'Днём в 14:00',
        'Накануне в 20:00',
        'За 2 дня в 18:00',
        'За неделю в 20:00',
        'За месяц в 20:00',
      ],
    );
  });

  test('порядок — ближе к началу выше; сводка без неприменимых', () => {
    assert.deepEqual(orderSpecs(['d1@20:00', 'm120', 'm120']), ['m120', 'd1@20:00']);
    assert.equal(remindSummary(['d1@20:00', 'm120'], '19:00'), 'За 2 ч · Накануне в 20:00');
    assert.equal(remindSummary(['m60'], null), null);
    assert.equal(remindSummary([], '19:00'), null);
  });

  test('когда придёт', () => {
    assert.equal(remindWhen('m120', '2026-10-10', '19:00'), 'сб 10 окт, 17:00');
    assert.equal(remindWhen('d1@20:00', '2026-10-10', '19:00'), 'пт 9 окт, 20:00');
    assert.equal(remindWhen('m60', '2026-10-10', null), '—');
    assert.equal(remindWhen('d1@20:00', null, null), '—');
  });
});

describe('повтор', () => {
  test('строка «ПОВТОР»', () => {
    assert.equal(repeatText({ freq: 'week', every: 1, weekdays: [6], until: '2026-12-31' }, '2026-10-10'), 'Каждую неделю: сб · до 31 дек');
    assert.equal(repeatText({ freq: 'week', every: 1, weekdays: [6], until: '2027-03-01' }, '2026-10-10'), 'Каждую неделю: сб · до 1 мар 2027');
    assert.equal(repeatText({ freq: 'day', every: 1, count: 3 }, '2026-10-10'), 'Каждый день · 3 раза');
    assert.equal(repeatText({ freq: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] }, '2026-10-10'), 'По будням');
    assert.equal(untilLabel('2026-12-31'), '31 дек 2026');
  });
});

describe('конец и подзадачи', () => {
  test('строка «КОНЕЦ»', () => {
    assert.equal(endLabel({ date: '2026-10-10', endDate: null, endTime: '11:30' }), '11:30');
    assert.equal(endLabel({ date: '2026-10-10', endDate: '2026-10-11', endTime: '01:00' }), 'Вс 11 окт · 01:00');
    assert.equal(endLabel({ date: '2026-10-10', endDate: '2026-10-12', endTime: null }), 'Пн 12 окт');
    assert.equal(endLabel({ date: '2026-10-10', endDate: null, endTime: null }), null);
  });

  test('подзадача', () => {
    assert.equal(subtaskMeta({ date: '2026-10-08', time: '09:00', endDate: null, endTime: '15:00' }, false), 'Чт 8 окт · 09:00–15:00');
    assert.equal(subtaskMeta({ date: '2026-10-10', time: null, endDate: null, endTime: null }, true), 'Сб 10 окт · вне дат плана');
    assert.equal(subtaskMeta({ date: null, time: null, endDate: null, endTime: null }, false), 'Без даты');
  });
});
