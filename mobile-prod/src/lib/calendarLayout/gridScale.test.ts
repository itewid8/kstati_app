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
      assert.ok(Math.abs(a.h - Math.max(titleHeight, minuteToY(end, opts) - minuteToY(start, opts) - 2)) < 1e-6);
      if (end > 1200) assert.ok(a.x + a.w < b.x && a.x + a.w < c.x);
      else assert.ok(a.y + a.h + 2 <= b.y + 1e-6);
      assert.ok(b.y + b.h + 2 <= c.y + 1e-6);
    }
  }
});

test('неделя: полная длительность до полуночи, дорожки в цепочке и вся ширина у смежных', () => {
  const opts = { h0: 9, hEnd: 24, hourPx: 40, colWidth: 38, titleHeight: 9.5 };

  const [late, second] = layoutWeekColumn([{ id: 'late', start: 1140, end: 1440 }, { id: 'second', start: 1200, end: 1260 }], opts);
  assert.deepEqual([late.y, late.h, second.y, second.h], [401, 198, 441, 38]);
  assert.ok(late.x + late.w < second.x);

  const chain = [{ id: 'a', start: 600, end: 720 }, { id: 'b', start: 660, end: 780 }, { id: 'c', start: 720, end: 840 }];
  const blocks = layoutWeekColumn(chain, opts);
  assert.deepEqual(blocks.map((b) => [b.id, b.x, b.w, b.h]), [['a', 1, 17, 78], ['b', 20, 17, 78], ['c', 1, 17, 78]]);

  const adjacent = layoutWeekColumn([{ id: 'a', start: 600, end: 660 }, { id: 'b', start: 660, end: 720 }], opts);
  assert.deepEqual(adjacent.map((b) => [b.x, b.w, b.h]), [[1, 36, 38], [1, 36, 38]]);

  const [plan, task] = layoutWeekColumn([{ id: 'task', start: 600, end: 720 }, { id: 'plan', start: 660, end: 780, plan: true }], opts);
  assert.deepEqual([plan.id, task.id], ['plan', 'task']);
  assert.ok(plan.x + plan.w < task.x);

  const many = layoutWeekColumn(Array.from({ length: 30 }, (_, i) => ({ id: String(i), start: 600, end: 720 })), opts);
  many.forEach((b, i) => {
    assert.ok(b.w > 0 && b.x + b.w <= 37 + 1e-6);
    if (i) assert.ok(many[i - 1].x + many[i - 1].w < b.x);
  });
});
