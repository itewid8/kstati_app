import { listViewId } from '@/lib/visibility';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { canEditTask } from '@/lib/visibility';
import { useSelection } from '../common/useSelection';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import type { SelectAction } from '@/ui';
import { MOVE_LABELS, moveTasks, setTasksDone, taskStates, type MoveTarget } from './bulk';
import { tasksListAnchor, tasksListProps, type ListAnchor, type TasksListSnapshot } from '@/adapters/lists/tasksList';
import type { Snapshot } from '@/adapters/snapshot';
import { parseKey } from '@/adapters/common/tasks';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { TasksListScreen, type TasksView } from '@/screens/lists/TasksListScreen';
import { NO_ME, nav, signedInOnly, toPlanGrid, useChrome, useClock, useInsets, usePersonColors, type StoreState } from '../common';
import { groupPeople } from '@/adapters/common/people';
import { openQuickActions } from '../quick/quickStore';

/** Из списка — в выбранный вид календаря */
const changeView = (v: TasksView) => {
  if (v === 'day' || v === 'week') useStore.getState().openToday(v);
  else if (v !== 'list') useStore.getState().setTasksView(v);
};

const toggleSection = (id: ID) => useStore.getState().toggleSection(id);
const togglePlan = (id: ID) => useStore.getState().togglePlanOpen(id);

/** Отметка по ключу строки: «id@дата» — раз серии */
const toggleTask = (key: ID) => {
  const { id, occ } = parseKey(key);
  useStore.getState().toggleTask(id, occ);
};

const openQuick = (key: ID) => openQuickActions({ kind: 'task', ...parseKey(key) });
const openDay = (day: string) => {
  const state = useStore.getState();
  state.setCalendarDate(day);
  state.setTasksView('day');
};
const addTask = () => router.push(nav.taskEditor({}));

/** Только то, что нужно списку (и цветам людей): хотелки, идеи и «Смотреть» его не перерисовывают */
const pickList = (s: StoreState): TasksListSnapshot & Pick<Snapshot, 'users'> => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  currentGroupId: listViewId(s),
  tasks: s.tasks,
  activity: s.activity,
  activitySeen: s.activitySeen,
  collapsedSections: s.collapsedSections,
});

