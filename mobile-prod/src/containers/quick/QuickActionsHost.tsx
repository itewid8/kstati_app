/**
 * Быстрые действия по удержанию записи (C-QuickTask / -Wish / -Watch / -Idea) поверх всех экранов: один хост
 * в корневом макете, рядом с VoiceHost. Запись — из useQuick (экраны зовут hold* из onLongPress*), данные окна —
 * адаптер quickView, действия — actions.ts. Запись пропала (удалили, синхронизация) — окно закрывается.
 * Android «назад» закрывает окно (из окна даты — возврат в карточку). ДАТА… — окно даты вместо карточки.
 * После редактора дела/плана на исходном пути окно открывается снова, если запись жива.
 */
import { genitive } from '@/adapters/common/ru';
import { remindSummary } from '@/adapters/editors/labels';
import { mySpecs } from '@/adapters/editors/panels';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { quickView, type QuickSnapshot, type QuickTarget } from '@/adapters/quick';
import type { IsoDate } from '@/lib/calendarLayout';
import { occurrences } from '@/lib/recur';
import { taskRef } from '@/lib/linked';
import { PERSONAL } from '@/lib/visibility';
import { timeSpan } from '@/adapters/common/when';
import { longDate } from '@/lib/dates';
import { periodText } from '@/adapters/voice/labels';
import { isDone } from '@/adapters/calendar/events';
import { colorOf } from '@/adapters/common/people';
import { useStore } from '@/lib/store';
import { useTheme } from '@/ui';
import type { Task, User } from '@/lib/types';
import { QuickActionsSheet, type QuickTileKey } from '@/screens/quick';
import { nav, NO_ME, useClock, useInsets, usePersonColors, useSignedIn, type StoreState } from '../common';
import { usePlanTransfer } from './usePlanTransfer';
import { toPlanGrid } from '../common/go';
import { UntilSheet } from '../editors/EditorSheets';
import { openSyncIssues } from '../account/syncIssues';
import { LinksContainer } from '../links/LinksContainer';
import { moveOccurrence, runDelete, runSegment, runTile, type DatePick } from './actions';
import { closeQuickActions, reopenQuickActions, useQuick } from './quickStore';

/** Окно даты раза серии: раньше любой даты не ограничиваем */
const ANY_DAY = '1970-01-01';

/** Редактор дела или плана, куда ведёт ПРАВИТЬ */
const EDIT_PATH = /^\/edit\/(task|plan)\/[^/]+$/;

type TaskTarget = Extract<QuickTarget, { kind: 'task' }>;

/**
 * Куда вернуться после редактора. Раз серии исчез — не он; если его сохранили отдельным делом («только этот раз»),
 * то это дело, когда оно одно и того же владельца. Иначе — исходная запись (quickView сам отсеет удалённую)
 */
const backTarget = (tasks: readonly Task[], t: TaskTarget): TaskTarget | null => {
  const task = tasks.find((x) => x.id === t.id);
  const occ = t.occ;
  if (!task || !occ || !task.repeat || occurrences(task, occ, occ).length) return t;
  const copies = tasks.filter((x) => {
    const o = x.seriesOrigin;
    return x.id !== task.id && o?.id === task.id && o.date === occ;
  });
  return copies.length === 1 && copies[0].createdBy === task.createdBy ? { kind: 'task', id: copies[0].id } : null;
};

const pickQuick = (s: StoreState): QuickSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  tasks: s.tasks,
  wishes: s.wishes,
  watch: s.watch,
  topics: s.topics,
  ideas: s.ideas,
});

/** «Вс, 20 декабря · 15:30»; многодневное — обычная подпись периода */
const cardWhen = (t: Task): string => {
  if (!t.date || (t.endDate && t.endDate !== t.date)) return periodText(t);
  const time = timeSpan(t.time, t.endTime);
  return time ? `${longDate(t.date)} · ${time}` : longDate(t.date);
};

/** «Олега», «Лены»; имени нет — «участника» */
const nameOf = (u?: User) => (u ? genitive(u.name, u.gender) : 'участника');

