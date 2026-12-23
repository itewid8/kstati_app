/**
 * Действия окна быстрых действий: плитки, ряд «ПЕРЕНЕСТИ» / «В ТЕМУ», УДАЛИТЬ. Сначала окно закрывается, потом —
 * действие хранилища, переход или следующее окно (меню удаления серии, старая карточка правки).
 * Что меняет списки без своей отмены (перенос, «в дела», тема), получает «ОТМЕНИТЬ» в нижнем сообщении.
 */
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { shiftDay } from '@/adapters/calendar/events';
import { seriesOptions, type SeriesScopeKey } from '@/adapters/common/series';
import { wishKey } from '@/adapters/lists/wishes';
import {
  NO_TOPIC,
  giftTaskTitle,
  isMoveKey,
  moveChange,
  moveToDate,
  splitIdea,
  taskClipText,
  undatedTask,
  type QuickIdeaView,
  type QuickTarget,
  type QuickTaskView,
  type QuickView,
  type QuickWatchView,
  type QuickWishView,
} from '@/adapters/quick';
import type { IsoDate } from '@/lib/calendarLayout';
import { longDate, taskWhen } from '@/lib/dates';
import { uid } from '@/lib/ids';
import { same } from '@/lib/merge';
import { notePlain } from '@/lib/note';
import { dayNo, instance, occurrences } from '@/lib/recur';
import { useStore } from '@/lib/store';
import type { ChangePatch, ID, Task, TaskDraft } from '@/lib/types';
import { captureList, isEmptyUndo, revertList, type ListUndo } from '@/lib/undo';
import { canEditTask } from '@/lib/visibility';
import type { QuickTileKey } from '@/screens/quick';
import { toPlanGrid } from '../common/go';
import { nav } from '../common/nav';
import { applySeriesMove } from '../lists/bulk';
import { openItem } from '../lists/WatchContainer';
import { openWish } from '../lists/WishesContainer';
import { closeQuickActions, useQuick } from './quickStore';

/** Дело для окна даты в хосте: раз серии (occ) или само дело / план; date — показанный день (начальный в окне) */
export type DatePick = { id: ID; occ: IsoDate | null; date: IsoDate | null };

type Lists = Pick<ReturnType<typeof useStore.getState>, 'tasks' | 'wishes' | 'watch' | 'ideas'>;
type Plan = { [K in keyof Lists]: ListUndo<Lists[K][number]> };

type Overrides = Record<ID, string[]>;

/** id записей, которые затронуло действие */
const touchedIds = (u: ListUndo<{ id: ID }>): ID[] => [...u.removed.map((r) => r.item.id), ...u.added, ...u.changed.map((c) => c.before.id)];

/** Затронутые записи с тех пор не менялись (новый массив с теми же значениями — не помеха) */
const sameRecs = (now: readonly { id: ID }[], was: readonly { id: ID }[], ids: ID[]): boolean => {
  if (now === was || !ids.length) return true;
  const a = new Map(now.map((x) => [x.id, x]));
  const b = new Map(was.map((x) => [x.id, x]));
  return ids.every((id) => same(a.get(id), b.get(id)));
};

type Recorded = { restore: () => void; fresh: () => boolean };

