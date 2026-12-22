import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjacentMonth, monthDrop, slotTime } from './touch';
import { monthLayout } from './viewGeometry';

test('Тап в свободном слоте учитывает начало сетки и масштаб, округляет до четверти часа', () => {
  for (const hour of [39, 52, 72, 96]) {
    assert.equal(slotTime(1.5 * hour, 17, hour), '18:30');
    assert.equal(slotTime(7 * hour / 60, 8, hour), '08:00');
    assert.equal(slotTime(8 * hour / 60, 8, hour), '08:15');
    assert.equal(slotTime(-1, 0, hour), '00:00');
    assert.equal(slotTime(hour - 1, 23, hour), '23:45');
  }
});

test('Перелистывание месяца с последнего числа не пропускает короткий месяц', () => {
  assert.equal(adjacentMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(adjacentMonth('2026-01-02', -1), '2025-12-01');
  assert.equal(adjacentMonth('2028-03-31', -1), '2028-02-01');
});

test('Перенос в месяце попадает в дату под пальцем, вне сетки отменяется', () => {
  for (const frame of [{ width: 320, height: 640, top: 0, bottom: 60 }, { width: 390, height: 844, top: 45, bottom: 94 }]) {
    const { gridTop, rowH } = monthLayout(5, frame);
    const drop = (x: number, y: number) => monthDrop('2026-12-23', x, y, frame);
    assert.equal(drop(0, gridTop - 1), null);
    assert.equal(drop(0, gridTop), '2026-11-30');
    assert.equal(drop(frame.width / 2, gridTop + rowH * 3.5), '2026-12-24');
    assert.equal(drop(frame.width, gridTop + rowH * 5 - 1), '2027-01-03');
    assert.equal(drop(50, gridTop + rowH * 5), null);
    const six = monthLayout(6, frame);
    assert.equal(monthDrop('2026-11-01', 0, six.gridTop + 5.5 * six.rowH, frame), '2026-11-30');
  }
});
