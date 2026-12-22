import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metrics } from '../ui/densityMetrics';
import { readUiScale, scaleFont, scaleRow, scaleSpace, UI_SCALES } from './uiScale';

test('шкала содержит все варианты по возрастанию', () => {
  assert.deepEqual([...UI_SCALES], [75, 80, 85, 90, 95, 100, 110]);
});

test('масштаб устройства: старые и неверные настройки безопасно возвращают 100%', () => {
  for (const bad of [undefined, null, 0, 800, '85', {}]) assert.equal(readUiScale(bad), 100);
  for (const s of UI_SCALES) assert.equal(readUiScale(s), s);
});
test('масштаб списка меняет плотность, сохраняя зоны нажатия и мелкие подписи', () => {
  assert.equal(scaleFont(15, 90), 13.5);
  assert.equal(scaleFont(9, 85), 9);
  assert.equal(scaleFont(9, 75), 9);
  assert.deepEqual(UI_SCALES.map(s => scaleFont(20, s)), [15, 16, 17, 18, 19, 20, 22]);
  assert.deepEqual(UI_SCALES.map(s => scaleRow(50, s)), [38, 40, 43, 45, 48, 50, 55]);
  assert.deepEqual(UI_SCALES.map(s => scaleRow(40, s)), [38, 38, 38, 38, 38, 40, 44]);
  assert.equal(scaleRow(30, 75), 30);
});
test('отступы уменьшаются до целых, на 100 и 110 геометрия не меняется', () => {
  assert.deepEqual(UI_SCALES.map(s => scaleSpace(16, s)), [12, 13, 14, 14, 15, 16, 16]);
  for (const s of UI_SCALES) {
    assert.equal(scaleSpace(0, s), 0);
    assert.equal(scaleSpace(1, s), 1);
  }
});

test('список растёт за счёт полей и панелей, кнопки не выходят за пределы навигации', () => {
  for (const scale of UI_SCALES) {
    const d = metrics(scale);
    assert.ok(d.navButton >= 44 && d.navButton <= d.nav);
    assert.ok(d.bottom > d.nav);
    assert.ok(d.contentTop > d.tabsTop + d.tab);
    assert.ok(d.noteTool >= 38 && d.notePanel >= d.noteTool * 2);
  }
  const base = metrics(100);
  assert.deepEqual([base.contentTop, base.bottom, base.noteTool + base.notePanel], [150, 69, 140]);
  for (const scale of [75, 80, 85, 90, 95] as const) {
    const d = metrics(scale);
    assert.ok(d.contentTop < base.contentTop && d.bottom < base.bottom);
    assert.ok(d.notePanel < base.notePanel);
  }
});
