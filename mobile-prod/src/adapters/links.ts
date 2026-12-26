/**
 * Блок «Связи» на карточке записи и выбор записи для связи: строки со связанным и кандидаты по поиску.
 * Чистые функции: данные хранилища → строки экрана.
 */
import { taskWhen } from '@/lib/dates';
import { canLink, linksOf, noteRef, refKey, taskRef, watchRef, wishRef, LINK_TYPE_LABEL, type LinkWorld } from '@/lib/linked';
import { notePreview } from '@/lib/note';
import { KIND_LABEL, type Group, type ID, type Link, type LinkRef, type User } from '@/lib/types';

export type LinkData = LinkWorld & { links: readonly Link[]; users: readonly User[]; meId: ID; groups?: readonly Group[] };

/**
 * Строка связанной записи: что это, название, пояснение. linkId — у уже связанной (для «убрать»).
 * match — где нашлось при поиске (нет — в названии), snippet — фрагмент описания с найденным словом
 */
export type LinkRow = { key: string; ref: LinkRef; kind: string; title: string; meta: string; linkId?: ID; match?: 'body' | 'meta'; snippet?: string; /** Слова запроса для выделения */ words?: readonly string[] };

/** Фильтр окна выбора: все записи или один тип */
export type LinkFilter = 'all' | LinkRef['type'];

/** Сколько записей показываем за раз */
export const LINK_LIMIT = 60;

const whoOf = (id: ID, d: LinkData) => (id === d.meId ? 'моя' : (d.users.find((u) => u.id === id)?.name ?? ''));

/** Название и пояснение записи; нет такой — null */
export function describeRef(r: LinkRef, d: LinkData): { title: string; meta: string } | null {
  if (r.type === 'task') {
    const t = d.tasks.find((x) => x.id === r.id);
    if (!t) return null;
    const when = taskWhen(t.date, t.time);
    return { title: t.title, meta: [when, t.doneAt ? 'сделано' : ''].filter(Boolean).join(' · ') };
  }
  if (r.type === 'watch') {
    const w = d.watch.find((x) => x.id === r.id);
    if (!w) return null;
    return { title: w.title, meta: [w.year ? String(w.year) : '', d.groups?.find((g) => g.id === w.groupId)?.name ?? '', w.watchedAt ? 'посмотрели' : ''].filter(Boolean).join(' · ') };
  }
  if (r.type === 'wish') {
    const w = d.wishes.find((x) => x.id === r.id && x.ownerId === r.owner);
    if (!w) return null;
    return { title: w.title, meta: whoOf(w.ownerId, d) };
  }
  const topic = d.topics.find((x) => x.id === r.id);
  if (topic) {
    const p = topic.body ? notePreview(topic.body) : null;
    return { title: topic.title, meta: p?.checks ? `список ${p.checks}` : 'папка' };
  }
  const idea = d.ideas.find((x) => x.id === r.id);
  if (!idea) return null;
  const p = notePreview(idea.text);
  const inTopic = idea.topicId ? d.topics.find((x) => x.id === idea.topicId)?.title : '';
  return { title: p.title || 'Заметка', meta: [inTopic, p.checks ? `список ${p.checks}` : ''].filter(Boolean).join(' · ') };
}

const row = (r: LinkRef, d: LinkData, linkId?: ID): LinkRow | null => {
  const x = describeRef(r, d);
  const film = r.type === 'watch' ? d.watch.find((w) => w.id === r.id) : undefined;
  const kind = film?.kind ? KIND_LABEL[film.kind] : LINK_TYPE_LABEL[r.type];
  return x ? { key: refKey(r), ref: r, kind: kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase(), ...x, ...(linkId && { linkId }) } : null;
};

/** Что связано с записью: дела по дате, остальное — в порядке связывания */
export function linkRows(self: LinkRef, d: LinkData): LinkRow[] {
  return linksOf(self, d.links, d)
    .map(({ link, other }) => row(other, d, link.id))
    .filter((x): x is LinkRow => x !== null);
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

/** Делит текст на части: hit — совпало со словом запроса (слова уже нормализованы и не пустые) */
export function markParts(text: string, words: readonly string[]): { text: string; hit: boolean }[] {
  // Посимвольно, чтобы позиции совпадали с исходным текстом
  const low = text.split('').map((ch) => (norm(ch).length === 1 ? norm(ch) : ch)).join('');
  const on = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    if (!w) continue;
    for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) on.fill(true, i, i + w.length);
  }
  const parts: { text: string; hit: boolean }[] = [];
  on.forEach((hit, i) => {
    const last = parts[parts.length - 1];
    if (last && last.hit === hit) last.text += text.charAt(i);
    else parts.push({ text: text.charAt(i), hit });
  });
  return parts;
}

