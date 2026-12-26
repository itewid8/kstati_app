/**
 * Видимые часы сетки (C-Week, C-Day): на час раньше самого раннего начала и на час позже самого позднего конца,
 * с учётом текущего времени, в пределах 0…24.
 *   h0   = max(0,  min(⌊начало⌋, ⌊сейчас⌋) − 1)
 *   hEnd = min(24, max(⌈конец⌉, ⌈сейчас⌉) + 1)
 * Нет ни дел, ни «сейчас» — EMPTY_RANGE. Нет дел, но есть «сейчас» — EMPTY_RANGE, расширенный до сейчас ± 1 ч.
 */
import type { DayMinute } from './types';

export interface HourRange {
  readonly h0: number;
  readonly hEnd: number;
}

export const EMPTY_RANGE: HourRange = { h0: 8, hEnd: 22 };

/**
 * events — дела в сетке (минуты от полуночи; для недели — все дни сразу).
 * now — минуты от полуночи, только если сегодняшний день виден.
 */
export function hourRange(events: readonly { readonly start: DayMinute; readonly end: DayMinute }[], now?: DayMinute): HourRange {
  const starts = events.map((e) => Math.floor(e.start / 60));
  const ends = events.map((e) => Math.ceil(Math.max(e.end, e.start) / 60));
  if (!events.length) {
    starts.push(EMPTY_RANGE.h0 + 1);
    ends.push(EMPTY_RANGE.hEnd - 1);
  }
  if (now !== undefined) {
    starts.push(Math.floor(now / 60));
    ends.push(Math.ceil(now / 60));
  }
  return {
    h0: Math.max(0, Math.min(...starts) - 1),
    hEnd: Math.min(24, Math.max(...ends) + 1),
  };
}

/**
 * С какой минуты открывать сетку, если в ней есть хвост ночного дела со вчера: на час раньше первого дела самого дня,
 * иначе утро оказалось бы под семью часами хвоста. Хвоста нет или кроме него ничего нет — undefined, открываем сверху.
 */
export function morningStart(events: readonly { readonly start: DayMinute; readonly fromPrevDay?: boolean }[]): DayMinute | undefined {
  if (!events.some((e) => e.fromPrevDay)) return undefined;
  const own = events.filter((e) => !e.fromPrevDay).map((e) => e.start);
  return own.length ? Math.max(0, Math.min(...own) - 60) : undefined;
}

/** Уменьшаем шаг уже вписанной сетки, иначе короткое расписание растянется обратно.
 * Дополнительные часы распределяем по обе стороны, не выходя за границы суток. */
export function fitHourGrid(range: HourRange, availablePx: number, baseHourPx: number, scale: number) {
  const hours = Math.max(1, range.hEnd - range.h0);
  const fullSize = Math.max(baseHourPx, availablePx / hours);
  const hourPx = Math.max(availablePx / 24, fullSize * Math.min(100, scale) / 100);
  const count = Math.min(24, Math.max(hours, Math.ceil(availablePx / hourPx - 1e-6)));
  const h0 = Math.min(24 - count, Math.max(0, range.h0 - Math.floor((count - hours) / 2)));
  return { h0, hEnd: h0 + count, hourPx };
}

/** Сетка на полные сутки с тем же базовым масштабом, что и у вписанной. */
export function fullDayGrid(availablePx: number, baseHourPx: number, scale: number) {
  return fitHourGrid({ h0: 0, hEnd: 24 }, availablePx, baseHourPx, scale);
}

/** Начальная прокрутка: текущее время на трети высоты окна от верха, без него — morningY.
 * У начала и конца суток упираемся в край сетки. */
export function scheduleOffset(height: number, content: number, nowY?: number, morningY = 0): number {
  const wanted = nowY === undefined ? morningY : nowY - height / 3;
  return Math.max(0, Math.min(content - height, wanted));
}
