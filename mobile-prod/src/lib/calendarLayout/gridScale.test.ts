import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitHourGrid, fullDayGrid, scheduleOffset } from './hourRange';
import { COLUMN, layoutWeekColumn, minuteToY, type ColumnBlock } from './dayColumn';
import { textRoom } from './textFit';

/** Края видимой части дела на заданной высоте от верха сетки. */
function span(block: ColumnBlock, y: number) {
  const band = block.bands.find(b => block.y + b.y0 <= y && y < block.y + b.y1);
  assert.ok(band, block.id + ' не виден на y=' + y);
  return [block.x + band.left, block.x + band.right];
}

test('полные сутки: всегда 0–24, базовый масштаб и заполнение высокого экрана', () => {
  for (const base of [52, 58]) {
    for (const scale of [100, 110]) {
      assert.deepEqual(fullDayGrid(480, base, scale), { h0: 0, hEnd: 24, hourPx: base });
    }
    assert.deepEqual(fullDayGrid(480, base, 75), { h0: 0, hEnd: 24, hourPx: base * 0.75 });
  }
  for (const available of [-30, 0, 622.5, 1400, 2400]) {
    for (const scale of [75, 100, 110]) {
      const grid = fullDayGrid(available, 52, scale);
      assert.deepEqual([grid.h0, grid.hEnd], [0, 24]);
      assert.ok(grid.hourPx >= 39 && grid.hourPx * 24 >= available - 1e-6);
    }
  }
});

test('начальная прокрутка: текущее время на трети окна, у краёв суток — до упора', () => {
  assert.equal(scheduleOffset(600, 1248, 700), 500);
  assert.equal(scheduleOffset(600, 1248, 700, 360), 500);
  // Начало и конец суток
  assert.equal(scheduleOffset(600, 1248, 0, 360), 0);
  assert.equal(scheduleOffset(600, 1248, 100), 0);
  assert.equal(scheduleOffset(600, 1248, 1248), 648);
  // Без текущего времени
  assert.equal(scheduleOffset(600, 1248), 0);
  assert.equal(scheduleOffset(600, 1248, undefined, 360), 360);
  assert.equal(scheduleOffset(600, 1248, undefined, 2000), 648);
  // Сетка ниже окна: прокручивать нечего
  assert.equal(scheduleOffset(600, 400, 300), 0);
  assert.equal(scheduleOffset(600, 400, undefined, 100), 0);
});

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
  for (const scale of [75, 80, 85, 90, 95, 100, 105, 110]) {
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
      if (end > 1200) {
        assert.deepEqual(span(a, a.y + 2), [1, 37]);
        for (const block of [b, c]) {
          const y = block.y + 2;
          assert.ok(span(a, y)[1] < span(block, y)[0]);
          assert.ok(block.textWidth > opts.colWidth / 2);
        }
        assert.deepEqual(span(a, a.y + a.h - 2), [1, 37]);
      }
      else assert.ok(a.y + a.h + 2 <= b.y + 1e-6);
      assert.ok(b.y + b.h + 2 <= c.y + 1e-6);
    }
  }
});

test('неделя: до полуночи, наложение внутри пересечения и вся ширина вне его', () => {
  const opts = { h0: 9, hEnd: 24, hourPx: 40, colWidth: 38, titleHeight: 9.5 };

  const [late, second] = layoutWeekColumn([{ id: 'late', start: 1140, end: 1440 }, { id: 'second', start: 1200, end: 1260 }], opts);
  assert.deepEqual([late.y, late.h, second.y, second.h], [401, 198, 441, 38]);
  assert.deepEqual(span(late, 420), [1, 37]);
  assert.deepEqual(span(late, 460), [1, 1 + COLUMN.STRIP]);
  assert.deepEqual(span(second, 460), [1 + COLUMN.STRIP + COLUMN.GAP, 37]);
  assert.deepEqual(span(late, 510), [1, 37]);
  assert.deepEqual(span(late, 598), [1, 37]);

  const chain = [{ id: 'a', start: 600, end: 720 }, { id: 'b', start: 660, end: 780 }, { id: 'c', start: 720, end: 840 }];
  const blocks = layoutWeekColumn(chain, opts);
  assert.deepEqual(blocks.map((b) => [b.id, b.y, b.h]), [['a', 41, 78], ['b', 81, 78], ['c', 121, 78]]);
  assert.deepEqual(span(blocks[0], 60), [1, 37]);
  assert.deepEqual(span(blocks[2], 180), [1, 37]);
  for (const [i, y] of [[0, 100], [1, 140]]) {
    const left = span(blocks[i], y);
    const right = span(blocks[i+1], y);
    assert.ok(left[1] < right[0] && right[1] - right[0] > 27);
  }

  const adjacent = layoutWeekColumn([{ id: 'a', start: 600, end: 660 }, { id: 'b', start: 660, end: 720 }], opts);
  assert.deepEqual(adjacent.map((b) => [b.x, b.w, b.h]), [[1, 36, 38], [1, 36, 38]]);

  const [plan, task] = layoutWeekColumn([{ id: 'task', start: 600, end: 720 }, { id: 'plan', start: 660, end: 780, plan: true }], opts);
  assert.deepEqual([plan.id, task.id], ['plan', 'task']);
  assert.ok(plan.x + plan.w < task.x);

  const many = layoutWeekColumn(Array.from({ length: 30 }, (_, i) => ({ id: String(i), start: 600, end: 720 })), opts);
  many.forEach((b, i) => {
    assert.ok(b.w > 0 && b.x + b.w <= 37 + 1e-6);
    for (const band of b.bands) {
      assert.ok(band.left >= 0 && band.right > band.left && band.right <= b.w + 0.001);
      if (!i) continue;
      const y = b.y + (band.y0 + band.y1) / 2;
      assert.ok(span(many[i - 1], y)[1] < span(b, y)[0]);
    }
  });
});

test('неделя: вложенные дела снова расширяются и у каждого остаётся место под заголовок', () => {
  for (const colWidth of [38, 48]) for (const hourPx of [39, 52, 57.5]) {
    const opts = { h0: 9, hEnd: 24, hourPx, colWidth, titleHeight: 10 };
    const blocks = layoutWeekColumn([
      {id:'outer', start:600, end:900}, {id:'mid', start:660, end:840},
      {id:'inner', start:720, end:750}, {id:'short', start:780, end:785},
    ], opts);
    const at = (i: number, minute: number) => span(blocks[i], minuteToY(minute, opts));
    assert.deepEqual(at(0, 610), [1, colWidth - 1]);
    assert.deepEqual(at(0, 870), [1, colWidth - 1]);
    assert.deepEqual(at(1, 690), at(1, 770));
    assert.ok(at(1, 690)[1] - at(1, 690)[0] > colWidth / 2);
    assert.ok(at(0, 730)[1] < at(1, 730)[0] && at(1, 730)[1] < at(2, 730)[0]);
    for (const b of blocks) assert.ok(textRoom(b.bands, b.textInsetTop, COLUMN.STRIP) >= 9.999, b.id);
  }
});