export const QuickActionsHost = () => {
  const { choose, transferSheet } = usePlanTransfer();
  const target = useQuick((q) => q.target);
  const lift = useQuick((q) => q.lift);
  const moveUndo = useQuick((q) => q.moveUndo);
  const pathname = usePathname();
  const signedIn = useSignedIn();
  const s = useStore(useShallow(pickQuick));
  const overrides = useStore((st) => st.overrides);
  const reminders = useStore((st) => st.reminders);
  const offline = useStore((st) => st.net === 'offline');
  const { today } = useClock();
  const insets = useInsets();
  const colors = usePersonColors(s);
  const [pick, setPick] = useState<DatePick | null>(null);

  const view = useMemo(
    () => (target && signedIn ? quickView(s, colors, { today, offline }, target) : null),
    [target, signedIn, s, colors, today, offline],
  );
  // Связывать можно только дело, которое можно править
  const linkTask = view?.kind === 'task' ? view.task : null;
  const linkSelf = useMemo(() => (linkTask ? taskRef(linkTask) : null), [linkTask]);
  const editTile = view?.kind === 'task' ? view.sheet.tiles.find((t) => t.key === 'edit') : undefined;
  const quarantine = useStore((st) => st.quarantine);
  const unsent = useMemo(() => {
    const op = linkTask ? quarantine.find((q) => q.state === 'done' && q.op.op === 'task.put' && q.op.task.id === linkTask.id)?.op : undefined;
    return op?.op === 'task.put' ? op.task.note?.trim() || op.task.title : null;
  }, [quarantine, linkTask]);
  const { person } = useTheme();
  const latest = useRef(view);
  latest.current = view;

  // Записи больше нет (или вышли из аккаунта) — закрыть
  useEffect(() => {
    if (target && !view) closeQuickActions();
  }, [target, view]);

  const picked = useRef(pick);
  picked.current = pick;
  const open = !!view;
  // Окно закрылось (удалили, вышли из аккаунта) — окно даты тоже
  useEffect(() => {
    if (!open) setPick(null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (picked.current) setPick(null);
      else closeQuickActions();
      return true;
    });
    return () => sub.remove();
  }, [open]);

  // ПРАВИТЬ: после /edit/task|plan/<id> возврат на исходный путь — открыть снова, если запись жива
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const meId = useRef(s.me.id);
  meId.current = s.me.id;
  const back = useRef<{ target: TaskTarget; from: string; me: QuickSnapshot['me']['id']; entered: boolean; priorUndo: StoreState['undo'] } | null>(null);
  useEffect(() => {
    const b = back.current;
    if (!b) return;
    // Вышли из аккаунта, открыли другое окно или ушли на другой путь — не возвращаться
    if (!signedIn || target || s.me.id !== b.me) back.current = null;
    else if (EDIT_PATH.test(pathname)) b.entered = true;
    else if (pathname !== b.from) back.current = null;
    else if (b.entered) {
      back.current = null;
      // После сохранения с отметкой оставить доступной отмену обоих изменений.
      const undo = useStore.getState().undo;
      if (undo !== b.priorUndo && undo?.taskEdit === b.target.id) return;
      const next = backTarget(s.tasks, b.target);
      if (next && quickView(s, colors, { today }, next)) reopenQuickActions(next);
    }
  }, [pathname, signedIn, target, s, colors, today]);

  const onTile = useCallback((key: QuickTileKey) => {
    const v = latest.current;
    if (!v) return;
    const t = useQuick.getState().target;
    back.current =
      key === 'edit' && t?.kind === 'task' ? { target: t, from: pathRef.current, me: meId.current, entered: false, priorUndo: useStore.getState().undo } : null;
    if (v.kind === 'task' && key === 'plan') {
      closeQuickActions();
      return choose('pickPlan', v.task.id, () => runTile(v, 'plan'), toPlanGrid);
    }
    runTile(v, key);
  }, [choose]);
  const onSegment = useCallback((key: string) => {
    const v = latest.current;
    if (!v) return;
    const next = runSegment(v, key);
    if (next) setPick(next);
  }, []);
  const promoteNote = useCallback(() => {
    const v = latest.current;
    if (v?.kind !== 'idea' || !v.own || v.idea.topicId) return;
    const st = useStore.getState();
    if (st.me?.id !== v.idea.ownerId || !st.promoteNote(v.idea.id)) return;
    closeQuickActions();
    // Из открытого редактора остаёмся в нём, из списка переходим к основной заметке.
    if (!pathRef.current.startsWith('/note/')) router.push(nav.note(v.idea.id));
  }, []);
  const onDelete = useCallback(() => {
    const v = latest.current;
    if (v) runDelete(v);
  }, []);
  const closePick = useCallback(() => setPick(null), []);
  const onUndo = useCallback(() => {
    const undo = useQuick.getState().moveUndo;
    if (!undo) return;
    useQuick.setState({ moveUndo: null });
    undo();
  }, []);
  // Окно даты само закрывается после выбора (onClose)
  const onPickDate = useCallback((date: IsoDate) => {
    if (picked.current) moveOccurrence(picked.current, date);
  }, []);

  return (
    <>
      {view && !pick ? (
        <QuickActionsSheet
          {...view.sheet}
          film={view.kind === 'watch' ? {
            item: view.item,
            group: s.groups.find((g) => g.id === view.item.groupId)?.name ?? '—',
            author: view.item.addedBy === s.me.id ? 'Я' : s.users.find((u) => u.id === view.item.addedBy)?.name ?? '—',
          } : undefined}
          wish={view.kind === 'wish' ? { own: view.own, received: !!view.wish.receivedAt, ownerOf: nameOf(s.users.find((u) => u.id === view.wish.ownerId)), color: person(colorOf(colors, view.wish.ownerId)) } : undefined}
          task={view.kind === 'task' ? {
            locked: editTile || view.task.createdBy === s.me.id ? undefined : `${unsent ? 'Теперь менять' : 'Менять'} дело могут только автор и администраторы группы.`,
            remind: remindSummary(mySpecs({ time: view.shown.time, mine: overrides[view.task.id], shared: view.shown.reminders ?? null }, reminders), view.shown.time) ?? undefined,
            unsent: unsent ? { text: unsent, onPress: openSyncIssues } : undefined,
            note: view.shown.note,
            period: cardWhen(view.shown),
            done: isDone(view.shown),
            group: view.shown.groupId === PERSONAL ? 'Личное' : s.groups.find((g) => g.id === view.shown.groupId)?.name ?? '',
            links: linkSelf && editTile ? <LinksContainer compact self={linkSelf} disabled={editTile.disabled} /> : undefined,
          } : undefined}
          lift={lift}
          bottomInset={insets.bottom}
          onPromoteNote={view.kind === 'idea' && view.own && !view.idea.topicId ? promoteNote : undefined}
          onTile={onTile}
          onSegment={onSegment}
          onClose={closeQuickActions}
          onDelete={onDelete}
          onUndo={moveUndo && target?.kind === 'task' ? onUndo : undefined}
        />
      ) : null}
      {transferSheet}
      <UntilSheet
        visible={open && !!pick}
        until={pick ? pick.date ?? today : null}
        from={ANY_DAY}
        today={today}
        bottomInset={insets.bottom}
        onPick={onPickDate}
        onClose={closePick}
      />
    </>
  );
};
