import type { Store, WatchItem } from './store/index.js';

/** Поля, которые можно изменить через редактор фильма. */
type WatchFields = Pick<WatchItem, 'id' | 'groupId' | 'title' | 'kind' | 'genres' | 'origin' | 'year' | 'watchedAt'>;
export type WatchMove = { moveId: string; base: WatchFields; watch: WatchFields };
export type MoveFilm = (old: WatchItem, fields: WatchFields) => Promise<WatchItem>;
