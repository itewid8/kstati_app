/**
 * C-Wishes: вишлисты — я и люди всех моих групп. Сюрприз: владелец не видит, что его хотелку подарили,
 * пока сам не отметит «получил» — своя хотелка в «Хочу», пока нет receivedAt, что бы ни лежало в giftedBy.
 */
import { isFreshEvent } from '@/lib/activity';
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

const OPENERS = '([{<«"\'“„‘`';
const TAIL = '.,;:!?…"\'»”“’>`';
const PAIRS = ['()', '[]', '{}', '<>', '«»', '""', "''", '“”', '„“', '‘’', '``'];
const HOST_PART = /^[a-zа-яё0-9-]+$/i;
const HOST_ZONE = /^(?:[a-z]{2,24}|рф|рус|xn--[a-z0-9-]+)$/i;
const FILE_NAME = /^[^/?#]+\.(?:jpe?g|png|gif|pdf|docx?|xlsx?|txt|zip|js|mp[34])$/i;

/** Адрес без схемы: домен из допустимых частей и известной зоны */
function isBareLink(s: string): boolean {
  const parts = (s.split(/[/?#]/, 1)[0] ?? '').split('.');
  const zone = parts.pop() ?? '';
  return parts.length > 0 && HOST_ZONE.test(zone) && parts.every((p) => HOST_PART.test(p));
}

/** Внешняя пунктуация в конце; закрывающая скобка — только без пары внутри адреса */
function hasTail(s: string): boolean {
  const last = s.slice(-1);
  if (TAIL.includes(last)) return true;
  const at = ')]}'.indexOf(last);
  return at >= 0 && s.split(last).length > s.split('([{'.charAt(at)).length;
}

/** Адреса в тексте. Слово проверяется целиком: часть небезопасного адреса ссылкой не станет */
function linkSpans(text: string): { start: number; end: number; url: string }[] {
  const out: { start: number; end: number; url: string }[] = [];
  const words = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = words.exec(text))) {
    const word = m[0] ?? '';
    let a = 0;
    let b = word.length;
    while (a < b && OPENERS.includes(word.charAt(a))) a++;
    while (b > a && hasTail(word.slice(a, b))) b--;
    const core = word.slice(a, b);
    if (/[<>"«»“”„`]/.test(core)) continue;
    if (!/^https?:\/\//i.test(core) && (!isBareLink(core) || FILE_NAME.test(core))) continue;
    const url = safeLink(core);
    if (!url) continue;
    while (a > 0 && b < word.length && PAIRS.includes(word.charAt(a - 1) + word.charAt(b))) {
      a--;
      b++;
    }
    out.push({ start: m.index + a, end: m.index + b, url });
  }
  return out;
}

const noteLinks = (note: string) => Array.from(new Set(linkSpans(note).map((x) => x.url)));

/** Не запрашиваем сайты из личных заметок. Показываем адрес, переход только по нажатию. */
export function wishLinks(primary: string | null | undefined, note: string): string[] {
  const first = safeLink(primary);
  return Array.from(new Set([...(first ? [first] : []), ...noteLinks(note)])).slice(0, 3);
}

/** Описание для показа: без адресов (если передан shownUrls — только без них), с переносами строк */
export function withoutLinks(note: string, shownUrls?: readonly string[]): string {
  const spans = linkSpans(note).filter((x) => !shownUrls || shownUrls.includes(x.url));
  if (!spans.length) return note.trim();
  let out = note;
  for (const x of spans.reverse()) out = out.slice(0, x.start) + out.slice(x.end);
  return out
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([.,;!?])/g, '$1')
    .replace(/^[ .,;:!?]+$/gm, '')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type LinkNote = { link: string; note: string };
const linkKey = (link: string) => safeLink(link) ?? link.trim();

/** Ссылка из прежнего поля: не пустая и не зеркало первой ссылки описания */
export const isSeparateLink = (d: LinkNote) => !!d.link.trim() && linkKey(d.link) !== noteLinks(d.note)[0];

/** Правка описания: зеркало следует за первой ссылкой, отдельная ссылка (и keep) остаётся */
export function editWishNote(d: LinkNote, note: string, keep = ''): LinkNote {
  const stays = isSeparateLink(d) || (!!d.link.trim() && d.link === keep);
  return { note, link: stays ? d.link : noteLinks(note)[0] ?? '' };
}

/** Убирает все вхождения одного адреса, остальной текст не трогает */
export function removeWishLink(d: LinkNote, url: string): LinkNote {
  let note = d.note;
  for (const x of linkSpans(note).reverse()) {
    if (x.url !== url) continue;
    let before = note.slice(0, x.start);
    let after = note.slice(x.end);
    const lineStart = !before || before.endsWith('\n');
    if (lineStart && /^[\n ]/.test(after)) after = after.slice(1);
    else if (lineStart && !after) before = before.slice(0, -1);
    else if (before.endsWith(' ') && (!after || /^\s/.test(after))) before = before.slice(0, -1);
    note = before + after;
  }
  return editWishNote(linkKey(d.link) === url ? { link: '', note: d.note } : d, note);
}

export const LINK_EXISTS = 'Такая ссылка уже есть в описании.';

/** Новое описание с адресом (как введён) на отдельной строке или текст ошибки */
export function addWishLink(d: LinkNote, raw: string): { note: string } | { error: string } {
  const text = raw.trim();
  // Пробел или второй адрес через запятую — это уже не одна ссылка
  const url = /\s|[,;]https?:\/\//i.test(text) ? undefined : noteLinks(text)[0];
  if (!url) return { error: 'Вставьте один адрес сайта, например ozon.ru' };
  if (linkKey(d.link) === url || noteLinks(d.note).includes(url)) return { error: LINK_EXISTS };
  return { note: d.note + (d.note && !d.note.endsWith('\n') ? '\n' : '') + text };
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
  const about = withoutLinks(w.note).replace(/\s+/g, ' ');
  return {
    id: wishKey(w),
    title: w.title,
    note: [s ? giftStatus(w, s) : '', about].filter(Boolean).join(' · ') || (links[0] ? linkDomain(links[0]) : ''),
    ...(s && giftStatus(w, s) && { status: giftStatus(w, s) }),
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

  // «Все» — по дате добавления, свои и чужие вместе; при равной дате — по людям, внутри — как в хранилище
  const rank = new Map(people.map((p, i) => [p.id, i]));
  const mine = s.wishes
    .filter((w) => (selectedPersonId === ALL_PEOPLE ? known.has(w.ownerId) : w.ownerId === selectedPersonId))
    .map((w, i) => ({ w, i }))
      .sort((a, b) => (selectedPersonId === ALL_PEOPLE ? (b.w.createdAt ?? '').localeCompare(a.w.createdAt ?? '') : 0) || (rank.get(a.w.ownerId) ?? 0) - (rank.get(b.w.ownerId) ?? 0) || a.i - b.i)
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
    hasNews: s.activity.some((e) => isFreshEvent(e, s.me.id, s.activitySeen) && e.scope !== `u:${s.me.id}`),
    people,
    selectedPersonId,
    wishes,
    gifted,
    wishesOpen: !ui.collapsed.includes(WISH_SECTIONS.wishes),
    giftedOpen: !ui.collapsed.includes(WISH_SECTIONS.gifted),
  };
}