/** Правка с «ОТМЕНИТЬ»; then — после отката. Ничего не поменялось — null. fresh — затронутое с тех пор не меняли */
const recordUndo = (label: string, run: () => void, then?: () => void): Recorded | null => {
  const before = useStore.getState();
  run();
  const after = useStore.getState();
  const plan: Plan = {
    tasks: captureList(before.tasks, after.tasks),
    wishes: captureList(before.wishes, after.wishes),
    watch: captureList(before.watch, after.watch),
    ideas: captureList(before.ideas, after.ideas),
  };
  const bo: Overrides = before.overrides;
  const ao: Overrides = after.overrides;
  // Личные напоминания дел, которые поменяло действие (только их и откатываем)
  const ovKeys = [...new Set([...Object.keys(bo), ...Object.keys(ao)])].filter((k) => !same(bo[k], ao[k]));
  if (isEmptyUndo(plan.tasks) && isEmptyUndo(plan.wishes) && isEmptyUndo(plan.watch) && isEmptyUndo(plan.ideas) && !ovKeys.length) return null;
  const remind = [...new Set([...ovKeys, ...touchedIds(plan.tasks)])];
  /** Тот же пользователь, затронутые записи и их напоминания с тех пор не меняли (посторонние списки не в счёт) */
  const intact = (): boolean => {
    const cur = useStore.getState();
    return (
      cur.me?.id === before.me?.id &&
      sameRecs(cur.tasks, after.tasks, touchedIds(plan.tasks)) &&
      sameRecs(cur.wishes, after.wishes, touchedIds(plan.wishes)) &&
      sameRecs(cur.watch, after.watch, touchedIds(plan.watch)) &&
      sameRecs(cur.ideas, after.ideas, touchedIds(plan.ideas)) &&
      remind.every((k) => same(cur.overrides[k], ao[k]))
    );
  };
  const at = Date.now();
  let done = false;
  const restore = (): void => {
    // Тот же откат второй раз (сообщение и «ОТМЕНИТЬ» в окне) ничего не делает
    if (done) return;
    done = true;
    const cur = useStore.getState();
    // Наше «ОТМЕНИТЬ», в том числе обёрнутое снаружи (pageOnUndo); чужое не трогаем
    const clear = cur.undo && (cur.undo.restore === restore || (cur.undo.at === at && cur.undo.label === label)) ? { undo: null } : null;
    // Сменился пользователь — не восстанавливаем; с then (окно на перенесённом) — только пока затронутое не меняли
    if (cur.me?.id !== before.me?.id || (then && !intact())) {
      if (clear) useStore.setState(clear);
      if (cur.me?.id === before.me?.id) cur.notice('Не отменить: уже есть новые изменения');
      return;
    }
    const tasks = revertList(cur.tasks, plan.tasks);
    const wishes = revertList(cur.wishes, plan.wishes);
    const watch = revertList(cur.watch, plan.watch);
    const ideas = revertList(cur.ideas, plan.ideas);
    // Напоминание откатываем, только если в нём всё ещё значение действия
    let overrides: Overrides = cur.overrides;
    for (const k of ovKeys) {
      if (!same(cur.overrides[k], ao[k])) continue;
      const next = { ...overrides };
      const b = bo[k];
      if (b === undefined) delete next[k];
      else next[k] = b;
      overrides = next;
    }
    useStore.setState({ tasks, wishes, watch, ideas, ...(overrides !== cur.overrides ? { overrides } : null), ...clear });
    then?.();
  };
  const fresh = (): boolean => !done && intact();
  useStore.setState({ undo: { label, at, restore } });
  return { restore, fresh };
};

/** Выполнить правку и предложить «ОТМЕНИТЬ»: откатываются только затронутые записи (чужие правки остаются) */
export const withUndo = (label: string, run: () => void): void => void recordUndo(label, run);

/** Новое дело без даты в текущей группе; групп нет — сообщение */
const addTask = (data: TaskDraft): boolean => {
  let created = false;
  withUndo('Добавлено в дела', () => {
    const saved = useStore.getState().saveItems([{ key: uid(), type: 'task', data }]);
    created = saved.length > 0;
    if (!saved.length) useStore.getState().notice('Нет группы');
  });
  return created;
};

export const addWatchTask = (title: string) => addTask(undatedTask(title));

/* ---------- Дело ---------- */

/** Текст — в буфер обмена */
const toClipboard = (text: string): void => {
  void Clipboard.setStringAsync(text)
    .then(() => useStore.getState().notice('Скопировано'))
    .catch(() => useStore.getState().notice('Не скопировалось'));
};

type TaskTarget = Extract<QuickTarget, { kind: 'task' }>;

/** Окно открыто на этом деле (без occ в target показан ближайший раз — он и пришёл) */
const isTarget = (t: QuickTarget | null, id: ID, occ: IsoDate | null): t is TaskTarget =>
  t?.kind === 'task' && t.id === id && (t.occ ?? occ) === occ;

/** Раз ещё есть: у серии — по расписанию (occurrences); у обычного дела раза нет */
const hasOcc = (t: Task, occ: IsoDate | null): boolean =>
  t.repeat && t.date ? !!occ && occurrences(t, occ, occ).length > 0 : !occ;

/** Открытое дело, которое можно перенести: окно ещё на нём, вид свежий (seen), есть права, раз на месте */
const openTask = (id: ID, occ: IsoDate | null, seen?: Task): { task: Task; from: TaskTarget } | null => {
  const from = useQuick.getState().target;
  // Окно закрыли или открыли другое — переносить нечего
  if (!isTarget(from, id, occ)) return null;
  const st = useStore.getState();
  const me = st.me?.id;
  const task = st.tasks.find((t) => t.id === id);
  // Серию (и копию её раза) переносит только владелец серии: canEditTask пропускает админа
  const series = task?.repeat ? task : task?.seriesOrigin ? (st.tasks.find((t) => t.id === task.seriesOrigin?.id) ?? task) : null;
  if (me && series && series.createdBy !== me) {
    st.notice('Не перенести: чужая серия');
    return null;
  }
  if (!task || !me || (seen && !same(task, seen)) || !canEditTask(task, st.groups, me) || !hasOcc(task, occ)) {
    st.notice('Не удалось перенести: дело изменилось');
    return null;
  }
  return { task, from };
};

