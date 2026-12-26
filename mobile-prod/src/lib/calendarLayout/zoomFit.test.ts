/** Текст целыми строками, геометрия видов (что под пальцами), щипок между видами */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutDayColumn, layoutWeekColumn, minuteToY, type ColumnBlock } from './dayColumn';
import { fitRows, fitTextLines, linesOf, textRoom } from './textFit';
import { GRID, monthCellAt, monthLayout, weekColumnAt, yearLayout, yearMonthAt, type ViewFrame } from './viewGeometry';
import { ZOOM, zoomCommits, zoomDir, zoomEnterScale, zoomExitScale, zoomFollow, zoomNext, zoomProgress, zoomShift } from './zoom';

/** Внешние рамки могут пересекаться. Нажатия обрабатывают отдельные участки контура. */
function assertSeparate(blocks: readonly ColumnBlock[], colWidth: number) {
  const eps = 0.001;
  blocks.forEach((b, i) => {
    assert.ok(b.w > 0 && b.h >= 12 - eps && b.textWidth > 0, b.id);
    assert.ok(b.x >= 1 - eps && b.x + b.w <= colWidth - 1 + eps, b.id);
    assert.ok(b.textInsetLeft + b.textWidth <= b.w + eps, b.id);
    assert.ok(textRoom(b.bands, b.textInsetTop, 2) >= 12 - eps, 'Нет места под заголовок ' + b.id);
    for (const o of blocks.slice(i + 1)) {
      for (const a of b.bands) for (const c of o.bands) {
        const apart = b.x + a.right <= o.x + c.left + eps || o.x + c.right <= b.x + a.left + eps ||
          b.y + a.y1 <= o.y + c.y0 + eps || o.y + c.y1 <= b.y + a.y0 + eps;
        assert.ok(apart, `${b.id} × ${o.id}`);
      }
    }
  });
}

/** Дело недели: название 9.5, время и кто 8.5, зазор 1 */
const week = (title: number, time = 1, who = 1) => [
  { lineHeight: 9.5, lines: title },
  { lineHeight: 8.5, lines: time, gapBefore: 1 },
  { lineHeight: 8.5, lines: who, gapBefore: 1 },
];

describe('fitTextLines', () => {
  test('всё влезает — все строки, высота без лишнего', () => {
    assert.deepEqual(fitTextLines(40, week(1)), { height: 28.5, lines: [1, 1, 1] });
  });

  test('блок ниже одной строки — ничего не рисуется', () => {
    assert.deepEqual(fitTextLines(9, week(1)), { height: 0, lines: [0, 0, 0] });
    assert.deepEqual(fitTextLines(0, week(1)), { height: 0, lines: [0, 0, 0] });
    assert.deepEqual(fitTextLines(-3, week(1)), { height: 0, lines: [0, 0, 0] });
  });

  test('ровно строка названия — только она', () => {
    assert.deepEqual(fitTextLines(9.5, week(1)), { height: 9.5, lines: [1, 0, 0] });
  });

  test('время влезает только вместе с зазором', () => {
    assert.deepEqual(fitTextLines(18.9, week(1)), { height: 9.5, lines: [1, 0, 0] });
    assert.deepEqual(fitTextLines(19, week(1)), { height: 19, lines: [1, 1, 0] });
  });

  test('длинное название: целые строки, ниже ничего', () => {
    assert.deepEqual(fitTextLines(25, week(3)), { height: 19, lines: [2, 0, 0] });
  });

  test('перенесённое время: видна только целая первая строка', () => {
    assert.deepEqual(fitTextLines(20, week(1, 2)), { height: 19, lines: [1, 1, 0] });
  });

  test('пустой кусок пропускается вместе с зазором', () => {
    const day = [
      { lineHeight: 14, lines: 1 },
      { lineHeight: 13, lines: 0, gapBefore: 2 },
      { lineHeight: 11, lines: 1, gapBefore: 2 },
    ];
    assert.deepEqual(fitTextLines(27, day), { height: 27, lines: [1, 0, 1] });
  });

  test('дробная высота часа не теряет строку из-за округления', () => {
    assert.deepEqual(fitTextLines(28.499, week(1)), { height: 28.5, lines: [1, 1, 1] });
  });
});

