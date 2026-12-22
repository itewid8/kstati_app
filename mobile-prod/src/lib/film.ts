import type { WatchItem } from './types';

/** Точная страница Кинопоиска; без корректного id ссылки нет. */
export function filmUrl(item: WatchItem): string | undefined {
  const id = item.kpId;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return undefined;
  const series = item.kpIsSeries ?? (item.kind === 'series' || item.kind === 'show');
  return `https://www.kinopoisk.ru/${series ? 'series' : 'film'}/${id}/`;
}