/**
 * Перенос открытого дела без закрытия окна. Раз серии становится копией (seriesOrigin) — окно переходит на неё.
 * «ОТМЕНИТЬ» (сообщение или moveUndo окна) откатывает один раз и возвращает окно на исходный раз
 */
const moveOpen = ({ task, from }: { task: Task; from: TaskTarget }, occ: IsoDate | null, patch: ChangePatch): void => {
  const ids = new Set(useStore.getState().tasks.map((t) => t.id));
  let to: TaskTarget = from;
  let copyId: ID | null = null;
  // После отката: окно всё ещё на перенесённом и копии нет — снова исходный id/occ
  const back = (): void => {
    if (useQuick.getState().target !== to) return;
    const tasks = useStore.getState().tasks;
    if (copyId && tasks.some((x) => x.id === copyId)) return;
    const t = tasks.find((x) => x.id === from.id);
    if (!t || !hasOcc(t, occ)) return;
    useQuick.setState({ target: from, lift: null, moveUndo: null });
  };
  const when = taskWhen(patch.date ?? null, patch.time ?? null);
  const undo = recordUndo(
    when ? `Перенесено · ${when}` : 'Перенесено',
    () => useStore.getState().applyChanges([moveChange(task, occ, patch)]),
    back,
  );
  if (!undo) return;
  if (occ) {
    const copy = useStore.getState().tasks.find((t) => !ids.has(t.id) && t.seriesOrigin?.id === task.id && t.seriesOrigin?.date === occ);
    if (copy) {
      copyId = copy.id;
      to = { kind: 'task', id: copy.id };
    }
  } else if (task.seriesOrigin) {
    // Копию вернули в серию: она исчезла — окно на ожившем разе серии
    const o = task.seriesOrigin;
    const tasks = useStore.getState().tasks;
    const series = tasks.find((t) => t.id === o.id);
    if (!tasks.some((t) => t.id === task.id) && series && hasOcc(series, o.date)) to = { kind: 'task', id: o.id, occ: o.date };
  }
  // Только последний перенос и только пока списки не менялись
  const moveUndo = (): void => {
    if (undo.fresh()) return undo.restore();
    useQuick.setState({ moveUndo: null });
    useStore.getState().notice('Не отменить: уже есть новые изменения');
  };
  useQuick.setState({ target: to, lift: null, moveUndo });
};

const taskTile = (v: QuickTaskView, key: QuickTileKey): void => {
  const st = useStore.getState();
  const { task, occ } = v;
  switch (key) {
    case 'done':
      return st.toggleTask(task.id, occ ?? undefined);
    case 'edit':
      // План правится в окне плана (период, подзадачи)
      if (v.planId === task.id) return void router.push(nav.planEditor(task.id));
      return void router.push(nav.taskEditor(occ ? { id: task.id, occ } : { id: task.id }));
    case 'plan':
      // Как «Сделать планом» в окне дела: окно плана, поверх — новая подзадача
      router.push(nav.planEditor(task.id));
      return void router.push(nav.taskEditor({ parentId: task.id, date: task.date }));
    case 'openPlan':
      if (v.planId) toPlanGrid(v.planId);
      return;
    case 'remind':
      // Чужое дело: окно дела только с моими напоминаниями
      return void router.push(nav.taskEditor({ ...(occ ? { id: task.id, occ } : { id: task.id }), field: 'remind' }));
    case 'copy':
      return toClipboard(taskClipText(task, st.tasks.filter((k) => k.parentId === task.id)));
    default:
      return;
  }
};

