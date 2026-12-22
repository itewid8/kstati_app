/** Страница «Иконка»: каким будет цвет «АВТО» и есть ли что сохранить */
import type { PersonColor } from '@/lib/types';
import { colorMap, colorOf } from '../common/people';
import type { Snapshot } from '../snapshot';

export type LookDraft = {
  /** null — «АВТО» */
  color: PersonColor | null;
  symbol: string;
};

type SegmenterCtor = new (
  locale: string,
  options: { granularity: 'grapheme' },
) => { segment(s: string): Iterable<{ segment: string }> };

/** В Hermes Intl.Segmenter может отсутствовать */
const Segmenter =
  typeof Intl === 'undefined' ? undefined : (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
const segmenter = Segmenter ? new Segmenter('ru', { granularity: 'grapheme' }) : null;

/** Продолжают предыдущий знак: диакритика, ZWJ, вариации, тон кожи, теги флагов */
const EXTEND =
  /^(?:[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE00-\uFE0F]|\u200D|\uD83C[\uDFFB-\uDFFF]|\uDB40[\uDC20-\uDC7F])$/;
const FLAG_HALF = /^\uD83C[\uDDE6-\uDDFF]$/;

/** Видимые знаки строки; составной эмодзи и флаг — один знак */
export function graphemes(s: string): string[] {
  if (segmenter) return Array.from(segmenter.segment(s), (part) => part.segment);
  const out: string[] = [];
  for (const ch of Array.from(s)) {
    const prev = out.length > 0 ? out[out.length - 1] : '';
    const joins = EXTEND.test(ch) || prev.endsWith('\u200D') || (FLAG_HALF.test(prev) && FLAG_HALF.test(ch));
    if (prev && joins) out[out.length - 1] = prev + ch;
    else out.push(ch);
  }
  return out;
}

/** Буква или цифра; без \p{…}: его поддерживает не каждый Hermes */
const isAlnum = (s: string) => /^[0-9]$/.test(s) || s.toLowerCase() !== s.toUpperCase();

/** Пусто, один знак либо две буквы/цифры */
export function isSymbolValid(symbol: string): boolean {
  const parts = graphemes(symbol.trim());
  return parts.length <= 1 || (parts.length === 2 && parts.every(isAlnum));
}

/** Символ на квадрате: до двух первых букв либо один знак; пусто — первая буква имени */
export function previewSymbol(symbol: string, name: string): string {
  const [first, second] = graphemes(symbol.trim());
  const initials = first && second && isAlnum(first) && isAlnum(second) ? first + second : first;
  return (initials || graphemes(name.trim())[0] || '?').toLocaleUpperCase('ru-RU');
}

/** Цвет «АВТО»: первый свободный по группам, если своего цвета нет */
export function autoColor(s: Pick<Snapshot, 'me' | 'users' | 'groups'>): PersonColor {
  const me = { ...s.me, color: undefined };
  return colorOf(colorMap({ me, users: s.users.map((u) => (u.id === me.id ? me : u)), groups: s.groups }), me.id);
}

/** Черновик из профиля */
export const lookOf = (me: Snapshot['me']): LookDraft => ({ color: me.color ?? null, symbol: me.avatar ?? '' });

/** Что поменялось: только изменённые поля (пустой символ — первая буква имени) */
export function lookPatch(draft: LookDraft, me: Snapshot['me']): { color?: PersonColor | null; avatar?: string | null } {
  const patch: { color?: PersonColor | null; avatar?: string | null } = {};
  if (draft.color !== (me.color ?? null)) patch.color = draft.color;
  const symbol = draft.symbol.trim();
  if (symbol !== (me.avatar ?? '').trim()) patch.avatar = symbol || null;
  return patch;
}
