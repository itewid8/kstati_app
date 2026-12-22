/**
 * C-Wishes: вишлисты — я и люди всех моих групп. Сюрприз: владелец не видит, что его хотелку подарили,
 * пока сам не отметит «получил» — своя хотелка в «Хочу», пока нет receivedAt, что бы ни лежало в giftedBy.
 */
import type { ID, Wish } from '@/lib/types';
import type { ALL_PEOPLE as SCREEN_ALL, GiftedRow, WishPerson, WishRow, WishesScreenProps } from '@/screens/WishesScreen';
import { colorOf, meBadge, peopleIds, userOf, type ColorMap } from '../common/people';
import { genitive, plural } from '../common/ru';
import type { DataOf, Snapshot } from '../snapshot';

/** Вкладка «ВСЕ» — то же значение, что ALL_PEOPLE экрана (из экрана адаптеру можно брать только типы) */
export const ALL_PEOPLE: typeof SCREEN_ALL = 'all';

/** Состояние экрана из хранилища: выбранный человек (null — я) и свёрнутые разделы */
export type WishesUi = { personId: ID | null; collapsed: readonly string[] };

export const WISH_SECTIONS = { wishes: 'wishes.list', gifted: 'wishes.gifted' } as const;

/** id строки: хотелки разных людей могут совпасть по id */
export const wishKey = (w: Pick<Wish, 'ownerId' | 'id'>) => `${w.ownerId}/${w.id}`;

export function parseWishKey(key: string): { ownerId: ID; id: ID } | null {
  const at = key.indexOf('/');
  return at > 0 && at < key.length - 1 ? { ownerId: key.slice(0, at), id: key.slice(at + 1) } : null;
}

/** Ещё не получена владельцем — и своя, и чужая; бронь (giftedBy) желание не закрывает. _meId — для прежних вызовов */
export const isOpenWish = (w: Pick<Wish, 'ownerId' | 'receivedAt' | 'giftedBy'>, _meId?: ID) => !w.receivedAt;

/**
 * Ссылка, которую можно открыть: только http и https (чужая хотелка не должна открывать tel:, intent: и т. п.).
 * Адрес без схемы («ozon.ru/…») — как https. Иначе null
 */
