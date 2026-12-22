/** Проценты от базовой типографики. Настройка локальная, доступность ОС остаётся поверх неё. */
export const UI_SCALES = [85, 90, 95, 100, 110] as const;
export type UiScale = (typeof UI_SCALES)[number];

export const readUiScale = (value: unknown): UiScale => UI_SCALES.find((s) => s === value) ?? 100;

export function scaleFont(px: number, scale: UiScale): number {
  // В месяце есть подписи мельче 10. Их не уменьшаем ещё сильнее.
  return Math.max(Math.min(10, px), Math.round((px * scale) / 10) / 10);
}

export function scaleRow(height: number, scale: UiScale): number {
  return Math.max(Math.min(44, height), Math.round((height * scale) / 100));
}
