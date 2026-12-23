import React, { useRef } from 'react';
import { GroupGate } from '@/containers/account/OnboardingContainer';
import { CalendarContainer } from '@/containers/calendar/CalendarContainer';
import { TasksListContainer } from '@/containers/lists/TasksListContainer';
import { useStore } from '@/lib/store';

/**
 * «Дела»: список (C-List) или календарь (C-Day / Week / Month / Year) — вид хранится в s.tasksView.
 * Дела живут в группе: без групп вместо любого вида — объяснение с созданием / вступлением (как «Смотреть»)
 */
export default function TasksTab() {
  // Прокрутка списка переживает переход в календарь и обратно
  const scroll = useRef({ key: '', y: 0 });
  const list = useStore((s) => s.tasksView === 'list');
  const hasGroups = useStore((s) => s.groups.length > 0);
  if (!hasGroups) return <GroupGate tab="tasks" />;
  return list ? <TasksListContainer scroll={scroll} /> : <CalendarContainer />;
}
