import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiScale, scaleFont, scaleRow, UI_SCALES } from './uiScale';

test('масштаб устройства: старые и неверные настройки безопасно возвращают 100%', () => {
  for (const bad of [undefined, null, 0, 800, '85', {}]) assert.equal(readUiScale(bad), 100);
  for (const s of UI_SCALES) assert.equal(readUiScale(s), s);
});
test('масштаб списка меняет плотность, сохраняя зоны нажатия и мелкие подписи', () => {
  assert.equal(scaleFont(15, 90), 13.5);
  assert.equal(scaleFont(9, 85), 9);
  assert.deepEqual(UI_SCALES.map(s => scaleRow(50, s)), [44, 45, 48, 50, 55]);
  assert.equal(scaleRow(40, 85), 40);
});
