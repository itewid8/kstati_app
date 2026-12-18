/**
 * Геометрия зимнего оформления — чистые функции, перенесённые из макета «Зима в Кстати» один в один
 * (те же формулы и зёрна, поэтому сугробы, гирлянда и снег совпадают с макетом по пикселям).
 * Всё рисуется клетками 1.5 px; пути SVG собираются из прямоугольников.
 */
import { MOTIFS, type MotifName } from './motifs';

/** Детерминированный генератор (как в макете): одно зерно — один и тот же сугроб */
export function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export type PixelPart = { d: string; fill: string };
export type PixelArt = { w: number; h: number; parts: PixelPart[] };

/** Клетки рисунка в пути SVG по цветам; outline — обвести эти символы тёмной клеткой снаружи (как спрайт) */
export function pixels(rows: readonly string[], cell: number, colors: Readonly<Record<string, string>>, outline?: string): PixelArt {
  const h = rows.length;
  const w = rows[0].length;
  const g = rows.map((r) => ('.' + r + '.').split(''));
  g.unshift(Array(w + 2).fill('.'));
  g.push(Array(w + 2).fill('.'));
  if (outline) {
    for (let y = 0; y < g.length; y++) {
      for (let x = 0; x < g[y].length; x++) {
        if (!outline.includes(g[y][x])) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (g[y + dy] && g[y + dy][x + dx] === '.') g[y + dy][x + dx] = 'K';
        }
      }
    }
  }
  const by: Record<string, string> = {};
  g.forEach((row, y) =>
    row.forEach((ch, x) => {
      if (ch !== '.' && colors[ch]) by[ch] = (by[ch] || '') + 'M' + x * cell + ' ' + y * cell + 'h' + cell + 'v' + cell + 'h-' + cell + 'Z';
    }),
  );
  return { w: (w + 2) * cell, h: (h + 2) * cell, parts: Object.keys(by).map((k) => ({ d: by[k], fill: colors[k] })) };
}

export const motif = (name: MotifName): readonly string[] => MOTIFS[name];

export type SnowPaths = { fill: string; shade: string; edge: string };
/** Высота полосы снега над кнопкой и линия верхней рамки в ней */
export const CAP = { height: 26, line: 20, over: 3, cell: 1.5 } as const;

/**
 * Снег на кнопке: лежит сверху, шире кнопки на 3 px с каждой стороны, края свисают на углы, снизу короткие подтёки.
 * width — ширина кнопки; результат в координатах 0…width+6 × 0…26, верхняя рамка кнопки — на y = 20.
 */
export function cap(width: number, seed: number, cell: number = CAP.cell): SnowPaths & { vw: number } {
  const O = CAP.over;
  const W = width + 2 * O;
  const B = CAP.line;
  const r = rng(seed);
  const p = [r() * 6.3, r() * 6.3, r() * 6.3];
  const n = Math.round(W / cell);
  const q = (v: number) => Math.round(v / cell) * cell;
  const ramp = Math.min(16, W / 3);
  let fill = '';
  let shade = '';
  let edge = '';
  const rect = (x: number, y0: number, y1: number) => 'M' + x + ' ' + y0 + 'h' + cell + 'V' + y1 + 'h-' + cell + 'Z';
  for (let i = 0; i < n; i++) {
    const x = i * cell;
    const d = Math.min(x + cell / 2, W - x - cell / 2);
    let top: number;
    let bot: number;
    if (d < cell) {
      top = B;
      bot = B + 3;
    } else if (d < 2 * cell) {
      top = B - 1.5;
      bot = B + 4.5;
    } else if (d < 3 * cell) {
      top = B - 3;
      bot = B + 4.5;
    } else {
      const t = Math.min(1, (d - 3 * cell) / ramp);
      const env = Math.pow(Math.sin((t * Math.PI) / 2), 0.8);
      const v = 11 + 4.5 * Math.sin(x / 41 + p[0]) + 2.5 * Math.sin(x / 15 + p[1]) + 1.2 * Math.sin(x / 6 + p[2]);
      top = B - Math.max(4.5, Math.min(B - 1.5, q(4.5 + (v - 4.5) * env)));
      const s = Math.sin(x / 5.3 + p[1] * 2) + 0.6 * Math.sin(x / 2.1 + p[2]);
      bot = B + (s > 1.3 ? 4.5 : s > 0.8 ? 3 : 1.5);
    }
    fill += rect(x, top, bot);
    const st = Math.max(top + cell, B - q(Math.max(cell, (B - top) * 0.35)));
    if (bot - cell > st) shade += rect(x, st, bot - cell);
    edge += rect(x, top, top + cell) + rect(x, bot - cell, bot);
  }
  return { fill, shade, edge, vw: W };
}

