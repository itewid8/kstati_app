import { size } from '@/ui/tokens';

/** Проценты от базового размера интерфейса. Настройка локальная, доступность ОС остаётся поверх неё. */
export const UI_SCALES = [75, 80, 85, 90, 95, 100, 105, 110] as const;
export type UiScale = (typeof UI_SCALES)[number];

export const readUiScale = (value: unknown): UiScale => UI_SCALES.find((s) => s === value) ?? 100;

/** Масштабирование с точностью до одной десятой. */
const scaleTenths = (px: number, scale: UiScale): number => Math.round((px * scale) / 10) / 10;

export function scaleFont(px: number, scale: UiScale): number {
  // Вне календаря сохраняем прежний минимум для мелких подписей.
  return Math.max(Math.min(10, px), scaleTenths(px, scale));
}

/** Кегль и высота строки в календаре: без порога 10, чтобы мелкие подписи менялись вместе с сеткой. */
export function scaleCalendarFont(px: number, scale: UiScale): number {
  return scale === 100 ? px : scaleTenths(px, scale);
}

/** Отступы и размеры элементов: только уменьшаются, на 100 и 110 геометрия исходная. */
export function scaleSpace(px: number, scale: UiScale): number {
  if (scale >= 100) return px;
  // Тонкие линии и отступы в 1px не должны исчезать при округлении.
  return Math.max(Math.min(1, px), Math.round((px * scale) / 100));
}

/** Не ниже минимальной зоны нажатия size.touchMin; строки, которые изначально ниже, не уменьшаются. */
export function scaleRow(height: number, scale: UiScale): number {
  return Math.max(Math.min(size.touchMin, height), Math.round((height * scale) / 100));
}
