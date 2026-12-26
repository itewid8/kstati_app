/**
 * Действия над несколькими выбранными записями — те же, что в быстрых действиях одной записи, разом и с одной
 * «ВЕРНУТЬ». Дела — по ключам «id@раз» (у серии — только этот раз).
 */
import * as Clipboard from 'expo-clipboard';
import { shiftDay } from '@/adapters/calendar/events';
import { seriesOptions } from '@/adapters/common/series';
import { parseKey } from '@/adapters/common/tasks';
import { parseWishKey } from '@/adapters/lists/wishes';
import { draftFromTask, draftToItem } from '@/adapters/editors/draft';
import { moveChange } from '@/adapters/quick/convert';
import { moveBy, moveToDate, nextSaturday } from '@/adapters/quick/task';
import { longDate, toISODate } from '@/lib/dates';
import { syncParent, toggleOcc } from '@/lib/edits';
import { notePlain } from '@/lib/note';
import { dayNo, instance, isoOf, occurrences, shiftRepeat } from '@/lib/recur';
import { canEditTask } from '@/lib/visibility';
import { useStore } from '@/lib/store';
import type { ID, Repeat, Task } from '@/lib/types';
import { withUndo } from '../quick/actions';

/* ---------- Дела ---------- */

const resolve = (key: string, tasks: readonly Task[]) => {
  const { id, occ } = parseKey(key);
  const t = tasks.find((x) => x.id === id);
  return t ? { t, occ: t.repeat && occ ? occ : null } : null;
};
const isDone = (t: Task, occ: string | null) => (occ ? !!t.doneDates?.includes(occ) : !!t.doneAt);

/** Выбранные дела: ещё открытые и уже сделанные */
export function taskStates(keys: readonly string[]): { open: string[]; done: string[] } {
  const tasks = useStore.getState().tasks;
  const open: string[] = [];
  const done: string[] = [];
  for (const k of keys) {
    const r = resolve(k, tasks);
    if (r) (isDone(r.t, r.occ) ? done : open).push(k);
  }
  return { open, done };
}

/** ЗАКРЫТЬ (done) / ОТКРЫТЬ: план пересчитывается по подзадачам */
export function setTasksDone(keys: readonly string[], done: boolean) {
  const now = new Date().toISOString();
  withUndo(done ? `Готово: ${keys.length}` : `Снова в работе: ${keys.length}`, () => {
    let tasks = useStore.getState().tasks;
    const parents = new Set<ID>();
    for (const k of keys) {
      const r = resolve(k, tasks);
      if (!r || isDone(r.t, r.occ) === done) continue;
      tasks = tasks.map((x) => (x.id !== r.t.id ? x : r.occ ? toggleOcc(x, r.occ, done) : { ...x, doneAt: done ? now : null }));
      if (r.t.parentId) parents.add(r.t.parentId);
    }
    for (const p of parents) tasks = syncParent(tasks, p);
    useStore.setState({ tasks });
  });
}

export type MoveTarget = 'today' | 'tomorrow' | 'weekend' | 'week';
export const MOVE_LABELS: Record<MoveTarget, string> = { today: 'На сегодня', tomorrow: 'На завтра', weekend: 'На выходные', week: 'На неделю позже' };

/** ПЕРЕНЕСТИ: время прежнее; «на неделю позже» — от своей даты */
export function moveTasks(keys: readonly string[], to: MoveTarget) {
  const st = useStore.getState();
  const today = toISODate(new Date());
  const changes = keys.flatMap((k) => {
    const r = resolve(k, st.tasks);
    if (!r) return [];
    const base = r.occ ? instance(r.t, r.occ) : r.t;
    const date =
      to === 'today' ? today : to === 'tomorrow' ? shiftDay(today, 1) : to === 'weekend' ? nextSaturday(today) : shiftDay(base.date ?? today, 7);
    const patch = moveToDate(base, date);
    return patch ? [{ ...moveChange(r.t, r.occ, patch), key: `bulk:${k}` }] : [];
  });
  if (!changes.length) return st.notice('Уже там');
  withUndo(`Перенесено: ${changes.length}`, () => useStore.getState().applyChanges(changes));
}

