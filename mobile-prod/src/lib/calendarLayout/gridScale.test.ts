import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitHourGrid } from './hourRange';
import { layoutWeekColumn, minuteToY } from './dayColumn';

test('компактная сетка уменьшает уже вписанный час и добавляет видимые часы', () => {
  const range = { h0: 9, hEnd: 15 };
  for (const base of [52, 58]) {
    for (const scale of [100, 110]) {
      assert.deepEqual(fitHourGrid(range, 480, base, scale), { ...range, hourPx: 80 });
    }
    assert.deepEqual(fitHourGrid(range, 480, base, 75), { h0: 8, hEnd: 16, hourPx: 60 });
    assert.deepEqual(fitHourGrid(range, 480, base, 80), { h0: 8, hEnd: 16, hourPx: 64 });
  }
});

test('сетка не выходит за сутки, сохраняет исходные часы и заполняет экран', () => {
  for (const h0 of [0, 1, 8, 20, 23]) {
    for (const hEnd of [h0 + 1, 24]) {
      for (const available of [-30, 0, 414, 622.5, 1400]) {
        for (const scale of [75, 80, 85, 90, 95, 100, 110]) {
          const grid = fitHourGrid({ h0, hEnd }, available, 52, scale);
          assert.ok(grid.h0 >= 0 && grid.h0 <= h0 && grid.hEnd >= hEnd && grid.hEnd <= 24);
          assert.ok(grid.hourPx >= 39 && (grid.hEnd - grid.h0) * grid.hourPx >= available - 1e-6);
        }
      }
    }
  }
});

test('неделя: повтор в 20:00 стоит на одной линии после длинных, смежных и коротких дел', () => {
  const repeat = { id: 'repeat', start: 1200, end: 1230 };
  for (const scale of [75, 80, 85, 90, 95, 100, 110]) {
    const grid = fitHourGrid({ h0: 5, hEnd: 24 }, 560, 52, scale);
    const titleHeight = scale === 100 ? 9.5 : Math.round(9.5 * scale / 100);
    const opts = { ...grid, titleHeight, colWidth: 38, minHeight: Math.round(50 * Math.min(1, scale / 100)) };
    const [single] = layoutWeekColumn([repeat], opts);
    assert.equal(single.y, minuteToY(1200, opts) + 1);
    for (const [start, end] of [[1140, 1290], [1140, 1440], [1140, 1200], [1170, 1200], [1185, 1200]]) {
      const [a, b, c] = layoutWeekColumn([repeat, { id: 'before', start, end }, { id: 'after', start: 1230, end: 1260 }], opts);
      assert.ok(a.h - a.textInsetTop >= titleHeight - 1e-6);
      assert.equal(b.y, single.y);
      assert.equal(c.y, minuteToY(1230, opts) + 1);
      assert.ok(a.y + a.h + 2 <= b.y + 1e-6 && b.y + b.h + 2 <= c.y + 1e-6);
    }
  }
});
