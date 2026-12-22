import { useShallow } from 'zustand/react/shallow';
import { useMemo } from 'react';
import { pendingCompletion } from '@/lib/activity';
import { taskGroups } from '@/lib/visibility';
import type { Snapshot } from '@/adapters/snapshot';
import { useStore } from '@/lib/store';
import type { Me } from '@/lib/types';

export type StoreState = ReturnType<typeof useStore.getState>;

/** Пока выходим из аккаунта, экран может отрисоваться ещё раз без me — адаптеры получают пустого человека */
export const NO_ME: Me = { id: '', name: '' };

/** Срез хранилища для адаптеров: те же ссылки на списки — useShallow не перерисовывает экран зря */
export const pickSnapshot = (s: StoreState): Snapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  currentGroupId: s.currentGroupId,
  tasks: s.tasks,
  wishes: s.wishes,
  watch: s.watch,
  topics: s.topics,
  ideas: s.ideas,
  overrides: s.overrides,
  reminders: s.reminders,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

export const useSnapshot = (): Snapshot => useStore(useShallow(pickSnapshot));

/** До отправки действие существует лишь на время отмены. В журнал и на диск не пишем. */
export function withCompletion(s: Snapshot, undo: StoreState['undo']): Snapshot {
  if (!undo?.completion) return s;
  const { id, occ } = undo.completion;
  const task = s.tasks.find(t => t.id === id);
  if (!task) return s;
  const visible = taskGroups(task, s.groups, s.me.id);
  const group = visible.includes(task.groupId) ? task.groupId : visible[0];
  const event = pendingCompletion(task, s.me.id, undo.at, occ, group);
  return event ? { ...s, activity: [event, ...s.activity] } : s;
}

export function useFeedSnapshot() {
  const s = useSnapshot();
  const undo = useStore(st => st.undo?.completion ? st.undo : null);
  return useMemo(() => withCompletion(s, undo), [s, undo]);
}