describe('textRoom', () => {
  const bands = [
    { y0: 0, y1: 30, left: 0, right: 40 },
    { y0: 30, y1: 50, left: 0, right: 2 },
    { y0: 50, y1: 80, left: 0, right: 40 },
  ];

  test('до узкой полосы основы под гостем: ниже строку срезал бы верх гостя', () => {
    assert.equal(textRoom(bands, 3, 2), 27);
  });

  test('полосы подряд шире полосы основы — одно место', () => {
    assert.equal(textRoom([{ y0: 0, y1: 20, left: 0, right: 40 }, { y0: 20, y1: 45, left: 0, right: 20 }], 3, 2), 42);
  });

  test('текст в нижней полосе: от её начала до конца блока', () => {
    assert.equal(textRoom(bands, 53, 2), 27);
  });

  test('встреча с гостем в 10:15 (макет недели): текст только над гостем', () => {
    const hourPx = 40;
    const [base] = layoutDayColumn(
      [
        { id: 'a', start: 9 * 60, end: 15 * 60 },
        { id: 'b', start: 10 * 60 + 15, end: 13 * 60 + 45 },
      ],
      { colWidth: 45, hourPx, h0: 6, hEnd: 23 },
    );
    const room = textRoom(base.bands, base.textInsetTop, 2);
    // Гость с 10:15 — через 1¼ часа после начала: над ним место меньше 50px, а не весь блок (6 часов)
    assert.ok(room > 1.25 * hourPx - 8 && room < 1.25 * hourPx, String(room));
  });
});

describe('linesOf, fitRows', () => {
  test('строки по измеренной высоте', () => {
    assert.equal(linesOf(0, 9.5), 0);
    assert.equal(linesOf(9.5, 9.5), 1);
    assert.equal(linesOf(19.2, 9.5), 2);
    assert.equal(linesOf(5, 9.5), 1);
  });

  test('дела в ячейке месяца: 77 — пять, 64 — четыре строки по 9 с зазором 1', () => {
    assert.equal(fitRows(77 - 21, 9, 1, 5), 5);
    assert.equal(fitRows(64 - 21, 9, 1, 5), 4);
    assert.equal(fitRows(5, 9, 1, 5), 0);
  });
});

/** Стенд сверки: 390 × 844 без safe area, навигация снизу 98 */
const MOCK: ViewFrame = { width: 390, height: 844, top: 0, bottom: 98 };
/** iPhone 15: safe area 59 / 34 */
const PHONE: ViewFrame = { width: 393, height: 852, top: 59, bottom: 34 + 98 };
/** iPhone SE */
const SE: ViewFrame = { width: 375, height: 667, top: 20, bottom: 98 };