/** Раз серии — сначала спросить, какие повторы перенести; обычное дело переносится сразу */
const moveAsk = (open: { task: Task; from: TaskTarget }, occ: IsoDate | null, patch: ChangePatch): void => {
  const { task } = open;
  if (!occ || !task.repeat) return moveOpen(open, occ, patch);
  const shown = instance(task, occ);
  const date = patch.date ?? occ;
  const time = patch.time ?? shown.time;
  const mins = (t: string | null | undefined) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 0);
  const days = dayNo(date) - dayNo(occ);
  const minutes = shown.time ? mins(time) - mins(shown.time) : 0;
  const run = (scope: SeriesScopeKey) => () => {
    if (scope === 'one') return moveOpen(open, occ, patch);
    const at = useStore.getState().calendarDate;
    applySeriesMove(`${task.id}@${occ}`, days, minutes, at, at, scope, task);
  };
  const { options, days: strip, when } = seriesOptions(task, occ, occ === task.date ? ['one', 'all'] : ['one', 'following', 'all'], 'move');
  useStore.getState().setMenu({
    title: 'Перенос дела',
    choice: { lead: { title: task.title, meta: when, change: [date !== occ ? longDate(date) : '', time && time !== shown.time ? time : ''].filter(Boolean).join(' · ') || undefined }, days: strip, hint: 'Остальные даты не изменятся.' },
    actions: options.map(({ scope, ...o }) => ({ ...o, onPress: run(scope) })),
  });
};

/** ПЕРЕНЕСТИ открытого дела без закрытия окна; ДАТА… — вернёт дело для окна даты (любое, и план, и раз серии) */
const taskSegment = (v: QuickTaskView, key: string): DatePick | null => {
  if (!isMoveKey(key)) return null;
  const open = openTask(v.task.id, v.occ, v.task);
  if (!open) return null;
  if (key === 'date') return { id: v.task.id, occ: v.occ, date: v.shown.date ?? null };
  const patch = v.moves[key];
  if (patch) moveAsk(open, v.occ, patch);
  return null;
};

/** Выбран день в окне даты: дело или раз серии — на этот день, время и длительность прежние */
export const moveOccurrence = (pick: DatePick, date: IsoDate): void => {
  const open = openTask(pick.id, pick.occ);
  if (!open) return;
  const patch = moveToDate(pick.occ ? instance(open.task, pick.occ) : open.task, date);
  if (patch) moveAsk(open, pick.occ, patch);
};

/** Серия — спросить, как в окне дела: только этот раз / этот и все следующие / все повторы */
const deleteTask = (v: QuickTaskView): void => {
  const st = useStore.getState();
  const { task, occ } = v;
  if (!occ) return st.deleteTask(task.id);
  const run = {
    one: () => useStore.getState().deleteTask(task.id, occ),
    following: () => useStore.getState().endSeries(task.id, shiftDay(occ, -1)),
    all: () => useStore.getState().deleteTask(task.id),
  };
  const { options, days, doneCount, when } = seriesOptions(task, occ, occ === task.date ? ['one', 'all'] : ['one', 'following', 'all'], 'delete');
  st.setMenu({
    title: 'Удаление дела',
    choice: { lead: { title: task.title, meta: when }, days, hint: doneCount ? `В серии отмечено выполненными: ${doneCount}. При удалении всей серии отметки исчезнут.` : 'Удаление можно отменить сразу после него.' },
    actions: options.map(({ scope, ...o }) => ({ ...o, danger: true, onPress: run[scope] })),
  });
};

/* ---------- Хотелка, «Смотреть», идея ---------- */

/** Пользователь и желание те же, что в карточке. Владельцу о смене дарителя не сообщаем */
const wishFresh = (v: QuickWishView): boolean => {
  const st = useStore.getState();
  const now = st.wishes.find((w) => w.ownerId === v.wish.ownerId && w.id === v.wish.id);
  const ok =
    st.me?.id === v.meId &&
    !!now &&
    !!now.receivedAt === !!v.wish.receivedAt &&
    (v.own || (now.giftedBy ?? null) === (v.wish.giftedBy ?? null));
  if (!ok) st.notice('Не получилось: желание изменилось');
  return ok;
};

const wishTile = (v: QuickWishView, key: QuickTileKey): void => {
  const st = useStore.getState();
  const { wish } = v;
  switch (key) {
    case 'gift': {
      const mine = wish.giftedBy === v.meId;
      // Своё, полученное и выбранное другим не трогаем
      if (v.own || wish.receivedAt || (wish.giftedBy && !mine) || !wishFresh(v)) return;
      if (st.net === 'offline') return void st.notice('Нет сети: выбор подарка недоступен');
      void st.giftWish(wish.ownerId, wish.id, !mine).then((err) => {
        const cur = useStore.getState();
        if (err && cur.me?.id === v.meId) cur.notice(err);
      });
      return;
    }
    case 'received': {
      if (!v.own || !wishFresh(v)) return;
      const next = !wish.receivedAt;
      return withUndo(next ? 'Получено' : 'Возвращено в желания', () => useStore.getState().setReceived(wish.id, next));
    }
    case 'link':
      if (v.link) Linking.openURL(v.link).catch(() => {});
      return;
    case 'toTask':
      return void addTask(undatedTask(giftTaskTitle(wish.title), v.link ?? ''));
    case 'edit':
      return openWish(wishKey(wish));
    default:
      return;
  }
};

