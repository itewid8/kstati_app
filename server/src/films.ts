/**
 * Фильмы из ПоискКино (данные Кинопоиска): по названию — рейтинг Кинопоиска, описание, год, жанры, вид и страна;
 * точного совпадения нет — подсказка, какой фильм, похоже, имели в виду (suggest).
 * Ключ — POISKKINO_API_KEY (Lockbox); нет ключа — поиска нет. Ответы кэшируются навсегда (ключ film3#…),
 * в сутки — не больше POISKKINO_DAILY запросов (бесплатный тариф — 200). Ошибка сервиса — просто без данных.
 */
import { createHash } from 'node:crypto';
import { config } from './config.js';
import type { Store } from './store/index.js';
import type { Genre, Kind, Origin } from './types.js';

export type FilmInfo = {
  kpId: number;
  /** Рейтинг Кинопоиска, одна цифра после точки; нет — null */
  rating: number | null;
  year: number | null;
  genres: Genre[];
  kind: Kind | null;
  origin: Origin | null;
  /** Короткое описание (до 500 знаков); нет — пусто */
  description: string;
  poster?: string;
  /** Сериал ли это по данным Кинопоиска; неизвестно — поля нет */
  kpIsSeries?: boolean;
};

/** «Похоже, имели в виду»: название и год с Кинопоиска */
export type FilmSuggest = { title: string; year: number | null };

/** Итог поиска: фильм (точное название) или подсказка; оба null — ничего похожего */
export type FilmLookup = { film: FilmInfo | null; suggest: FilmSuggest | null };

type Doc = {
  id?: unknown;
  name?: unknown;
  alternativeName?: unknown;
  enName?: unknown;
  year?: unknown;
  type?: unknown;
  isSeries?: unknown;
  rating?: { kp?: unknown } | null;
  votes?: { kp?: unknown } | null;
  genres?: { name?: unknown }[] | null;
  countries?: { name?: unknown }[] | null;
  shortDescription?: unknown;
  description?: unknown;
  poster?: { previewUrl?: unknown; url?: unknown } | null;
};

const GENRE: Record<string, Genre> = {
  комедия: 'comedy',
  драма: 'drama',
  боевик: 'action',
  военный: 'action',
  вестерн: 'action',
  триллер: 'thriller',
  криминал: 'thriller',
  ужасы: 'horror',
  фантастика: 'scifi',
  фэнтези: 'scifi',
  детектив: 'detective',
  мелодрама: 'romance',
  приключения: 'adventure',
  документальный: 'documentary',
};
const KIND: Record<string, Kind> = { movie: 'movie', 'tv-series': 'series', cartoon: 'cartoon', 'animated-series': 'cartoon', anime: 'cartoon', 'tv-show': 'show' };
const IS_SERIES = new Map<string, boolean>([
  ['tv-series', true],
  ['animated-series', true],
  ['tv-show', true],
  ['movie', false],
  ['cartoon', false],
]);
const RU = new Set(['Россия', 'СССР']);

export const normTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const validId = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
/** Только объекты: в выдаче может попасться null */
const docList = (docs: unknown): Doc[] => (Array.isArray(docs) ? docs.filter((d: unknown): d is Doc => typeof d === 'object' && d !== null) : []);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * Ответ поиска → фильм: совпало название (год, если назван), из таких — с наибольшим числом оценок.
 * Совпадения нет — подсказка: первый по релевантности результат поиска, который добавляет что-то к запросу
 * (то же название с неизвестным или тем же годом — не подсказка)
 */
export function searchResult(docs: unknown, title: string, year: number | null): FilmLookup {
  const film = pickFilm(docs, title, year);
  if (film) return { film, suggest: null };
  const want = normTitle(title);
  const first = docList(docs).find((d) => {
    const name = str(d.name).trim();
    if (!name) return false;
    const y = num(d.year);
    return normTitle(name) !== want || (y !== null && y !== year);
  });
  return { film: null, suggest: first ? { title: str(first.name).trim(), year: num(first.year) } : null };
}

export function pickFilm(docs: unknown, title: string, year: number | null): FilmInfo | null {
  const want = normTitle(title);
  const same = docList(docs).filter((d) => validId(d.id) !== null && [d.name, d.alternativeName, d.enName].some((n) => normTitle(str(n)) === want));
  // Год назван — только он: фильм другого года дал бы чужой рейтинг и постер
  const pool = year !== null ? same.filter((d) => num(d.year) === year) : same;
  const best = pool.sort((a, b) => (num(b.votes?.kp) ?? 0) - (num(a.votes?.kp) ?? 0))[0];
  const id = best ? validId(best.id) : null;
  if (!best || id === null) return null;
  const poster = [best.poster?.previewUrl, best.poster?.url].map(str).find((v) => /^https:\/\/(?:image\.openmoviedb\.com\/|avatars\.mds\.yandex\.net\/|cdnrrviubnyuntopbez5\.svc\.cdn\.yandex\.net\/get-kinopoisk-image\/)[^\s]{1,1000}$/.test(v));
  const kpIsSeries = typeof best.isSeries === 'boolean' ? best.isSeries : IS_SERIES.get(str(best.type));
  const kp = num(best.rating?.kp);
  const genres = [...new Set((best.genres ?? []).map((g) => GENRE[str(g?.name).toLowerCase()]).filter((g): g is Genre => !!g))].slice(0, 3);
  const countries = (best.countries ?? []).map((c) => str(c?.name));
  return {
    kpId: id,
    ...(poster && { poster }),
    ...(kpIsSeries !== undefined && { kpIsSeries }),
    rating: kp && kp > 0 ? Math.round(kp * 10) / 10 : null,
    year: num(best.year),
    genres,
    kind: KIND[str(best.type)] ?? null,
    origin: countries.length ? (countries.some((c) => RU.has(c)) ? 'ru' : 'foreign') : null,
    description: clip((str(best.shortDescription) || str(best.description)).trim(), 500),
  };
}

export type FilmDeps = { fetch?: typeof fetch };

/** Найти фильм (с кэшем и суточным лимитом); не искали (нет ключа, лимит, ошибка сервиса) — null */
export async function lookupFilm(store: Store, title: string, year: number | null, deps: FilmDeps = {}): Promise<FilmLookup | null> {
  if (!config.poiskkinoKey || !normTitle(title)) return null;
  // Хэш полного названия: длинные названия с общим началом не должны делить одну запись
  const cacheKey = `film3#${createHash('sha256').update(normTitle(title)).digest('hex')}#${year ?? ''}`;
  const cached = await store.getKey(cacheKey).catch(() => null);
  if (cached !== null) {
    try {
      return JSON.parse(cached) as FilmLookup;
    } catch {
      /* испорченная запись — ищем заново */
    }
  }
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  if ((await store.incrUpTo(`poiskkino#${day}`, config.poiskkinoDaily, 2 * 24 * 3600)) === null) return null;
  try {
    const url = `${config.poiskkinoUrl}/v1.4/movie/search?page=1&limit=10&query=${encodeURIComponent(title.trim())}`;
    const res = await (deps.fetch ?? fetch)(url, { headers: { 'X-API-KEY': config.poiskkinoKey, accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { docs?: unknown };
    const found = searchResult(body.docs, title, year);
    // Кэшируем и «не нашлось» — чтобы не тратить лимит на то же название
    await store.claimKey(cacheKey, JSON.stringify(found)).catch(() => false);
    return found;
  } catch {
    return null;
  }
}
