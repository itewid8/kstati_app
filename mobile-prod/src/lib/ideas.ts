/**
 * Идеи: порядок тем, правка идеи и меню темы. Действия с идеей (в дела, копия, в тему, удалить) — окно быстрых
 * действий по удержанию (src/containers/quick).
 */
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { toTab } from '@/containers/common/go';
import { folderTree } from './folders';
import { useStore } from './store';
import { INBOX, type ID, type Idea, type Topic } from './types';

/** Когда в теме что-то происходило: последняя идея, иначе создание темы */
export function lastActivity(t: Topic, ideas: Idea[]): string {
  return ideas.reduce((m, i) => (i.topicId === t.id && i.createdAt > m ? i.createdAt : m), t.createdAt);
}

/** Темы — свежие сверху */
export function sortTopics(topics: Topic[], ideas: Idea[]): Topic[] {
  return [...topics].sort((a, b) => lastActivity(b, ideas).localeCompare(lastActivity(a, ideas)));
}

/** Идеи темы (или «Без темы» — мои идеи без темы), новые сверху */
export function ideasOf(ideas: Idea[], topicId: ID, meId: ID): Idea[] {
  const list = topicId === INBOX ? ideas.filter((i) => i.ownerId === meId && !i.topicId) : ideas.filter((i) => i.topicId === topicId);
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Правка своей идеи: текст и тема */
export function editIdea(idea: Idea) {
  useStore.getState().setCard({
    source: 'edit',
    editing: true,
    items: [{ key: idea.id, id: idea.id, type: 'idea', data: { title: idea.text, topicId: idea.topicId, newTopic: null } }],
  });
}

/**
 * Удалить темы. Внутри есть заметки — сначала вопрос: они удалятся тоже («ОТМЕНА» или «УДАЛИТЬ ВСЁ»).
 * onDone — после удаления (уйти с экрана темы, выйти из выбора)
 */
export function deleteTopicsAsk(ids: readonly ID[], onDone?: () => void) {
  const s = useStore.getState();
  const owner = s.me?.id;
  const topics = s.topics.filter((t) => t.ownerId === owner && ids.includes(t.id));
  if (!topics.length) return;
  const tree = folderTree(s.topics, topics.map((t) => t.id), owner);
  const folders = tree.size - topics.length;
  const notes = s.ideas.filter((i) => i.ownerId === owner && !!i.topicId && tree.has(i.topicId)).length;
  const run = () => {
    // Пока окно было открыто, мог войти другой пользователь
    if (useStore.getState().me?.id !== owner) return;
    useStore.getState().deleteTopics(topics.map((t) => t.id));
    onDone?.();
  };
  if (!folders && !notes) return run();
  const what = topics.length === 1 ? `папку «${topics[0]!.title}»` : `папки (${topics.length})`;
  const inside = [...(folders ? [`папок — ${folders}`] : []), ...(notes ? [`заметок — ${notes}`] : [])].join(', ');
  // Окно меню только что закрылось — новое открываем следом
  setTimeout(() => openConfirm({ title: `Удалить ${what}? Всё внутри тоже удалится: ${inside}`, action: 'Удалить всё', onConfirm: run }), 250);
}

/** Меню своей темы (название правится прямо в заголовке темы): открыть группам, выбрать заметки, в архив, удалить */
export function topicMenu(t: Topic, onShare: () => void, onSelect?: () => void) {
  const s = useStore.getState();
  openMenu({
    title: t.title,
    actions: [
      { label: 'Открыть группам', onPress: () => setTimeout(onShare, 250) },
      ...(onSelect ? [{ label: 'Выбрать заметки', onPress: onSelect }] : []),
      { label: t.archivedAt ? 'Вернуть из архива' : 'В архив', onPress: () => s.archiveTopic(t.id, !t.archivedAt) },
      {
        label: 'Удалить папку',
        danger: true,
        onPress: () => deleteTopicsAsk([t.id], () => toTab('ideas')),
      },
    ],
  });
}

