/**
 * Общее для видов календаря (C-Day, C-Week, C-Month, C-Year) и плана (C-Plan): срез хранилища, цвета людей,
 * верхняя панель с переключателем вида и переходы по нажатию на дело. Колбэки — на уровне модуля:
 * читают хранилище в момент нажатия, поэтому ссылки стабильны и memo-экраны не перерисовываются зря.
 */
import { listViewId } from '@/lib/visibility';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { CalendarSnapshot } from '@/adapters/calendar/events';
import { isPlan, parseKey } from '@/adapters/common/tasks';
import { useStore } from '@/lib/store';
import { WIN } from '@/ui';
import type { ID } from '@/lib/types';
import type { CalendarChromeProps, CalendarView } from '@/screens/calendar/types';
import { togglePhoneLayer } from './usePhone';
import { NO_ME, nav, openTaskEditor, toPlanGrid, useChrome, useInsets, type StoreState } from '../common';

const pickCalendar = (s: StoreState): CalendarSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  currentGroupId: listViewId(s),
  tasks: s.tasks,
});

/** Только то, что нужно календарю: хотелки, идеи и лента его не перерисовывают */
export const useCalendarSnapshot = (): CalendarSnapshot => useStore(useShallow(pickCalendar));

/** Дело по ключу «id@occ»: план — его сетка (C-Plan), иначе окно дела (открытый раз серии — occ) */
export function openTaskKey(key: string): void {
  const { id, occ } = parseKey(key);
  const tasks = useStore.getState().tasks;
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  if (isPlan(task, tasks)) toPlanGrid(id);
  else openTaskEditor(id, occ);
}

const openList = () => useStore.getState().setTasksView('list');
const changeView = (view: CalendarView) => useStore.getState().setTasksView(view);
const addAt = (date: string, time: string) => router.push(nav.taskEditor({ date, time }));
const addTask = () => router.push(nav.taskEditor({ date: useStore.getState().calendarDate }));
export const togglePerson = (id: ID) => useStore.getState().toggleCalendarPerson(id);
const toggleLayer = () => void togglePhoneLayer();

/** Верхняя панель, переключатель вида и нижняя навигация экранов календаря */
export type CalendarChrome = Required<Pick<CalendarChromeProps, 'groupLabel' | 'me' | 'hasNews' | 'insets' | 'phoneOn'>> &
  Pick<CalendarChromeProps, 'onTogglePhone'> &
  Required<
    Pick<CalendarChromeProps, 'onOpenGroup' | 'onOpenList' | 'onAdd' | 'onAddAt' | 'onOpenFeed' | 'onOpenSettings' | 'onChangeView' | 'onNavigate' | 'onRec'>
  >;

export function useCalendarChrome(): CalendarChrome {
  const { me, hasNews, groupLabel, onNavigate, onRec, onOpenFeed, onOpenSettings, onOpenGroup } = useChrome('tasks');
  // Зимой (веб) содержимое календаря ниже на WIN.calendar: над ним гирлянда и сугробы; панели каркас ставит сам
  const base = useInsets();
  const insets = useMemo(() => (WIN.calendar ? { top: base.top + WIN.calendar, bottom: base.bottom } : base), [base]);
  const phoneOn = useStore((s) => s.phoneCal.show);
  return useMemo(
    () => ({
      phoneOn,
      // В браузере календаря телефона нет — ячейки «ТЕЛ» тоже
      onTogglePhone: Platform.OS === 'web' ? undefined : toggleLayer,
      groupLabel,
      me,
      hasNews,
      insets,
      onOpenGroup,
      onOpenList: openList,
      onAdd: addTask,
      onAddAt: addAt,
      onOpenFeed,
      onOpenSettings,
      onChangeView: changeView,
      onNavigate,
      onRec,
    }),
    [phoneOn, groupLabel, me, hasNews, insets, onOpenGroup, onOpenFeed, onOpenSettings, onNavigate, onRec],
  );
}