describe('geometry', () => {
  test('все семь дат в шапке, неделе и месяце соответствуют одной колонке', () => {
    for (const width of [320, 390]) {
      const frame = { ...MOCK, width, top: 22, height: width === 320 ? 640 : 844 };
      for (const weeks of [4, 5, 6]) {
        const { gridTop, rowH, panelTop, panelMax } = monthLayout(weeks, frame);
        assert.ok(panelMax >= 128);
        assert.ok(gridTop + rowH * weeks <= panelTop);
        for (let col = 0; col < 7; col++) {
          const x = GRID.left + (col + 0.5) * (width - GRID.left - GRID.right) / 7;
          assert.equal(weekColumnAt(x, width), col);
          assert.deepEqual(monthCellAt(x, gridTop + 12, weeks, frame), { col, row: 0 });
        }
      }
    }
  });

  test('три пересекающихся дела недели читаются отдельно и не сдвигают поздний ужин', () => {
    const events = [
      { id: 'call', start: 570, end: 630 }, { id: 'visit', start: 555, end: 630 },
      { id: 'parcel', start: 575, end: 600 }, { id: 'dinner', start: 1140, end: 1155 },
    ];
    const opts = { colWidth: 38, hourPx: 48, h0: 8, hEnd: 21 };
    const blocks = layoutWeekColumn(events, opts);
    assert.deepEqual(blocks.map((b) => b.id), ['visit', 'call', 'parcel', 'dinner']);
    for (const b of blocks) {
      const ev = events.find((e) => e.id === b.id)!;
      assert.equal(b.y, minuteToY(ev.start, opts) + 1, b.id);
    }
    assertSeparate(blocks, opts.colWidth);
    assert.equal(blocks[3].y, 11 * 48 + 1);
    assert.equal(blocks[3].w, 36);
    // Четверть часа — строка названия, а не целый час
    assert.equal(blocks[3].h, 12);
  });

  test('одинаковые и близкие начала недели не сдвигают ни друг друга, ни поздние дела', () => {
    const events = [
      { id: 'a', start: 600, end: 660 }, { id: 'b', start: 600, end: 630 },
      { id: 'c', start: 615, end: 645 }, { id: 'd', start: 660, end: 690 },
      { id: 'e', start: 690, end: 720 },
    ];
    const opts = { colWidth: 38, hourPx: 48, h0: 8, hEnd: 21 };
    const blocks = layoutWeekColumn(events, opts);
    assert.deepEqual(blocks.map((b) => b.id), ['a', 'b', 'c', 'd', 'e']);
    blocks.forEach((b, i) => assert.equal(b.y, minuteToY(events[i].start, opts) + 1, b.id));
    assertSeparate(blocks, opts.colWidth);
    // Обычные соседние дела — на всю ширину, с вертикальным зазором 2
    assert.equal(blocks[3].w, 36);
    assert.equal(blocks[4].w, 36);
    assert.ok(Math.abs(blocks[4].y - blocks[3].y - blocks[3].h - 2) < 1e-6);
  });

  test('высота дела недели — по длительности: час, полчаса, четверть; пять минут — одна строка', () => {
    const opts = { colWidth: 48, hourPx: 52, h0: 8, hEnd: 21, titleHeight: 9.5 };
    const h = (min: number) => layoutWeekColumn([{ id: 'a', start: 600, end: 600 + min }], opts)[0].h;
    assert.equal(h(60), 50);
    assert.equal(h(30), 24);
    assert.equal(h(15), 11);
    assert.equal(h(5), 9.5);
  });

  test('дело с подзадачами видно на всю длительность, вложенные стоят справа и не перекрывают его', () => {
    const opts = { colWidth: 48, hourPx: 52, h0: 8, hEnd: 21, titleHeight: 9.5 };
    const blocks = layoutWeekColumn([
      { id: 'plan', start: 600, end: 840, plan: true }, { id: 'a', start: 600, end: 630 },
      { id: 'b', start: 720, end: 750 }, { id: 'later', start: 900, end: 930 },
    ], opts);
    const by = new Map(blocks.map((b) => [b.id, b]));
    assert.equal(by.get('plan')!.h, 4 * 52 - 2);
    assert.equal(by.get('a')!.h, 24);
    assert.equal(by.get('b')!.h, 24);
    assert.ok(by.get('a')!.x >= by.get('plan')!.x + by.get('plan')!.w);
    assert.equal(by.get('b')!.x, by.get('a')!.x);
    // Дело вне плана — на всю ширину колонки
    assert.equal(by.get('later')!.w, 46);
    blocks.forEach((b, i) => blocks.slice(i + 1).forEach((o) =>
      assert.ok(b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y || o.y + o.h <= b.y, `${b.id} × ${o.id}`)));
  });

  test('неделя: колонка под пальцем, за краями — крайняя', () => {
    assert.equal(weekColumnAt(26 + 1, 390), 0);
    assert.equal(weekColumnAt(26 + 338 / 7 + 1, 390), 1);
    assert.equal(weekColumnAt(363, 390), 6);
    assert.equal(weekColumnAt(10, 390), 0);
    assert.equal(weekColumnAt(389, 390), 6);
  });

  test('месяц по макету: панель 562, строка 77 (5 недель) и 64 (6 недель)', () => {
    assert.deepEqual(monthLayout(5, MOCK), { gridTop: 166, rowH: 77, panelTop: 562, panelMax: 184 });
    assert.equal(monthLayout(6, MOCK).rowH, 64);
  });

  test('месяц на низком экране: панель дня поднимается над навигацией', () => {
    const l = monthLayout(5, SE);
    assert.equal(l.panelTop, 667 - 98 - 128);
    assert.equal(l.panelMax, 128);
    assert.ok(166 + 5 * l.rowH + 8 <= l.panelTop);
  });

  test('месяц на высоте 640 и 740: в панели две полные строки, наложений нет', () => {
    // Размеры панели дня при масштабе текста 110%
    const head = 26;
    const row = 51;
    for (const height of [640, 740]) {
      for (const weeks of [5, 6]) {
        const frame: ViewFrame = { width: 390, height, top: 22, bottom: 75 };
        const name = `${height}, недель: ${weeks}`;
        const { gridTop, rowH, panelTop, panelMax } = monthLayout(weeks, frame);
        const gridBottom = gridTop + weeks * rowH;
        assert.equal(Math.floor((panelMax - head) / row), 2, name);
        assert.ok(rowH > 0, name);
        assert.ok(gridBottom + 8 <= panelTop, name);
        assert.ok(panelTop + head + 2 * row <= height - frame.bottom, name);
        assert.ok(panelTop + panelMax <= height - frame.bottom, name);
        // Жесты считают по той же сетке: последняя неделя под пальцем, панель — уже не сетка
        assert.deepEqual(monthCellAt(195, gridBottom - 1, weeks, frame), { row: weeks - 1, col: 3 }, name);
        assert.equal(monthCellAt(195, panelTop, weeks, frame), null, name);
      }
    }
  });

  test('месяц: ячейка под пальцем, вне сетки по высоте — null', () => {
    assert.deepEqual(monthCellAt(16 + 1, 168, 5, MOCK), { row: 0, col: 0 });
    assert.deepEqual(monthCellAt(374, 167.5 + 77 * 2 + 5, 5, MOCK), { row: 2, col: 6 });
    assert.equal(monthCellAt(200, 158, 5, MOCK), null);
    assert.equal(monthCellAt(200, 600, 5, MOCK), null);
  });

  test('год по макету: строка 134, квадраты 12', () => {
    assert.deepEqual(yearLayout(MOCK), { gridTop: 190, rowH: 134, dayH: 12, gridH: 554 });
  });

  test('год на телефоне: все даты читаемы, на низком экране до декабря можно прокрутить', () => {
    const phone = yearLayout(PHONE);
    assert.ok(phone.gridTop + phone.gridH <= PHONE.height - PHONE.bottom);
    assert.equal(phone.dayH, 11);
    const small = yearLayout(SE);
    assert.equal(small.dayH, 10);
    const scroll = small.gridTop + small.gridH - (SE.height - SE.bottom);
    assert.ok(scroll > 0);
    assert.equal(yearMonthAt(SE.width - 30, SE.height - SE.bottom - 20, SE, scroll), 12);
  });

  test('год: месяц под пальцем', () => {
    assert.equal(yearMonthAt(20, 190, MOCK), 1);
    assert.equal(yearMonthAt(200, 190, MOCK), 2);
    assert.equal(yearMonthAt(380, 740, MOCK), 12);
    assert.equal(yearMonthAt(200, 100, MOCK), 2);
    assert.equal(yearMonthAt(200, 190 + 140, MOCK), 5);
    assert.equal(yearMonthAt(200, 190, MOCK, 140), 5);
  });
});