export function safeLink(raw: string | null | undefined): string | null {
  const link = raw?.trim() ?? '';
  if (!link || /[\s\u0000-\u001f\u007f]/.test(link)) return null;
  const url = /^https?:\/\//i.test(link) ? link : /^[^/?#.:]+\.[^/?#]+/.test(link) && !/^[a-z][a-z0-9+.-]*:/i.test(link) ? `https://${link}` : null;
  if (!url || url.includes('\\') || !/^https?:\/\/[^/?#]+/i.test(url)) return null;
  try {
    const parsed = new URL(url);
    return parsed.hostname && !parsed.username && !parsed.password ? url : null;
  } catch { return null; }
}

/** Не запрашиваем сайты из личных заметок. Показываем адрес, переход только по нажатию. */
export function wishLinks(primary: string | null | undefined, note: string): string[] {
  const links = [primary, ...(note.match(/https?:\/\/[^\s<>"«»]+/gi) ?? []).map((v) => v.replace(/[.,;!?\])]+$/, ''))];
  return Array.from(new Set(links.map(safeLink).filter((v): v is string => !!v))).slice(0, 3);
}

/** «OZON.RU» из «https://www.ozon.ru/product/…» */
export function linkDomain(link: string): string {
  const host = /^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(link)?.[1] ?? '';
  return host.replace(/^www\./i, '');
}

/** Подпись после получения: «От меня» или имя дарителя. Дарителя нет — «Получено», нет его имени — «Подарено» */
export function giftedFrom(w: Wish, s: Pick<Snapshot, 'me' | 'users'>): string {
  if (!w.giftedBy) return 'Получено';
  if (w.giftedBy === s.me.id) return 'От меня';
  const giver = userOf(s, w.giftedBy);
  const name = giver?.name?.trim();
  return giver && name ? `От ${genitive(name, giver.gender)}` : 'Подарено';
}

/** Подпись действия строки. Бронь своей хотелки не раскрываем: для владельца важен только receivedAt */
export function wishAction(w: Wish, meId: ID): string {
  if (w.ownerId === meId) return w.receivedAt ? 'Вернуть' : 'Уже у меня';
  if (w.receivedAt) return 'Уже получено';
  if (!w.giftedBy) return 'Я подарю';
  return w.giftedBy === meId ? 'Отменить' : 'Уже дарят';
}

/** Когда подарено: отметка владельца или дарителя */
const giftedAt = (w: Wish) => w.receivedAt ?? w.giftedAt ?? '';

/** Кто обещал подарить чужое желание. Владельцу бронь не раскрываем никогда */
export function giftStatus(w: Wish, s: Pick<Snapshot, 'me' | 'users'>): string {
  if (w.ownerId === s.me.id || w.receivedAt || !w.giftedBy) return '';
  if (w.giftedBy === s.me.id) return 'Подарю я';
  const name = userOf(s, w.giftedBy)?.name?.trim();
  return name ? `Подарит ${name}` : 'Уже дарят';
}

/** Строка «Хочу»: статус чужой брони (если передан s) и описание без URL через «·», если нет ни того ни другого — домен */
export function wishRow(w: Wish, colors: ColorMap, meId?: ID, s?: Pick<Snapshot, 'me' | 'users'>): WishRow {
  const link = safeLink(w.link);
  const links = wishLinks(w.link, w.note);
  const about = w.note.replace(/(?:https?:\/\/|www\.)\S+/gi, '').replace(/\s+/g, ' ').trim();
  return {
    id: wishKey(w),
    title: w.title,
    note: [s ? giftStatus(w, s) : '', about].filter(Boolean).join(' · ') || (links[0] ? linkDomain(links[0]) : ''),
    link,
    links,
    own: meId ? w.ownerId === meId : undefined,
    ownerColor: colorOf(colors, w.ownerId),
    action: meId ? wishAction(w, meId) : undefined,
  };
}

/** Раскладка, закреплённая на время просмотра: только id строк каждой секции в показанном порядке */
export type Pinned = { top: readonly ID[]; bottom: readonly ID[] };

/**
 * Строки не переезжают между секциями и не меняют порядок, пока раскладка закреплена (см. usePin): отмеченная остаётся на месте
 * с актуальной галочкой (checked). Новые встают на своё естественное место, удалённые и скрытые исчезают.
 * asTop/asBottom строят строку для другой секции — только для записей, видимых сейчас (права и фильтры — как в адаптере)
 */
export function pinSections<A extends { id: ID; checked?: boolean }, B extends { id: ID; checked?: boolean }>(
  top: A[],
  bottom: B[],
  pin: Pinned | null,
  asTop: (id: ID) => A | undefined,
  asBottom: (id: ID) => B | undefined,
): { top: A[]; bottom: B[] } {
  if (!pin) return { top, bottom };
  const seen = new Set([...pin.top, ...pin.bottom]);
  const lay = <R extends { id: ID; checked?: boolean }>(ids: readonly ID[], own: R[], other: readonly { id: ID }[], as: (id: ID) => R | undefined, done: boolean) => {
    const here = new Map(own.map((r) => [r.id, r]));
    const moved = new Set(other.map((r) => r.id));
    const out: R[] = [];
    for (const id of ids) {
      const r = here.get(id) ?? (moved.has(id) ? as(id) : undefined);
      if (r) out.push(here.has(id) ? r : { ...r, checked: done });
    }
    own.forEach((r, i) => {
      if (!seen.has(r.id)) out.splice(Math.min(i, out.length), 0, r);
    });
    return out;
  };
  return { top: lay(pin.top, top, bottom, asTop, true), bottom: lay(pin.bottom, bottom, top, asBottom, false) };
}

export type WishesSnapshot = Pick<Snapshot, 'me' | 'users' | 'groups' | 'wishes' | 'activity' | 'activitySeen'>;

export function wishesProps(s: WishesSnapshot, colors: ColorMap, ui: WishesUi): DataOf<WishesScreenProps> {
  const meId = s.me.id;
  const ids = peopleIds(s);
  const people: WishPerson[] = ids.flatMap((id) => {
    const u = userOf(s, id);
    return u ? [{ id, label: id === meId ? 'Я' : u.name, color: colorOf(colors, id) }] : [];
  });
  const known = new Set(people.map((p) => p.id));
  const picked = ui.personId;
  const selectedPersonId: ID = picked !== null && (picked === ALL_PEOPLE || known.has(picked)) ? picked : meId;

  // Порядок: по людям (как во вкладках), внутри — как в хранилище
  const rank = new Map(people.map((p, i) => [p.id, i]));
  const mine = s.wishes
    .filter((w) => (selectedPersonId === ALL_PEOPLE ? known.has(w.ownerId) : w.ownerId === selectedPersonId))
    .map((w, i) => ({ w, i }))
    .sort((a, b) => (rank.get(a.w.ownerId) ?? 0) - (rank.get(b.w.ownerId) ?? 0) || a.i - b.i)
    .map(({ w }) => w);

  const wishes: WishRow[] = mine
    // Обещание — ещё не получение: до receivedAt запись остаётся в списке
    .filter((w) => isOpenWish(w, meId))
    .map((w) => wishRow(w, colors, meId, s));

  const gifted: GiftedRow[] = mine
    .filter((w) => !isOpenWish(w, meId))
    .sort((a, b) => giftedAt(b).localeCompare(giftedAt(a)))
    .map((w) => ({ id: wishKey(w), title: w.title, from: giftedFrom(w, s), action: wishAction(w, meId), own: w.ownerId === meId }));

  const n = people.length;
  return {
    caption: `Вишлисты · ${n} ${plural(n, 'человек', 'человека', 'человек')}`,
    me: meBadge(s, colors),
    hasNews: (s.activity[0]?.id ?? '') > s.activitySeen,
    people,
    selectedPersonId,
    wishes,
    gifted,
    wishesOpen: !ui.collapsed.includes(WISH_SECTIONS.wishes),
    giftedOpen: !ui.collapsed.includes(WISH_SECTIONS.gifted),
  };
}
