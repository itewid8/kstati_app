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
  return (notePreview(text).title.trim() || 'Новая тема').slice(0, 80).replace(/[\uD800-\uDBFF]$/, '');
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
