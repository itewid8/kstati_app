import { notePreview } from './note';
import type { ID, Idea, Topic } from './types';

// Сервер хранит темы и заметки под разными ключами (не более 64 символов).
// Идентификатор новой темы указывает на её основную заметку и переживает синхронизацию.
// Связь действует только пока сама заметка находится в этой теме у того же владельца.
const prefix = (id: ID) => 'nt-' + id.slice(0, 40) + '-';

export function isTopicRoot(idea: Idea, topic: Topic | undefined): boolean {
  return !!topic && topic.id === idea.topicId && topic.ownerId === idea.ownerId && topic.id.slice(0, topic.id.lastIndexOf('-') + 1) === prefix(idea.id);
}

export function topicTitle(text: string) {
  return (notePreview(text).title.trim() || 'Новая папка').slice(0, 80).replace(/[\uD800-\uDBFF]$/, '');
}

/** Собственный текст темы одной строкой; пусто, если текста на самом деле нет */
export function ownText(topic: Topic): string {
  if (!topic.body) return '';
  const p = notePreview(topic.body);
  return [p.title, p.line].filter(Boolean).join(' ').trim();
}

type FolderSnapshot = { ideas: readonly Idea[]; topics: readonly Topic[] };

/** Тема только с текстом выглядит как заметка. Проверяем полные данные до фильтров, включая архив. */
export function topicSheets(state: FolderSnapshot): Set<Topic> {
  const key = (owner: ID, id: ID) => `${owner}\n${id}`;
  const parents = new Set<string>();
  for (const i of state.ideas) if (i.topicId) parents.add(key(i.ownerId, i.topicId));
  for (const t of state.topics) if (t.parentId && t.parentId !== t.id) parents.add(key(t.ownerId, t.parentId));
  return new Set(state.topics.filter(t => !parents.has(key(t.ownerId, t.id)) && ownText(t)));
}

/** Не предлагать заметку как папку при переносе, создании и импорте. */
export function noteDestinations(state: FolderSnapshot, ownerId: ID | undefined): Topic[] {
  const sheets = topicSheets(state);
  return state.topics.filter(t => t.ownerId === ownerId && !t.archivedAt && !sheets.has(t));
}

type TopicState = { ideas: Idea[]; topics: Topic[]; links?: unknown };

const PLAIN_FIELDS = ['id', 'ownerId', 'title', 'createdAt', 'updatedAt', 'sortOrder', 'groupIds'];
const isEmpty = (v: unknown) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);

/** Почему тему нельзя вернуть в обычную заметку; null — можно. Незнакомые данные темы считаем важными. */
export function noteTopicBlock(state: TopicState, owner: ID, noteId: ID): string | null {
  const note = state.ideas.find(x => x.id === noteId && x.ownerId === owner);
  const topic = note && state.topics.find(t => t.id === note.topicId);
  if (!note || !topic || !isTopicRoot(note, topic)) return 'Эту заметку нельзя вернуть: папка создана не из неё';
  if (state.ideas.some(x => x !== note && x.topicId === topic.id)) return 'В папке есть другие заметки';
  if (state.topics.some(t => t.parentId === topic.id)) return 'В папке есть вложенные папки';
  if (topic.groupIds?.length) return 'Сначала закройте общий доступ к папке';
  if (Object.entries(topic).some(([k, v]) => !PLAIN_FIELDS.includes(k) && !isEmpty(v))) return 'У папки есть своё содержимое — оно бы потерялось';
  // Только концы связей и точный id: лента, очередь и тексты тоже упоминают тему, но связями не являются
  const links: unknown[] = Object.values(state.links ?? {});
  const linked = links.some(l => !!l && Object.values(l).some(
    (v: unknown) => v === topic.id || (v as { id?: unknown } | null | undefined)?.id === topic.id,
  ));
  return linked ? 'У папки есть связи — сначала уберите их' : null;
}

/** Обратно к makeNoteTopic: заметка остаётся как есть, удаляется только пустая тема */
export function revertNoteTopic(state: TopicState, owner: ID, noteId: ID, now: string) {
  if (noteTopicBlock(state, owner, noteId)) return null;
  const topicId = state.ideas.find(x => x.id === noteId && x.ownerId === owner)?.topicId;
  return {
    ideas: state.ideas.map(x => x.id === noteId && x.ownerId === owner ? { ...x, topicId: null, updatedAt: now } : x),
    topics: state.topics.filter(t => t.id !== topicId),
  };
}

export function makeNoteTopic(
  state: { ideas: Idea[]; topics: Topic[] }, owner: ID, noteId: ID, unique: string, now: string,
) {
  const note = state.ideas.find((x) => x.id === noteId && x.ownerId === owner);
  if (!note || note.topicId || !note.text.trim()) return null;
  const id = prefix(noteId) + unique;
  if (id.length > 64 || state.topics.some(t => t.id === id) || state.ideas.some(i => i.id === id)) return null;
  const title = topicTitle(note.text);
  const topic: Topic = { id, ownerId: owner, title, createdAt: now, groupIds: [] };
  return {
    topic,
    // Меняем только принадлежность. Ссылки, фото и исходную разметку не переносим и не дублируем.
    ideas: state.ideas.map(x => x === note ? { ...x, topicId: id, updatedAt: now } : x),
  };
}