/** Фрагмент текста вокруг найденного слова, по возможности с начала слова */
function snippetOf(text: string, word: string): string {
  const at = norm(text).indexOf(word);
  let from = Math.max(0, at - 20);
  const space = from ? text.indexOf(' ', from) : -1;
  if (space >= 0 && space < at) from = space + 1;
  const to = at + word.length + 30;
  return `${from ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
}

/**
 * Записи, которые можно связать с self: другого типа, ещё не связанные, по словам названия, описания и подписи.
 * Порядок: сначала ближайшие дела, потом недавние фильмы, хотелки и заметки.
 * Без filter лимит берёт первые по порядку; с filter тип отбирается до лимита, а в 'all' место есть каждому типу
 */
export function linkCandidates(self: LinkRef, d: LinkData, query: string, today: string, limit = LINK_LIMIT, filter?: LinkFilter): LinkRow[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const all: { ref: LinkRef; rank: number; body?: string | null }[] = [];
  // Дела: сначала предстоящие (ближайшие выше), потом без даты, потом прошедшие (свежие выше)
  for (const t of d.tasks) {
    const days = t.date ? (Date.parse(t.date) - Date.parse(today)) / 86_400_000 : null;
    all.push({ ref: taskRef(t), rank: days === null ? 400 : days >= 0 ? days : 800 - days, body: t.note });
  }
  d.watch.forEach((w, i) => all.push({ ref: watchRef(w), rank: 1000 + i, body: w.description }));
  d.wishes.forEach((w, i) => all.push({ ref: wishRef(w), rank: 2000 + i, body: w.note }));
  d.topics.forEach((t, i) => all.push({ ref: noteRef(t), rank: 3000 + i, body: t.body }));
  d.ideas.filter((x) => x.ownerId === d.meId).forEach((x, i) => all.push({ ref: noteRef(x), rank: 4000 + i, body: x.text }));
  const out: LinkRow[] = [];
  for (const c of all.sort((a, b) => a.rank - b.rank)) {
    if (filter && filter !== 'all' && c.ref.type !== filter) continue;
    if (!canLink(self, c.ref, d.links)) continue;
    const r = row(c.ref, d);
    if (!r) continue;
    const text = (c.body ?? '').replace(/\s+/g, ' ').trim();
    const [title, body, meta] = [norm(r.title), norm(text), norm(r.meta)];
    if (!words.every((w) => title.includes(w) || body.includes(w) || meta.includes(w))) continue;
    const missing = words.filter((w) => !title.includes(w));
    // Каждое слово, найденное только в описании, попадает во фрагмент
    const snippet = missing
      .filter((w) => body.includes(w))
      .reduce((s, w) => (norm(s).includes(w) ? s : `${s} ${snippetOf(text, w)}`.trim()), '');
    const found: LinkRow = words.length ? { ...r, words } : r;
    out.push(!missing.length ? found : snippet ? { ...found, match: 'body', snippet } : { ...found, match: 'meta' });
    if (!filter && out.length >= limit) break;
  }
  if (out.length <= limit) return out;
  // Не помещаются: сначала доля каждого типа, потом остальные; совпадения в названии важнее
  const weight = (r: LinkRow) => (r.match === 'meta' ? 2 : r.match === 'body' ? 1 : 0);
  const quota = Math.max(1, Math.floor(limit / 4));
  const seen = new Map<string, number>();
  const first: LinkRow[] = [];
  const rest: LinkRow[] = [];
  for (const r of [...out].sort((a, b) => weight(a) - weight(b))) {
    const n = seen.get(r.ref.type) ?? 0;
    seen.set(r.ref.type, n + 1);
    (n < quota ? first : rest).push(r);
  }
  const picked = new Set([...first, ...rest].slice(0, limit));
  return out.filter((r) => picked.has(r));
}
