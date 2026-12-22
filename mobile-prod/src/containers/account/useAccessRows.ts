import { useMemo } from 'react';
import { taskWhen } from '@/lib/dates';
import { useStore } from '@/lib/store';
import type { AccessRow } from '@/screens/account/GroupAccess';

export function useAccessRows(): AccessRow[] {
  const me = useStore(s => s.me?.id);
  const tasks = useStore(s => s.tasks);
  return useMemo(() => tasks.filter(t => t.createdBy === me)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || (a.time ?? '').localeCompare(b.time ?? ''))
    .map(t => ({ id: t.id, title: t.title, detail: taskWhen(t.date, t.time) || 'Без даты',
      done: !!t.doneAt, only: !!t.only })), [me, tasks]);
}