const watchTile = (v: QuickWatchView, key: QuickTileKey): void => {
  const { item } = v;
  switch (key) {
    case 'watched':
      return withUndo(item.watchedAt ? 'Снова в очереди' : 'Посмотрели', () => useStore.getState().toggleWatched(item.id));
    case 'edit':
      return openItem(item.id);
    case 'toTask':
      return void addWatchTask(item.title);
    default:
      return;
  }
};

/** Идея в другую тему или «Без темы» (как правка в карточке идеи) */
// shown — группы темы, о которых уже предупредили (подтверждение в меню)
const moveIdea = (v: QuickIdeaView, key: string, shown = ''): void => {
  const st = useStore.getState();
  const topicId = key === NO_TOPIC ? null : key;
  const topic = topicId ? st.topics.find((t) => t.id === topicId) : undefined;
  // Корневая заметка темы переносится отдельной командой в редакторе
  if (st.topics.some((t) => t.id === v.idea.id)) return void st.notice('Заметку темы можно перенести только в редакторе');
  const me = st.me?.id;
  const idea = st.ideas.find((i) => i.id === v.idea.id);
  if (!me || !idea || idea.ownerId !== me || (topicId && topic?.ownerId !== me)) {
    return void st.notice('Не перенести: нет прав или запись изменилась');
  }
  if (idea.topicId === topicId) return;
  const seen = topic ? [...topic.groupIds].sort().join() : '';
  if (topic && seen && seen !== shown) {
    const names = topic.groupIds.map((id) => st.groups.find((g) => g.id === id)?.name ?? 'другая группа');
    return void st.setMenu({
      title: `Перенести в «${topic.title}»? Заметку увидят группы: ${[...new Set(names)].join(', ')}`,
      actions: [{ label: 'Перенести', danger: true, onPress: () => moveIdea(v, key, seen) }],
    });
  }
  withUndo(topic ? `Перенесено в «${topic.title}»` : 'Перенесено в «Без темы»', () =>
    useStore.getState().saveItems([{ key: idea.id, id: idea.id, type: 'idea', data: { title: idea.text, topicId, newTopic: null } }]),
  );
};

const ideaTile = (v: QuickIdeaView, key: QuickTileKey): void => {
  const { idea, own } = v;
  switch (key) {
    case 'edit':
      if (own) router.push(nav.note(idea.id));
      return;
    case 'toTask': {
      const { title, note } = splitIdea(idea.text);
      // Личный черновик в редакторе: дело появится только по «СОХРАНИТЬ»
      useStore.getState().setEditorSeed({ ...undatedTask(title, note), only: true, share: {} });
      return void router.push(nav.taskEditor({}));
    }
    case 'copy':
      return toClipboard(notePlain(idea.text));
    default:
      return;
  }
};

/* ---------- Вход из хоста ---------- */

export const runTile = (v: QuickView, key: QuickTileKey): void => {
  closeQuickActions();
  if (v.kind === 'task') taskTile(v, key);
  else if (v.kind === 'wish') wishTile(v, key);
  else if (v.kind === 'watch') watchTile(v, key);
  else ideaTile(v, key);
};

/** Ряд под плитками. ПЕРЕНЕСТИ у дела — без закрытия окна (вернёт дело для окна даты), остальное — как раньше */
export const runSegment = (v: QuickView, key: string): DatePick | null => {
  if (v.kind === 'task' && isMoveKey(key)) return taskSegment(v, key);
  closeQuickActions();
  if (v.kind === 'task') return null;
  if (v.kind === 'idea' && v.own) moveIdea(v, key);
  return null;
};

export const runDelete = (v: QuickView): void => {
  closeQuickActions();
  const st = useStore.getState();
  if (v.kind === 'task') deleteTask(v);
  else if (v.kind === 'wish') {
    if (v.own) st.deleteWish(v.wish.id);
  } else if (v.kind === 'watch') st.deleteWatch(v.item.id);
  else if (v.own) st.deleteIdea(v.idea.id);
};
