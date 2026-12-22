/**
 * Хотелка (C-QuickWish), «Смотреть» (C-QuickWatch) и идея (C-QuickIdea) по удержанию.
 * Хотелка: чужая — Я ПОДАРЮ (ОТМЕНИТЬ) / ССЫЛКА / В ДЕЛА без удаления; своя — УЖЕ У МЕНЯ (ВЕРНУТЬ) / ИЗМЕНИТЬ / ССЫЛКА + УДАЛИТЬ.
 * До получения владелец не видит, что его хотелку подарят: в своей карточке подарок не упоминается.
 */
import { GENRE_LABEL, KIND_LABEL, ORIGIN_LABEL, type ID, type Idea, type Topic, type WatchItem, type Wish } from '@/lib/types';
import type { QuickSegment, QuickSheetData, QuickTile } from '@/screens/quick/types';
import { colorOf, userOf, type ColorMap } from '../common/people';
import { dateOfStamp, dayMonthShort } from '../common/when';
import { giftedFrom, giftStatus, linkDomain, safeLink, wishLinks } from '../lists/wishes';
import { splitIdea } from './convert';
import { off, type QuickEnv, type QuickSnapshot } from './types';

/** Ключ «Без темы» в ряду «В ТЕМУ» */
export const NO_TOPIC = 'inbox';

const nameOf = (s: QuickSnapshot, id: ID) => userOf(s, id)?.name ?? '—';
const added = (stamp: string) => dayMonthShort(dateOfStamp(stamp));

