import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metrics } from '../ui/densityMetrics';
import { navEdges, palettes, radius, size, space } from '../ui/tokens';
import { readUiScale, scaleCalendarFont, scaleFont, scaleRow, scaleSpace, UI_SCALES } from './uiScale';

test('шкала содержит все варианты по возрастанию', () => {
  assert.deepEqual([...UI_SCALES], [75, 80, 85, 90, 95, 100, 105, 110]);
});

test('масштаб устройства: старые и неверные настройки безопасно возвращают 100%', () => {
  for (const bad of [undefined, null, 0, 800, '85', {}]) assert.equal(readUiScale(bad), 100);
  for (const s of UI_SCALES) assert.equal(readUiScale(s), s);
});
test('масштаб списка меняет плотность, сохраняя зоны нажатия и мелкие подписи', () => {
  assert.equal(scaleFont(15, 90), 13.5);
  assert.equal(scaleFont(9, 85), 9);
  assert.equal(scaleFont(9, 75), 9);
  assert.deepEqual(UI_SCALES.map(s => scaleFont(20, s)), [15, 16, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual(UI_SCALES.map(s => scaleRow(50, s)), [38, 40, 43, 45, 48, 50, 53, 55]);
  assert.deepEqual(UI_SCALES.map(s => scaleRow(40, s)), [38, 38, 38, 38, 38, 40, 42, 44]);
  assert.equal(scaleRow(30, 75), 30);
});
test('подписи календаря меняют кегль на каждом шаге шкалы', () => {
  const expected: [number, number[]][] = [
    [6.5, [4.9, 5.2, 5.5, 5.9, 6.2, 6.5, 6.8, 7.2]],
    [9.5, [7.1, 7.6, 8.1, 8.6, 9, 9.5, 10, 10.5]],
    [10, [7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11]],
    [11, [8.3, 8.8, 9.4, 9.9, 10.5, 11, 11.6, 12.1]],
    [12, [9, 9.6, 10.2, 10.8, 11.4, 12, 12.6, 13.2]],
  ];
  for (const [px, sizes] of expected) {
    const actual = UI_SCALES.map(s => scaleCalendarFont(px, s));
    assert.deepEqual(actual, sizes);
    for (let i = 1; i < actual.length; i++) {
      assert.ok(actual[i]! > actual[i - 1]!, `кегль ${px} не изменился на ${UI_SCALES[i]}%`);
    }
  }
});

test('календарь на 100% возвращает исходное значение, порог scaleFont сохраняется', () => {
  assert.equal(scaleCalendarFont(12.25, 100), 12.25);
  assert.equal(scaleFont(12.25, 100), 12.3);
  assert.equal(scaleFont(6.5, 75), 6.5);
  assert.equal(scaleFont(11, 75), 10);
  assert.equal(scaleFont(12, 80), 10);
});

test('отступы уменьшаются до целых, на 100, 105 и 110 геометрия не меняется', () => {
  assert.deepEqual(UI_SCALES.map(s => scaleSpace(16, s)), [12, 13, 14, 14, 15, 16, 16, 16]);
  for (const s of UI_SCALES) {
    assert.equal(scaleSpace(0, s), 0);
    assert.equal(scaleSpace(1, s), 1);
  }
});

test('общие панели сохраняют поля, индикаторы различимы в обеих темах', () => {
  assert.deepEqual(navEdges, { left: space.side, right: space.side });
  assert.equal(size.topBarHeight, size.iconButton);
  assert.equal(radius.control, 8);
  assert.equal(radius.section, radius.control);
  for (const palette of Object.values(palettes)) {
    assert.equal(palette.border, 'transparent');
    assert.ok(![palette.border, palette.bg, palette.panel].includes(palette.hairStrong));
  }
});

test('список растёт за счёт полей и панелей, кнопки не выходят за пределы навигации', () => {
  for (const scale of UI_SCALES) {
    const d = metrics(scale);
    assert.ok(d.nav - 2 * size.border >= size.touchComfort);
    assert.ok(d.listTop > d.listTabs + d.tab);
    assert.ok(d.bottom > d.nav);
    assert.ok(d.contentTop > d.tabsTop + d.tab);
    assert.ok(d.noteTool >= 38 && d.notePanel >= d.noteTool * 2);
  }
  const base = metrics(100);
  assert.deepEqual([base.contentTop, base.bottom, base.noteTool + base.notePanel], [150, 82, 132]);
  for (const scale of [75, 80, 85, 90, 95] as const) {
    const d = metrics(scale);
    assert.ok(d.contentTop < base.contentTop && d.bottom < base.bottom);
    assert.ok(d.notePanel < base.notePanel);
  }
});
