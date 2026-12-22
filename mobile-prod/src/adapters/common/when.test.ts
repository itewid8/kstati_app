import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { dateOfStamp, dayMonth, dayMonthShort, dayShort, periodLabel, rangeDays, timeOfStamp, timeSpan, whenLabel } from './when';

describe('дни', () => {
  test('dayShort, dayMonth, dayMonthShort', () => {
    assert.equal(dayShort('2026-10-05'), 'Пн 05');
    assert.equal(dayShort('2026-10-11'), 'Вс 11');
    assert.equal(dayMonth('2026-10-10'), 'Сб 10 окт');
    assert.equal(dayMonth('2026-10-07'), 'Ср 7 окт');
    assert.equal(dayMonthShort('2026-09-28'), '28 сен');
  });

  test('whenLabel', () => {
    assert.equal(whenLabel('2026-10-10', '19:00'), 'Сб 10 окт · 19:00');
    assert.equal(whenLabel('2026-10-10', null), 'Сб 10 окт');
    assert.equal(whenLabel(null, null), 'Без даты');
    assert.equal(whenLabel(null, '10:00'), 'Без даты');
  });

  test('rangeDays: план «7—9», раздел списка «07—11», ответ ассистента «05—11 ОКТ»', () => {
    assert.equal(rangeDays('2026-10-07', '2026-10-09'), '7—9');
    assert.equal(rangeDays('2026-10-07', '2026-10-11', { pad: true }), '07—11');
    assert.equal(rangeDays('2026-10-05', '2026-10-11', { pad: true, month: true }), '05—11 окт');
    assert.equal(rangeDays('2026-10-07', '2026-10-07'), '7');
    assert.equal(rangeDays('2026-09-28', '2026-10-04'), '28 сен—4 окт');
  });
});

describe('periodLabel', () => {
  test('многодневное — C-EditPlan', () => {
    assert.equal(
      periodLabel({ date: '2026-10-07', time: '07:00', endDate: '2026-10-09', endTime: '15:00' }),
      'Ср 7 окт 07:00 → Пт 9 окт 15:00',
    );
    assert.equal(periodLabel({ date: '2026-10-07', time: null, endDate: '2026-10-09', endTime: null }), 'Ср 7 окт → Пт 9 окт');
  });

  test('в один день и без даты', () => {
    assert.equal(periodLabel({ date: '2026-10-10', time: '10:00', endDate: null, endTime: '11:30' }), 'Сб 10 окт · 10:00–11:30');
    assert.equal(periodLabel({ date: '2026-10-10', time: '10:00', endDate: null, endTime: null }), 'Сб 10 окт · 10:00');
    assert.equal(periodLabel({ date: '2026-10-10', time: null, endDate: '2026-10-10', endTime: null }), 'Сб 10 окт');
    assert.equal(periodLabel({ date: null, time: null, endDate: null, endTime: null }), 'Без даты');
  });

  test('timeSpan', () => {
    assert.equal(timeSpan('19:00', '20:00'), '19:00–20:00');
    assert.equal(timeSpan('19:00', '18:00'), '19:00');
    assert.equal(timeSpan(null, '18:00'), '');
  });
});

describe('моменты времени (TZ=Europe/Moscow в scripts/test.sh)', () => {
  test('местная дата и время', () => {
    assert.equal(dateOfStamp('2026-10-04T21:30:00.000Z'), '2026-10-05');
    assert.equal(timeOfStamp('2026-10-05T14:52:00.000Z'), '17:52');
  });
});