/** Передний сугроб: стоит перед основанием снеговика или ёлки и закрывает его низ, к краям сходит на нет */
export function drift(w: number, dh: number, seed: number, cell: number = CAP.cell): SnowPaths & { w: number; h: number } {
  const r = rng(seed);
  const p = r() * 6.3;
  const n = Math.round(w / cell);
  const q = (v: number) => Math.round(v / cell) * cell;
  let fill = '';
  let shade = '';
  let edge = '';
  const rect = (x: number, y0: number, y1: number) => 'M' + x + ' ' + y0 + 'h' + cell + 'V' + y1 + 'h-' + cell + 'Z';
  for (let i = 0; i < n; i++) {
    const x = i * cell;
    const t = ((i + 0.5) * cell - w / 2) / (w / 2);
    const base = Math.pow(Math.max(0, Math.cos((t * Math.PI) / 2)), 0.55);
    const h = Math.max(cell, Math.min(dh, q(dh * base + 1.2 * Math.sin(x / 4 + p) * base)));
    const top = dh - h;
    fill += rect(x, top, dh);
    const st = top + cell + q(h * 0.45);
    if (dh > st) shade += rect(x, st, dh);
    edge += rect(x, top, top + cell);
  }
  return { fill, shade, edge, w: n * cell, h: dh };
}

export type Sunk = { o: PixelArt & { t: number }; d: SnowPaths & { w: number; h: number; t: number } };

/**
 * Посадить снеговика или ёлку в сугроб: низ уходит под линию рамки (t — от верхней кромки рамки),
 * спереди — свой сугроб на долю frac высоты; lip — насколько сугроб спускается ниже рамки.
 */
export function sink(o: PixelArt, frac: number, lip: number, seed: number, pad = 14): Sunk {
  const dh = Math.round((o.h * frac) / 1.5) * 1.5 + lip;
  const d = drift(o.w + pad, dh, seed);
  return { o: { ...o, t: 1.5 - o.h }, d: { ...d, t: lip - dh } };
}

export type Bulb = { x: number; y: number; color: string; delay: number };
export type GarlandPath = { a: string; bulbs: Bulb[]; hooks: number[] };

export const LAMPS = ['#E0281E', '#F2B705', '#2FA36B', '#3B7BE0'] as const;

/** Гирлянда, подвешенная к углам кнопок: провод крепится ровно к нижней кромке в каждой точке xs */
export function garlandAt(xs: readonly number[], per: readonly number[], colors: readonly string[] = LAMPS): GarlandPath {
  const A: string[] = [];
  const bulbs: Bulb[] = [];
  const Y = 4;
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    const span = x1 - x0;
    const cy = Y + Math.min(22, span * 0.3);
    A.push((i ? 'L' : 'M') + x0 + ' ' + Y + 'Q' + (x0 + x1) / 2 + ' ' + cy + ' ' + x1 + ' ' + Y);
    for (let k = 0; k < per[i]; k++) {
      const t = (k + 1) / (per[i] + 1);
      const y = (1 - t) * (1 - t) * Y + 2 * t * (1 - t) * cy + t * t * Y;
      const n = bulbs.length;
      bulbs.push({ x: x0 + span * t - 3, y: y + 1, color: colors[n % colors.length], delay: (n * 0.61) % 3 });
    }
  }
  const last = xs[xs.length - 1] ?? 0;
  return { a: A.join(''), bulbs, hooks: xs.map((x) => Math.min(last - 3, Math.max(0, x - 1.5))) };
}

/** Гирлянда провисами (компьютер, под выбором группы): sags провисов по perSag лампочек */
export function garlandSags(width: number, sags: number, perSag: number, colors: readonly string[] = LAMPS): GarlandPath {
  const s = width / sags;
  const A: string[] = [];
  const bulbs: Bulb[] = [];
  for (let i = 0; i < sags; i++) {
    const x0 = i * s;
    A.push((i ? 'L' : 'M') + x0.toFixed(1) + ' 2Q' + (x0 + s / 2).toFixed(1) + ' 26 ' + (x0 + s).toFixed(1) + ' 2');
    for (let k = 0; k < perSag; k++) {
      const t = (k + 1) / (perSag + 1);
      const y = (1 - t) * (1 - t) * 2 + 2 * t * (1 - t) * 26 + t * t * 2;
      const n = bulbs.length;
      bulbs.push({ x: x0 + s * t - 3, y: y + 2, color: colors[n % colors.length], delay: (n * 0.61) % 3 });
    }
  }
  return { a: A.join(''), bulbs, hooks: [] };
}

export type Flake = { left: number; top: number; size: number; op: number; dur: number; delay: number };

/** Падающий снег (как в макете): телефон — 45 снежинок 7–13 px, компьютер — 70 квадратиков 3–6 px */
export function flakes(count: number, sizes: readonly number[], dark: boolean, seed: number): Flake[] {
  const r = rng(seed);
  return Array.from({ length: count }, () => ({
    left: +(r() * 100).toFixed(1),
    top: +(r() * 100).toFixed(1),
    size: sizes[Math.floor(r() * sizes.length)],
    op: dark ? 0.55 + r() * 0.3 : 0.95,
    dur: +(20 + r() * 20).toFixed(1),
    delay: +(-r() * 40).toFixed(1),
  }));
}
