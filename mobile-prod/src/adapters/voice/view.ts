/**
 * Какие голосовые карточки (s.card) рисует VoiceHost, а какие — старый CardSheet.
 * VoiceHost: одно или несколько новых дел (включая дубли), одна новая подзадача или запись другого типа (C-Voice), одна правка (C-AskDelete / C-AskMove), ответ о планах (C-AskWeek/-Weekend),
 * ошибка. CardSheet: несколько записей не только из дел, несколько правок, правка карточки (editing),
 * дубликат не-дела, ручное добавление.
 * Одна и та же функция в обоих местах — карточка не теряется и не рисуется дважды.
 */
import { duplicateOf } from '@/lib/dupes';
import type { PlansAnswer } from '@/lib/plans';
import type { ChangeDraft, DraftItem, Task } from '@/lib/types';
import { canEditTask, PERSONAL, taskGroups } from '@/lib/visibility';
import { same } from '@/lib/merge';
import { occurrences } from '@/lib/recur';
import type { Clock, Snapshot } from '../snapshot';
import { deleteSheetProps, moveSheetProps } from './change';
import type { ProblemCard } from './problem';

export type VoiceTaskItem = Extract<DraftItem, { type: 'task' }>;

/** Голосовые варианты Card из хранилища (структурно) */
export type VoiceCard =
  | { source: 'voice' | 'manual' | 'edit'; transcript?: string; items: DraftItem[]; editing: boolean }
  | { source: 'voice'; transcript: string; changes: ChangeDraft[]; originalTask?: Task }
  | { source: 'voice'; transcript: string; plans: PlansAnswer }
  | ({ source: 'voice' } & ProblemCard);

export type VoiceView =
  | { kind: 'tasks'; items: VoiceTaskItem[]; transcript: string }
  | { kind: 'create'; item: DraftItem; transcript: string }
  | { kind: 'delete'; change: ChangeDraft; transcript: string }
  | { kind: 'move'; change: ChangeDraft; transcript: string }
  | { kind: 'agenda'; answer: PlansAnswer; transcript: string }
  | { kind: 'problem'; card: ProblemCard };

/** Новое дело: без id уже существующей записи */
function isNewTask(item: DraftItem): item is VoiceTaskItem {
  return item.type === 'task' && !item.id;
}

/** Что рисует VoiceHost; null — карточка не его (её рисует CardSheet) */
export function voiceView(card: VoiceCard | null, s: Snapshot, clock: Clock): VoiceView | null {
  if (!card || card.source !== 'voice') return null;
  if ('problem' in card) return { kind: 'problem', card };
  if ('plans' in card) return { kind: 'agenda', answer: card.plans, transcript: card.transcript };
  if ('changes' in card) {
    const [change, ...rest] = card.changes;
    if (!change || rest.length) return null;
    if (change.type === 'task') {
      const task = s.tasks.find(t => t.id === change.chosen);
      const transcript = card.transcript;
      if (!task) return { kind: 'problem', card: { transcript, problem: 'notFound' } };
      if (card.originalTask && !same(task, card.originalTask))
        return { kind: 'problem', card: { transcript, problem: 'info', query: 'Дело изменилось. Проверьте его и повторите команду.' } };
      if (!canEditTask(task, s.groups, s.me.id))
        return { kind: 'problem', card: { transcript, problem: 'info', query: 'Нет прав на изменение этого дела' } };
      if (change.occ && (!task.repeat || !occurrences(task, change.occ, change.occ).length))
        return { kind: 'problem', card: { transcript, problem: 'info', query: 'Этого повтора уже нет' } };
    }
    if (change.action === 'delete') return deleteSheetProps(change, s, clock) ? { kind: 'delete', change, transcript: card.transcript } : null;
    return moveSheetProps(change, s, clock) ? { kind: 'move', change, transcript: card.transcript } : null;
  }
  const { items } = card;
  // Дубли дел тоже здесь: их помечает reviewTasks
  if (!card.editing && items.length > 0 && items.every(isNewTask)) {
    const [task, ...others] = items;
    if (task?.data.parentId && !others.length) {
      const transcript = card.transcript ?? '';
      const parent = s.tasks.find((t) => t.id === task.data.parentId);
      if (!parent || parent.parentId) return { kind: 'problem', card: { transcript, problem: 'notFound' } };
      // Дубль подзадачи остаётся в окне проверки дел
      if (!reviewTasks([task], s, parent.groupId)[0]?.duplicate) return { kind: 'create', item: task, transcript };
    }
    return { kind: 'tasks', items, transcript: card.transcript ?? '' };
  }
  const [item, ...rest] = items;
  if (!item || rest.length || card.editing) return null;
  // Такая запись уже есть — старое окно с предупреждением и «Всё равно добавить»
  const dup = duplicateOf(item, { tasks: s.tasks, watch: s.watch, wishes: s.wishes, topics: s.topics, groupId: s.currentGroupId, meId: s.me.id });
  if (dup && !item.force) return null;
  return { kind: 'create', item, transcript: card.transcript ?? '' };
}

export { voiceGroup } from '@/lib/visibility';

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.!?…]+$/, '');
}

type TaskKey = { title: string; date?: string | null; time?: string | null; parentId?: string | null };

function sameTask(a: TaskKey, b: TaskKey): boolean {
  return (
    normalizeTitle(a.title) === normalizeTitle(b.title) &&
    (a.date ?? null) === (b.date ?? null) &&
    (a.time ?? null) === (b.time ?? null) &&
    (a.parentId ?? null) === (b.parentId ?? null)
  );
}

/** Дела перед сохранением: видимость для выбранной группы и пометка дублей. Исходные items не меняются */
export function reviewTasks(
  items: VoiceTaskItem[],
  s: Snapshot,
  groupId: string,
): { item: VoiceTaskItem; duplicate: boolean; visible: string[] }[] {
  const previous: { groupId: string; data: VoiceTaskItem['data'] }[] = [];

  return items.map((source) => {
    const data = { ...source.data };
    let targetGroup = groupId;

    if (data.parentId) {
      // Дочернее дело видно там же, где родитель
      const parent = s.tasks.find((t) => t.id === data.parentId);
      if (parent) {
        targetGroup = parent.groupId;
        data.share = parent.share ? { ...parent.share } : undefined;
        data.only = parent.only;
      }
    } else if (groupId === PERSONAL) {
      data.only = true;
    } else if (data.only === undefined && !data.share) {
      data.share = Object.fromEntries(s.groups.map((g) => [g.id, g.id === groupId]));
    }

    const exists =
      s.tasks.some((t) => !t.doneAt && (t.groupId === targetGroup || taskGroups(t, s.groups, s.me.id).includes(targetGroup)) && sameTask(t, data)) ||
      previous.some((p) => p.groupId === targetGroup && sameTask(p.data, data));
    previous.push({ groupId: targetGroup, data });

    return {
      item: { ...source, data },
      duplicate: exists && !source.force,
      visible: taskGroups({ createdBy: s.me.id, groupId: targetGroup, share: data.share, only: data.only }, s.groups, s.me.id),
    };
  });
}