describe('zoom', () => {
  test('порядок видов и края', () => {
    assert.equal(zoomNext('week', 1), 'month');
    assert.equal(zoomNext('month', 1), 'year');
    assert.equal(zoomNext('year', 1), null);
    assert.equal(zoomNext('year', -1), 'month');
    assert.equal(zoomNext('month', -1), 'week');
    assert.equal(zoomNext('week', -1), 'day');
    assert.equal(zoomNext('day', -1), null);
    assert.equal(zoomNext('day', 1), 'week');
    assert.equal(zoomNext('week', 0), null);
  });

  test('направление: свели пальцы — крупнее, дрожание — нет', () => {
    assert.equal(zoomDir(0.9), 1);
    assert.equal(zoomDir(1.1), -1);
    assert.equal(zoomDir(0.99), 0);
    assert.equal(zoomDir(1.01), 0);
  });

  test('ход перехода: 0 в начале, 1 на полном масштабе, против направления — 0', () => {
    assert.equal(zoomProgress(1, 1), 0);
    assert.equal(zoomProgress(Math.exp(-ZOOM.full), 1), 1);
    assert.equal(zoomProgress(0.3, 1), 1);
    assert.ok(Math.abs(zoomProgress(Math.exp(ZOOM.full / 2), -1) - 0.5) < 1e-9);
    assert.equal(zoomProgress(1.2, 1), 0);
  });

  test('пороги как в старом приложении: 0.88 и 1.14', () => {
    assert.equal(zoomCommits(0.88, 0, 1), true);
    assert.equal(zoomCommits(0.9, 0, 1), false);
    assert.equal(zoomCommits(1.14, 0, -1), true);
    assert.equal(zoomCommits(1.12, 0, -1), false);
    assert.equal(zoomCommits(0.5, 0, 0), false);
  });

  test('резкий щипок переключает и до порога, движение назад — нет', () => {
    assert.equal(zoomCommits(0.93, -1, 1), true);
    assert.equal(zoomCommits(0.97, -1, 1), false);
    assert.equal(zoomCommits(1.07, 1.2, -1), true);
    assert.equal(zoomCommits(0.8, 1.5, 1), false);
  });

  test('масштаб под пальцами: до конца перехода, дальше стоит; без следующего вида — резинка', () => {
    assert.equal(zoomFollow(0.8, true), 0.8);
    assert.ok(Math.abs(zoomFollow(0.2, true) - Math.exp(-ZOOM.full)) < 1e-9);
    assert.ok(zoomFollow(2, false) < 1.15 && zoomFollow(2, false) > 1);
    assert.ok(Math.abs(zoomExitScale(1) - Math.exp(-ZOOM.full)) < 1e-9);
    assert.ok(zoomExitScale(-1) > 1);
  });

  test('новый вид проступает из e^(±0.2) к 1', () => {
    assert.ok(Math.abs(zoomEnterScale(0, 1) - Math.exp(0.2)) < 1e-9);
    assert.ok(Math.abs(zoomEnterScale(0, -1) - Math.exp(-0.2)) < 1e-9);
    assert.equal(zoomEnterScale(1, 1), 1);
    assert.equal(zoomEnterScale(2, -1), 1);
  });

  test('масштаб вокруг точки щипка: точка остаётся на месте', () => {
    const s = 0.7;
    const { x, y } = zoomShift(s, 100, 600, 390, 844);
    // RN масштабирует вокруг центра слоя: p → c + s·(p − c) + shift
    assert.ok(Math.abs(195 + s * (100 - 195) + x - 100) < 1e-9);
    assert.ok(Math.abs(422 + s * (600 - 422) + y - 600) < 1e-9);
  });
});
