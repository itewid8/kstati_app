/** Проценты от базового размера интерфейса. Настройка локальная, доступность ОС остаётся поверх неё. */
export const UI_SCALES = [75, 80, 85, 90, 95, 100, 110] as const;
export type UiScale = (typeof UI_SCALES)[number];

export const readUiScale = (value: unknown): UiScale => UI_SCALES.find((s) => s === value) ?? 100;

export function scaleFont(px: number, scale: UiScale): number {
  // В месяце есть подписи мельче 10. Их не уменьшаем ещё сильнее.
  return Math.max(Math.min(10, px), Math.round((px * scale) / 10) / 10);
}

/** Отступы и размеры элементов: только уменьшаются, на 100 и 110 геометрия исходная. */
export function scaleSpace(px: number, scale: UiScale): number {
  if (scale >= 100) return px;
  // Тонкие линии и отступы в 1px не должны исчезать при округлении.
  return Math.max(Math.min(1, px), Math.round((px * scale) / 100));
}

/** Минимальная высота зоны нажатия; строки, которые изначально ниже, не уменьшаются. */
const MIN_TOUCH = 38;

export function scaleRow(height: number, scale: UiScale): number {
  return Math.max(Math.min(MIN_TOUCH, height), Math.round((height * scale) / 100));
}