/** Заметка без адресов: ссылки в карточке показаны отдельно */
const withoutUrls = (note: string) =>
  note
    .replace(/\(?https?:\/\/\S+/gi, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** meId — для кого построена карточка: действие сверяет, что пользователь не сменился */
export type QuickWishView = { kind: 'wish'; sheet: QuickSheetData; wish: Wish; own: boolean; meId: ID; link: string | null };

export const quickWishView = (s: QuickSnapshot, colors: ColorMap, env: QuickEnv, target: { ownerId: ID; id: ID }): QuickWishView | null => {
  const wish = s.wishes.find((w) => w.ownerId === target.ownerId && w.id === target.id);
  if (!wish) return null;
  const own = wish.ownerId === s.me.id;
  const links = wishLinks(safeLink(wish.link), wish.note);
  const link = safeLink(wish.link) || links[0] || null;
  const received = !!wish.receivedAt;
  const mine = wish.giftedBy === s.me.id;
  const taken = !!wish.giftedBy && !mine;
  const blocked = !own && !received && !taken && !!env.offline;
  const giftLabel = received ? 'Получено' : mine ? 'Отменить' : taken ? 'Уже дарят' : 'Я подарю';
  // Своё до получения — ни слова о дарителе
  const status = own ? (received ? giftedFrom(wish, s) : '') : giftStatus(wish, s);
  const meta = [
    nameOf(s, wish.ownerId),
    status,
    blocked ? 'Нет сети: выбор подарка недоступен' : '',
    `добавлено ${added(wish.createdAt)}`,
  ].filter(Boolean).join(' · ');
  const tiles: QuickTile[] = own
    ? [
        { key: 'received', label: received ? 'Вернуть' : 'Уже у меня', primary: true },
        { key: 'edit', label: 'Изменить' },
        { key: 'link', label: 'Ссылка', ...off(!link) },
      ]
    : [
        // Выбрать свободное или отменить свой выбор можно до получения и только в сети
        { key: 'gift', label: giftLabel, primary: true, ...off(received || taken || blocked) },
        { key: 'link', label: 'Ссылка', ...off(!link) },
        { key: 'toTask', label: 'В дела' },
      ];
  return {
    kind: 'wish',
    wish,
    own,
    meId: s.me.id,
    link,
    sheet: {
      card: {
        title: wish.title,
        description: withoutUrls(wish.note),
        links,
        tag: link ? linkDomain(link) : undefined,
        meta,
        colors: [colorOf(colors, wish.ownerId)],
      },
      tiles,
      deletable: own,
    },
  };
};

export type QuickWatchView = { kind: 'watch'; sheet: QuickSheetData; item: WatchItem };

export const quickWatchView = (s: QuickSnapshot, colors: ColorMap, target: { id: ID }): QuickWatchView | null => {
  const item = s.watch.find((w) => w.id === target.id);
  if (!item) return null;
  const tag = [item.kind ? KIND_LABEL[item.kind] : '', item.year ? String(item.year) : ''].filter(Boolean).join(' · ');
  const genres = item.genres.map((g) => GENRE_LABEL[g]).join(', ');
  const meta = [nameOf(s, item.addedBy), genres, item.origin ? ORIGIN_LABEL[item.origin] : ''].filter(Boolean).join(' · ');
  return {
    kind: 'watch',
    item,
    sheet: {
      card: {
        title: item.title, tag: tag || undefined, meta, colors: [colorOf(colors, item.addedBy)],
        description: item.description,
        poster: item.poster,
        links: [item.kpId ? `https://www.kinopoisk.ru/film/${item.kpId}/` : `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(item.title)}`],
      },
      tiles: [
        { key: 'watched', label: item.watchedAt ? 'Вернуть' : 'Посмотрели', primary: true },
        { key: 'edit', label: 'Изменить' },
        { key: 'toTask', label: 'В дела' },
      ],
      deletable: true,
    },
  };
};

/** Когда в теме что-то было: последняя идея, иначе создание темы */
const lastActivity = (t: Topic, ideas: readonly Idea[]) =>
  ideas.reduce((m, i) => (i.topicId === t.id && i.createdAt > m ? i.createdAt : m), t.createdAt);

/**
 * Список «В ТЕМУ»: все мои темы (не в архиве), кроме текущей, свежие первыми, и «БЕЗ ТЕМЫ», если идея в теме
 */
export const topicSegments = (s: Pick<QuickSnapshot, 'me' | 'topics' | 'ideas'>, idea: Pick<Idea, 'topicId'>): QuickSegment[] => {
  const inbox: QuickSegment[] = idea.topicId ? [{ key: NO_TOPIC, label: 'Без темы' }] : [];
  const topics = s.topics
    .filter((t) => t.ownerId === s.me.id && !t.archivedAt && t.id !== idea.topicId)
    .map((t) => ({ t, at: lastActivity(t, s.ideas) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ t }) => ({ key: t.id, label: t.title }));
  return [...topics, ...inbox];
};

export type QuickIdeaView = { kind: 'idea'; sheet: QuickSheetData; idea: Idea; own: boolean };

/** Чужая идея (из открытой мне темы) — только в дела и скопировать текст */
export const quickIdeaView = (s: QuickSnapshot, colors: ColorMap, target: { id: ID }): QuickIdeaView | null => {
  const idea = s.ideas.find((x) => x.id === target.id);
  if (!idea) return null;
  const own = idea.ownerId === s.me.id;
  const topic = idea.topicId ? s.topics.find((t) => t.id === idea.topicId) : undefined;
  const segments = own ? topicSegments(s, idea) : [];
  return {
    kind: 'idea',
    idea,
    own,
    sheet: {
      card: {
        title: splitIdea(idea.text).title,
        tag: topic ? topic.title : 'Без темы',
        meta: `${nameOf(s, idea.ownerId)} · ${added(idea.createdAt)}`,
        colors: [colorOf(colors, idea.ownerId)],
      },
      tiles: [
        { key: 'edit', label: 'Изменить', ...off(!own) },
        { key: 'toTask', label: 'В дела', primary: true },
        { key: 'copy', label: 'Скопировать' },
      ],
      ...(segments.length ? { section: { label: 'В тему', segments, dropdown: { current: topic ? topic.title : 'Без темы' } } } : null),
      deletable: own,
    },
  };
};