/** Перенос мышью в календаре (веб): дело или этот раз серии — на days дней и minutes минут */
export function moveTaskBy(key: string, days: number, minutes: number) {
  const st = useStore.getState();
  const r = resolve(key, st.tasks);
  if (!r || !canEditTask(r.t, st.groups, st.me?.id)) return;
  const base = r.occ ? instance(r.t, r.occ) : r.t;
  const patch = moveBy(base, days, minutes);
  if (!patch) return;
  withUndo('Перенесено', () => useStore.getState().applyChanges([{ ...moveChange(r.t, r.occ, patch), key: `drag:${key}` }]));
}

/** Что правим в серии из меню переноса */
type SeriesScope = 'one' | 'following' | 'all';

/** Что переносим перетаскиванием (заново из хранилища): дело есть, права есть, раз серии живой, сдвиг ненулевой */
function dragTarget(key: string, days: number, minutes: number) {
  const st = useStore.getState();
  const { id, occ } = parseKey(key);
  const t = st.tasks.find((x) => x.id === id);
  const meId = st.me?.id;
  if (!t || !meId || !canEditTask(t, st.groups, meId)) return null;
  // Серию двигает только её автор: права администратора группы чужую серию не переносят
  if (t.repeat && t.createdBy !== meId) return null;
  // Ключ раза — только у серии, а у серии — только ключ раза
  if ((!!t.repeat && !!t.date) !== !!occ) return null;
  if (occ && (t.skipDates?.includes(occ) || !occurrences(t, occ, occ).length)) return null;
  const patch = moveBy(occ ? instance(t, occ) : t, days, minutes);
  if (!patch?.date) return null;
  return { st, t, occ: occ || null, patch, date: patch.date };
}

/** Отмена, созданная переносом, заодно листает календарь обратно на origin, если человек всё ещё на landing */
function pageOnUndo(before: unknown, origin: string, landing: string) {
  const u = useStore.getState().undo;
  if (!u || u === before || !u.restore) return;
  const restore = u.restore;
  const wrap: NonNullable<typeof u> = {
    ...u,
    restore: () => {
      const here = useStore.getState().calendarDate === landing;
      restore();
      // Исходная отмена снимает только себя, а в хранилище — обёртка: убираем, чтобы «ВЕРНУТЬ» не висело
      if (useStore.getState().undo === wrap) useStore.setState({ undo: null });
      if (here) useStore.getState().setCalendarDate(origin);
    },
  };
  useStore.setState({ undo: wrap });
}

const shiftDates = (list: readonly string[], n: number) => list.map((x) => isoOf(dayNo(x) + n));

/** Сложный недельный ритм (несколько дней) shiftRepeat не трогает — дни недели по кругу на delta */
const rotateWeek = (r: Repeat | null, was: Repeat | null | undefined, delta: number): Repeat | null => {
  const wd = r && r === was && r.freq === 'week' ? (r.weekdays ?? []) : [];
  return r && wd.length && delta % 7 ? { ...r, weekdays: wd.map((w) => ((((w - 1 + delta) % 7) + 7) % 7) + 1) } : r;
};