/** C-List: вкладка «Дела» списком (s.tasksView === 'list'); без групп сюда не попадают (app/(tabs)/tasks/index.tsx) */
export const TasksListContainer = signedInOnly(function TasksList({ scroll }: { scroll: { current: { key: string; y: number } } }) {
  const s = useStore(useShallow(pickList));
  // Список меняется раз в день, а не каждую минуту
  const { today } = useClock();
  const insets = useInsets();
  // Сохранённая прокрутка годится только для тех же пользователя, группы и дня; сверяем при монтировании
  const scrollKey = `${s.me.id}|${s.currentGroupId}|${today}`;
  useLayoutEffect(() => {
    if (scroll.current.key !== scrollKey) scroll.current.y = 0;
    scroll.current.key = scrollKey;
  }, [scroll, scrollKey]);
  const expandedPlans = useStore((st) => st.expandedPlans);
  const { groupLabel, hasNews, onPickGroup, onOpenFeed, onOpenSettings, onNavigate, onRec } = useChrome('tasks');
  const colors = usePersonColors(s);
  const hidden = useStore((st) => st.calendarHidden);
  const people = useMemo(() => groupPeople(s, colors, s.currentGroupId), [s, colors]);
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const filter = hidden.some((id) => names.has(id))
    ? people.filter((p) => !hidden.includes(p.id)).map((p) => (p.id === s.me.id ? 'Я' : p.name)).join(', ') || 'Все скрыты'
    : undefined;
  const resetFilter = () => {
    for (const id of hidden) if (names.has(id)) useStore.getState().toggleCalendarPerson(id);
  };
  // Вход в список (фокус экрана): раскладка закрепляется до следующего входа, смены группы, дня или пользователя
  const [entry, setEntry] = useState(0);
  useFocusEffect(useCallback(() => setEntry((n) => n + 1), []));
  const anchorRef = useRef<{ entry: number; anchor: ListAnchor } | null>(null);
  // Якорь дополняется при изменениях списка: новые и изменённые строки закрепляются сразу, старые — на местах
  const anchor = useMemo(() => {
    const prev = anchorRef.current;
    return tasksListAnchor(s, { today }, prev && prev.entry === entry ? prev.anchor : null);
  }, [s, today, entry]);
  // ref — только после commit
  useEffect(() => {
    anchorRef.current = { entry, anchor };
  }, [entry, anchor]);
  const data = useMemo(() => tasksListProps(s, colors, { today }, anchor, hidden, names, true), [s, colors, today, anchor, hidden, names]);
  // Выбор: дела, которые я могу менять (свои; чужие — если я создатель или админ группы), и только видимые:
  // без свёрнутых секций, шаги — лишь у раскрытых планов
  const pickable = useMemo(() => {
    const st = useStore.getState();
    const byId = new Map(st.tasks.map((t) => [t.id, t]));
    return data.sections
      .flatMap((sec): ID[] => {
        if (sec.collapsed) return [];
        return sec.items.flatMap((e): ID[] =>
          e.kind === 'plan' && expandedPlans.includes(e.id) ? [e.id, ...e.steps.map((x) => x.id)] : [e.id],
        );
      })
      .filter((key) => {
        const t = byId.get(parseKey(key).id);
        return !!t && canEditTask(t, st.groups, st.me?.id);
      });
  }, [data.sections, expandedPlans]);
  const sel = useSelection(pickable, { resetKey: scrollKey });
  const picked = sel.selected ?? [];
  const states = taskStates(picked);
  const complete = () => { setTasksDone(states.open, true); sel.cancel(); };
  const restore = () => { setTasksDone(states.done, false); sel.cancel(); };
  const deleteSelected = () => {
    if (!picked.length) return;
    const ids = new Set(picked.map((key) => parseKey(key).id));
    const children = s.tasks.filter((t) => t.parentId && ids.has(t.parentId) && !ids.has(t.id));
    openConfirm({
      title: children.length
        ? `Переместить в корзину выбранные дела (${picked.length}) и их подзадачи (${children.length})?`
        : `Переместить в корзину выбранные дела (${picked.length})?`,
      action: 'Удалить',
      onConfirm: () => { useStore.getState().deleteTasksMany(picked); sel.cancel(); },
    });
  };
  const selectActions: SelectAction[] = [
    states.open.length && states.done.length
      ? { label: 'Выполнение', n: picked.length, onPress: () => openMenu({
          title: 'Выполнение',
          actions: [
            { label: `Выполнить (${states.open.length})`, onPress: complete },
            { label: `Вернуть в работу (${states.done.length})`, onPress: restore },
          ],
        }) }
      : states.done.length
        ? { label: 'Вернуть', n: states.done.length, onPress: restore }
        : { label: 'Выполнить', n: states.open.length, onPress: complete },
    {
      label: 'Перенести',
      n: picked.length,
      onPress: () =>
        openMenu({
          title: `Перенести: ${picked.length}`,
          actions: (Object.keys(MOVE_LABELS) as MoveTarget[]).map((to) => ({ label: MOVE_LABELS[to], onPress: () => (moveTasks(picked, to), sel.cancel()) })),
        }),
    },
    { label: 'Удалить', n: picked.length, danger: true, onPress: deleteSelected },
  ];

  return (
    <TasksListScreen
      key={scrollKey}
      {...data}
      groupLabel={groupLabel}
      hasNews={hasNews}
      filter={filter}
      onResetFilter={resetFilter}
      onDay={openDay}
      today={today}
      insets={insets}
      scroll={scroll}
      onPickGroup={onPickGroup}
      onChangeView={changeView}
      onToggleSection={toggleSection}
      expandedPlans={expandedPlans}
      onTogglePlan={togglePlan}
      onToggleTask={toggleTask}
      onOpenTask={openQuick}
      onOpenPlan={toPlanGrid}
      onLongPressTask={sel.start}
      onAdd={addTask}
      onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
      selected={sel.selected}
      pickable={pickable}
      allSelected={sel.allSelected}
      onToggleSelect={sel.toggle}
      onSelectAll={sel.selectAll}
      onCancelSelect={sel.cancel}
      selectActions={selectActions}
    />
  );
});