/** Выбор в меню серии: всё проверяется заново, календарь — на landing */
export function applySeriesMove(key: string, days: number, minutes: number, origin: string, landing: string, scope: SeriesScope, seen: Task) {
  const m = dragTarget(key, days, minutes);
  // Серия изменилась, пока было открыто меню, — ничего не затираем
  if (!m?.occ || m.t !== seen) {
    useStore.getState().setCalendarDate(origin);
    useStore.getState().notice('Не перенесено: дело изменилось');
    return;
  }
  const { st, t, patch, date } = m;
  const occ = m.occ;
  const delta = dayNo(date) - dayNo(occ);
  const d = draftFromTask(t, st, occ);
  // Длительность — как посчитал moveBy: конец едет вместе с началом
  const moved = {
    ...d,
    date,
    time: patch.time !== undefined ? patch.time : d.time,
    endDate: patch.endDate !== undefined ? patch.endDate : d.endDate,
    endTime: patch.endTime !== undefined ? patch.endTime : d.endTime,
  };
  st.setCalendarDate(landing);
  const before = useStore.getState().undo;
  if (scope === 'all') {
    const start = isoOf(dayNo(t.date ?? occ) + delta);
    let repeat = rotateWeek(shiftRepeat(t.repeat, t.date, start), t.repeat, delta);
    // Отметки и пропуски едут, только если разы серии правда сдвинулись (у дня и недели — всегда, даже на целые недели)
    const shifted = delta !== 0 && (repeat !== t.repeat || t.repeat?.freq === 'day' || t.repeat?.freq === 'week');
    // Конец серии едет вместе с ней, иначе последний раз теряется
    if (shifted && repeat?.until) repeat = { ...repeat, until: isoOf(dayNo(repeat.until) + delta) };
    withUndo('Перенесено', () => {
      useStore.getState().saveItems([draftToItem({ ...moved, repeat })]);
      if (!shifted) return;
      // В той же отмене: отметки, пропуски и привязка выделенных разов (сами выделенные разы остаются на местах)
      const tasks = useStore.getState().tasks;
      const skips = tasks.find((x) => x.id === t.id)?.skipDates ?? [];
      useStore.setState({
        tasks: tasks.map((x) => {
          if (x.id === t.id)
            return { ...x, ...(x.doneDates && { doneDates: shiftDates(x.doneDates, delta) }), ...(x.skipDates && { skipDates: shiftDates(x.skipDates, delta) }) };
          const o = x.seriesOrigin;
          return o?.id === t.id && x.createdBy === t.createdBy && skips.includes(o.date) ? { ...x, seriesOrigin: { id: o.id, date: isoOf(dayNo(o.date) + delta) } } : x;
        }),
      });
    });
    pageOnUndo(before, origin, landing);
    return;
  }
  let repeat = scope === 'following' ? rotateWeek(shiftRepeat(t.repeat, occ, date), t.repeat, delta) : d.repeat;
  // Конец новой серии (дата без счётчика) едет вместе с разом
  if (scope === 'following' && delta && repeat?.until && !repeat.count) repeat = { ...repeat, until: isoOf(dayNo(repeat.until) + delta) };
  // Отметки переносит сам saveSeriesEdit (editSeriesOcc), undo создаёт он же
  const id = st.saveSeriesEdit(t.id, occ, scope, draftToItem({ ...moved, repeat }, { occurrence: true }));
  if (!id) {
    useStore.getState().setCalendarDate(origin);
    return;
  }
  pageOnUndo(before, origin, landing);
}

/**
 * Перетаскивание в мобильном календаре (до отпускания календарь листался с origin на landing).
 * Обычное дело переносится сразу; раз серии — через меню, до ответа календарь на origin и ничего не сохранено.
 * Отказ (дело пропало, нет прав, раз не из серии или пропущен, сдвига нет) — назад на origin без сохранения
 */
export function moveCalendarTask(key: string, days: number, minutes: number, origin: string, landing: string): void {
  const st = useStore.getState();
  const m = dragTarget(key, days, minutes);
  if (!m) {
    st.setCalendarDate(origin);
    return;
  }
  if (!m.occ) {
    const { t, patch } = m;
    st.setCalendarDate(landing);
    const before = useStore.getState().undo;
    withUndo('Перенесено', () => useStore.getState().applyChanges([{ ...moveChange(t, null, patch), key: `drag:${key}` }]));
    pageOnUndo(before, origin, landing);
    return;
  }
  const { t } = m;
  const occ = m.occ;
  // До ответа — исходная страница: закрыли меню без выбора — ничего не меняется
  st.setCalendarDate(origin);
  const first = occurrences(t, t.date ?? occ, occ, 1)[0] === occ;
  const pick = (scope: SeriesScope) => () => applySeriesMove(key, days, minutes, origin, landing, scope, t);
  const { options, days: strip, when } = seriesOptions(t, occ, first ? ['one', 'all'] : ['one', 'following', 'all'], 'move');
  const to = moveBy(instance(t, occ), days, minutes);
  st.setMenu({
    title: 'Перенос дела',
    choice: { lead: { title: t.title, meta: when, change: to ? movedText(occ, t.time, to) : undefined }, days: strip, hint: 'Остальные даты не изменятся.' },
    actions: options.map(({ scope, ...o }) => ({ ...o, onPress: pick(scope) })),
  });
}

/** Куда переносим: только время, если день прежний */
const movedText = (occ: string, time: string | null, to: { date?: string | null; time?: string | null }): string =>
  [to.date && to.date !== occ ? longDate(to.date) : '', to.time && (to.time !== time || to.date === occ) ? to.time : ''].filter(Boolean).join(' · ');

/* ---------- Смотреть ---------- */

export function watchStates(ids: readonly ID[]): { queue: ID[]; watched: ID[] } {
  const all = useStore.getState().watch;
  const queue: ID[] = [];
  const watched: ID[] = [];
  for (const id of ids) {
    const w = all.find((x) => x.id === id);
    if (w) (w.watchedAt ? watched : queue).push(id);
  }
  return { queue, watched };
}

export function setWatched(ids: readonly ID[], watched: boolean) {
  withUndo(watched ? `Посмотрели: ${ids.length}` : `Снова в очереди: ${ids.length}`, () => {
    const st = useStore.getState();
    for (const id of ids) {
      const w = st.watch.find((x) => x.id === id);
      if (w && !!w.watchedAt !== watched) useStore.getState().toggleWatched(id);
    }
  });
}

/* ---------- Хочу ---------- */

/** Выбранные хотелки по действиям: свои открытые (получено), чужие открытые (подарю), уже в «Подарено» (вернуть) */
export function wishStates(keys: readonly string[]): { mineOpen: string[]; othersOpen: string[]; closed: string[] } {
  const st = useStore.getState();
  const meId = st.me?.id;
  const out = { mineOpen: [] as string[], othersOpen: [] as string[], closed: [] as string[] };
  for (const k of keys) {
    const ref = parseWishKey(k);
    const w = ref ? st.wishes.find((x) => x.ownerId === ref.ownerId && x.id === ref.id) : undefined;
    if (!w || !ref) continue;
    const mine = ref.ownerId === meId;
    const closed = mine ? !!w.receivedAt : !!w.receivedAt || (!!w.giftedBy && w.giftedBy === meId);
    if (closed) out.closed.push(k);
    else if (mine) out.mineOpen.push(k);
    else if (!w.giftedBy) out.othersOpen.push(k);
  }
  return out;
}

export function setReceivedMany(keys: readonly string[], received: boolean) {
  withUndo(received ? `Получено: ${keys.length}` : `Снова в списке: ${keys.length}`, () => {
    for (const k of keys) {
      const ref = parseWishKey(k);
      if (ref) useStore.getState().setReceived(ref.id, received);
    }
  });
}

/** ПОДАРЮ / не подарю — чужие хотелки, по одной на сервер (отказ показываем) */
export async function giftMany(keys: readonly string[], gifted: boolean) {
  let ok = 0;
  for (const k of keys) {
    const ref = parseWishKey(k);
    if (!ref) continue;
    const err = await useStore.getState().giftWish(ref.ownerId, ref.id, gifted);
    if (err) useStore.getState().notice(err);
    else ok++;
  }
  if (ok) useStore.getState().notice(gifted ? `Подарю: ${ok}` : `Снова в списке: ${ok}`);
}

/* ---------- Темы и заметки ---------- */

export function archiveTopicsMany(ids: readonly ID[], archived: boolean) {
  const st = useStore.getState();
  ids.forEach((id) => st.archiveTopic(id, archived));
  st.notice(archived ? `В архиве: ${ids.length}` : `Из архива: ${ids.length}`);
}

/** Заметки — в тему (null — «Без темы») */
export function moveIdeasMany(ids: readonly ID[], topicId: ID | null) {
  const st = useStore.getState();
  const topic = topicId ? st.topics.find((t) => t.id === topicId) : undefined;
  if (topicId && !topic) return;
  withUndo(`Перенесено: ${ids.length} · ${topic ? topic.title : 'Без папки'}`, () => {
    const items = useStore
      .getState()
      .ideas.filter((i) => ids.includes(i.id))
      .map((i) => ({ key: i.id, id: i.id, type: 'idea' as const, data: { title: i.text, topicId, newTopic: null } }));
    useStore.getState().saveItems(items);
  });
}

/** Текст выбранных заметок — в буфер обмена, через пустую строку */
export function copyIdeasMany(ids: readonly ID[]) {
  const ideas = useStore.getState().ideas.filter((i) => ids.includes(i.id));
  const text = ideas.map((i) => notePlain(i.text)).join('\n\n');
  void Clipboard.setStringAsync(text)
    .then(() => useStore.getState().notice(`Скопировано: ${ideas.length}`))
    .catch(() => useStore.getState().notice('Не скопировалось'));
}
