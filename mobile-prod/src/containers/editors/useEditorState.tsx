/**
 * Состояние окна редактирования: черновик и что раскрыто (reduceEditor из adapters/editors/draft),
 * колбэки раскрытых строк и сохранение / выход. Общее для окна дела и окна плана.
 */
import { router } from 'expo-router';
import { useMemo, useReducer, useRef, type Dispatch, type RefObject } from 'react';
import { shiftDay } from '@/adapters/calendar/events';
import type { Snapshot } from '@/adapters/snapshot';
import { draftFromTask, draftToItem, reduceEditor, type EditorAction, type EditorDraft, type EditorState } from '@/adapters/editors/draft';
import { shortDate } from '@/lib/dates';
import { canEditTask } from '@/lib/visibility';
import { memberIds, remindList, timeText, withSpec, withoutSpec } from '@/adapters/editors/panels';
import type { IsoDate } from '@/lib/calendarLayout';
import { useStore } from '@/lib/store';
import type { ID, ReminderSpec } from '@/lib/types';
import type { TimeValue } from '@/screens/editors/components/TimeWheel';
import type { DatePickerProps } from '@/screens/editors/panels/DatePanel';
import type { PeriodEdge, PeriodPanelProps } from '@/screens/editors/panels/PeriodPanel';
import type { CustomReminder, RemindPanelProps, RemindScope } from '@/screens/editors/panels/RemindPanel';
import type { RepeatEnd, RepeatPanelProps, RepeatPreset, RepeatUnit } from '@/screens/editors/panels/RepeatPanel';
import type { VisiblePanelProps } from '@/screens/editors/panels/VisiblePanel';
import type { WhoMode, WhoPanelProps } from '@/screens/editors/panels/WhoPanel';
import { visibleGroups } from '@/adapters/editors/visible';
import { nav } from '../common/nav';
import { pickSnapshot } from '../common/useSnapshot';

export type EditorDispatch = Dispatch<EditorAction>;

/** Что нужно колбэкам в момент нажатия: сегодня и срез хранилища (через ref — колбэки не пересоздаются) */
export type EditorContext = { today: IsoDate; snapshot: Snapshot };

export function useEditorState(init: () => EditorState) {
  const [state, dispatch] = useReducer(reduceEditor, undefined, init);
  const latest = useRef(state);
  latest.current = state;
  return { state, dispatch, latest };
}

/** Закрыть окно: назад, а если окно открыли ссылкой — на вкладку «Дела» */
export function leaveEditor() {
  if (router.canGoBack()) router.back();
  else router.replace(nav.tab('tasks'));
}

/**
 * Сохранить черновик (saveItems вернёт id сохранённой записи). null — не сохранилось: новое дело без группы и без плана
 * или дела, которое правили, уже нет (удалили на другом телефоне) — см. notSaved
 */
export function saveDraft(d: EditorDraft): ID | null {
  const saved = useStore.getState().saveItems([draftToItem(d)]);
  return saved[0] ?? null;
}

/**
 * Не сохранилось — не закрываем молча. Новое дело: групп нет — сообщение, окно остаётся (черновик не пропадает).
 * Правка: дела уже нет — сообщение и выход
 */
export function notSaved(d: EditorDraft) {
  if (!d.id) return useStore.getState().notice('Нет группы');
  useStore.getState().notice('Дела уже нет');
  leaveEditor();
}

/** Удалить дело (occ — только этот раз серии; план — вместе с подзадачами) и закрыть окно; отмена — в нижнем сообщении */
export function removeTask(id: ID, occ?: string) {
  useStore.getState().deleteTask(id, occ);
  leaveEditor();
}

/** «Этот и все следующие»: серия заканчивается накануне occ (с первого раза — удаляется целиком) и окно закрывается */
export function endSeriesBefore(id: ID, occ: IsoDate) {
  useStore.getState().endSeries(id, shiftDay(occ, -1));
  leaveEditor();
}

/* ---------- Сохранение поверх правок, пришедших, пока окно открыто ---------- */

/** Связки полей: сливаются целиком («когда» — дата, время, конец и повтор вместе) */
export type MergeGroup = 'title' | 'when' | 'people' | 'note' | 'shared' | 'kind' | 'visible' | 'plan';
const GROUPS: Record<MergeGroup, readonly (keyof EditorDraft)[]> = {
  title: ['title'],
  when: ['date', 'time', 'endDate', 'endTime', 'repeat', 'occ', 'seriesDate'],
  people: ['people'],
  note: ['note'],
  shared: ['shared'],
  kind: ['kind', 'celebrant'],
  visible: ['only', 'share'],
  plan: ['parentId'],
};
const GROUP_NAMES: Record<MergeGroup, string> = {
  title: 'название',
  when: 'когда',
  people: 'кто',
  note: 'описание',
  shared: 'общие напоминания',
  kind: 'тип',
  visible: 'видимость',
  plan: 'план',
};
/** Время колеса «без времени» едет вместе с «когда» */
const WHEN_UI: readonly (keyof EditorDraft)[] = ['lastTime', 'lastEndTime'];

/** Сравнение без учёта порядка ключей; undefined — как null */
const norm = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(norm);
  if (!v || typeof v !== 'object') return v ?? null;
  const o = v as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => [k, norm(o[k])]),
  );
};
const json = (v: unknown) => JSON.stringify(norm(v));
const same = (a: EditorDraft, b: EditorDraft, keys: readonly (keyof EditorDraft)[]) => keys.every((k) => json(a[k]) === json(b[k]));

export type DraftMerge = { mine: EditorDraft; theirs: EditorDraft; conflicts: MergeGroup[] };

/**
 * Трёхстороннее слияние (чистая функция): base — дело при открытии окна, mine — мой черновик,
 * theirs — дело сейчас (draftFromTask(task, st, occ)). Нетронутое мной — актуальное; тронутое только мной — моё;
 * поменяли оба по-разному — conflicts. mine / theirs — итог при выборе «Мой вариант» / «Вариант группы»
 * (бесконфликтное в обоих одинаковое). Личные напоминания — всегда мои; id, автор и группа — актуальные
 */
export function mergeDrafts(base: EditorDraft, mine: EditorDraft, theirs: EditorDraft): DraftMerge {
  let a: EditorDraft = { ...theirs, mine: mine.mine };
  let b = a;
  const conflicts: MergeGroup[] = [];
  for (const g of Object.keys(GROUPS) as MergeGroup[]) {
    const keys = GROUPS[g];
    // Не трогали или поменяли так же, как группа — берём актуальное
    if (same(mine, base, keys) || same(mine, theirs, keys)) continue;
    const pick = Object.fromEntries([...keys, ...(g === 'when' ? WHEN_UI : [])].map((k) => [k, mine[k]])) as Partial<EditorDraft>;
    a = { ...a, ...pick };
    if (same(theirs, base, keys)) b = { ...b, ...pick };
    else conflicts.push(g);
  }
  return { mine: a, theirs: b, conflicts };
}

/** «Когда» для выбора варианта: дата, время, конец, повтор */
function whenText(d: EditorDraft): string {
  if (!d.date) return 'без даты';
  const start = `${shortDate(d.date)}${d.time ? ` ${d.time}` : ''}`;
  const endDay = d.endDate && d.endDate !== d.date ? shortDate(d.endDate) : '';
  const end = endDay || d.endTime ? ` – ${[endDay, d.endTime].filter(Boolean).join(' ')}` : '';
  return `${start}${end}${d.repeat ? ' · повтор' : ''}`;
}

/** С чем сливать: дело при открытии окна (у новой подзадачи — сам черновик) и были ли права (на дело или план) */
export type SaveBase = { draft: EditorDraft; editable: boolean; /** Чей черновик */ me: ID };

export function saveBase(d: EditorDraft): SaveBase {
  const s = pickSnapshot(useStore.getState());
  const task = s.tasks.find((t) => t.id === (d.id ?? d.parentId));
  if (!task) return { draft: d, editable: true, me: s.me.id };
  return { draft: d.id ? draftFromTask(task, s, d.occ) : d, editable: canEditTask(task, s.groups, s.me.id), me: s.me.id };
}

/** Отпечаток того, с чем сливали: данные снова изменились — перечитываем */
function seenOf(d: EditorDraft): string {
  const s = pickSnapshot(useStore.getState());
  return json([s.tasks.find((t) => t.id === (d.id ?? d.parentId)) ?? null, s.groups, s.me.id]);
}

/** Слияние со свежими данными. null — сохранять нельзя (сообщение показано, окно остаётся, копий не делаем) */
function checkSave(base: SaveBase, d: EditorDraft): { merge: DraftMerge; seen: string } | null {
  const st = useStore.getState();
  const s = pickSnapshot(st);
  const seen = seenOf(d);
  const fail = (text: string) => {
    st.notice(text);
    return null;
  };
  if (s.me.id !== base.me) return fail('Аккаунт изменён — изменения не сохранены');
  if (!d.id) {
    if (!d.parentId) return { merge: { mine: d, theirs: d, conflicts: [] }, seen };
    const plan = s.tasks.find((t) => t.id === d.parentId);
    if (!plan) return fail('Плана уже нет — подзадача не сохранена');
    if (base.editable && !canEditTask(plan, s.groups, s.me.id)) return fail('Нет прав менять план — подзадача не сохранена');
    // Видимость подзадачи — как у плана сейчас, если её не меняли
    const vis = same(d, base.draft, ['only', 'share']) ? { only: !!plan.only, share: plan.share ?? {} } : {};
    const r: EditorDraft = { ...d, groupId: plan.groupId, ...vis };
    return { merge: { mine: r, theirs: r, conflicts: [] }, seen };
  }
  const task = s.tasks.find((t) => t.id === d.id);
  if (!task) return fail('Дела уже нет — изменения не сохранены');
  const occ = base.draft.occ;
  const theirs = draftFromTask(task, s, occ);
  const until = task.repeat?.until;
  if (occ && (!theirs.occ || (until && until < occ) || (theirs.seriesDate && theirs.seriesDate > occ))) {
    return fail('Этого повтора уже нет — изменения не сохранены');
  }
  const merge = mergeDrafts(base.draft, d, theirs);
  const all = Object.values(GROUPS).flat();
  if (!canEditTask(task, s.groups, s.me.id) && !same(merge.mine, theirs, all)) return fail('Нет прав менять дело — изменения не сохранены');
  return { merge, seen };
}

/**
 * «СОХРАНИТЬ» поверх правок, пришедших, пока окно открыто: commit получает итоговый черновик и recheck
 * (перед следующим выбором: данные снова изменились — всё заново, false). Конфликт — «Мой вариант / Вариант группы»,
 * без выбора окно не закрывается
 */
export function saveMerged(base: SaveBase, d: EditorDraft, commit: (r: EditorDraft, recheck: () => boolean) => void): void {
  const c = checkSave(base, d);
  if (!c) return;
  const recheck = () => {
    if (seenOf(d) === c.seen) return true;
    saveMerged(base, d, commit);
    return false;
  };
  const { mine, theirs, conflicts } = c.merge;
  if (!conflicts.length) return commit(mine, recheck);
  const when = conflicts.includes('when');
  const choose = (r: EditorDraft) => () => {
    if (recheck()) commit(r, recheck);
  };
  const onlyWhen = when && conflicts.length === 1;
  const time = onlyWhen && mine.date === theirs.date && !!mine.time && !!theirs.time && mine.time !== theirs.time;
  const who = lastEditor(d.id)?.name;
  const note = d.note.trim();
  useStore.getState().setMenu({
    title: time ? 'Какое время оставить?' : 'Какой вариант оставить?',
    choice: {
      open: true,
      text: time ? `${who ? `Вы и ${who}` : 'Вы и участник группы'} изменили время этого дела.${base.draft.time ? ` Было ${base.draft.time}.` : ''}` : `Пока вы правили, в группе изменили: ${conflicts.map((g) => GROUP_NAMES[g]).join(', ')}.`,
      keep: note && note !== base.draft.note.trim() && !conflicts.some((g) => (GROUPS[g] as readonly string[]).includes('note')) ? note : undefined,
    },
    actions: [
      { label: 'Ваш вариант', value: time ? mine.time ?? '' : when ? whenText(mine) : ' ', confirm: 'Сохранить', onPress: choose(mine) },
      { label: who ?? 'Вариант группы', sub: 'Сейчас в группе', value: time ? theirs.time ?? '' : when ? whenText(theirs) : ' ', confirm: 'Сохранить', onPress: choose(theirs) },
    ],
  });
}

/** Кто последним менял дело, по ленте; неизвестно — undefined */
function lastEditor(id: ID | null | undefined) {
  const st = useStore.getState();
  const e = st.activity.find((x) => x.itemId === id && x.kind === 'task.edit');
  return e && e.actor !== st.me?.id ? st.users.find((u) => u.id === e.actor) : undefined;
}

/** Дату или время поменяли и вы, и группа: «Лена выбрала 17:30». Пока выбора нет, поле остаётся вашим */
export function whenClash(base: SaveBase, d: EditorDraft, s: Snapshot): string | null {
  const task = s.tasks.find((t) => t.id === d.id);
  if (!task || base.draft.occ) return null;
  const { theirs, conflicts } = mergeDrafts(base.draft, d, draftFromTask(task, s, null));
  if (!conflicts.includes('when')) return null;
  const value = theirs.date === d.date && theirs.time ? theirs.time : whenText(theirs);
  const who = lastEditor(d.id);
  if (!who) return `В группе: ${value}`;
  return `${who.name} ${who.gender === 'f' ? 'выбрала' : who.gender === 'm' ? 'выбрал' : '·'} ${value}`;
}

type Picker = Pick<DatePickerProps, 'onSelectDay' | 'onShift' | 'onToggleView' | 'onSelectMonth' | 'onChangeTime' | 'onToggleNoTime'>;

export type PanelHandlers = {
  when: Picker;
  period: Picker & Pick<PeriodPanelProps, 'onEdge'>;
  repeat: Pick<RepeatPanelProps, 'onPreset' | 'onEvery' | 'onUnit' | 'onToggleWeekday' | 'onEnd' | 'onPickUntil' | 'onCount'>;
  remind: Pick<RemindPanelProps, 'onScope' | 'onRemove' | 'onAdd' | 'onCustom'>;
  who: Pick<WhoPanelProps, 'onMode' | 'onToggleMember'>;
  visible: Pick<VisiblePanelProps, 'onToggleOnly' | 'onToggleGroup'>;
  /** Своё напоминание из окна CustomRemindSheet */
  addReminder: (spec: ReminderSpec) => void;
};

type HandlerDeps = {
  dispatch: EditorDispatch;
  latest: RefObject<EditorState>;
  ctx: RefObject<EditorContext>;
  /** «ДО ДАТЫ» → окно даты окончания */
  onPickUntil: () => void;
  /** «СВОЁ: …» → окно своего напоминания */
  onCustom: (kind: CustomReminder) => void;
};

/** Колбэки раскрытых строк: создаются один раз, текущее состояние читают через ref */
export function usePanelHandlers({ dispatch, latest, ctx, onPickUntil, onCustom }: HandlerDeps): PanelHandlers {
  const deps = useRef({ onPickUntil, onCustom });
  deps.current = { onPickUntil, onCustom };

  return useMemo(() => {
    const today = () => ctx.current.today;
    const edge = (): PeriodEdge => latest.current.ui.edge;
    const setReminders = (change: (list: readonly ReminderSpec[]) => ReminderSpec[]) => {
      const { draft, ui } = latest.current;
      const scope: RemindScope = ui.remindScope;
      const list = remindList(draft, scope, ctx.current.snapshot.reminders);
      dispatch({ type: 'reminders', scope, specs: change(list) });
    };
    const addReminder = (spec: ReminderSpec) => setReminders((list) => withSpec(list, spec));
    const view = {
      onShift: (dir: -1 | 1) => dispatch({ type: 'shift', dir }),
      onToggleView: () => dispatch({ type: 'dateView' }),
      onSelectMonth: (month: number) => dispatch({ type: 'pickMonth', month }),
    };
    return {
      when: {
        ...view,
        // Тот же день ещё раз — свернуть (как в старом окне); «без даты» — в меню «⋯»
        onSelectDay: (date: IsoDate) =>
          dispatch(date === latest.current.draft.date ? { type: 'collapse' } : { type: 'day', date }),
        onChangeTime: (t: TimeValue) => dispatch({ type: 'time', time: timeText(t) }),
        onToggleNoTime: () => dispatch({ type: 'noTime' }),
      },
      period: {
        ...view,
        onEdge: (e: PeriodEdge) => dispatch({ type: 'edge', edge: e, today: today() }),
        onSelectDay: (date: IsoDate) => dispatch({ type: 'periodDay', edge: edge(), date }),
        onChangeTime: (t: TimeValue) => dispatch({ type: 'periodTime', edge: edge(), time: timeText(t) }),
        onToggleNoTime: () => dispatch({ type: 'periodNoTime', edge: edge() }),
      },
      repeat: {
        onPreset: (preset: RepeatPreset) => dispatch({ type: 'repeatPreset', preset, today: today() }),
        onEvery: (every: number) => dispatch({ type: 'repeatEdit', edit: { kind: 'every', every } }),
        onUnit: (unit: RepeatUnit) => dispatch({ type: 'repeatEdit', edit: { kind: 'unit', unit } }),
        onToggleWeekday: (weekday: number) => dispatch({ type: 'repeatEdit', edit: { kind: 'weekday', weekday } }),
        onEnd: (end: RepeatEnd) => dispatch({ type: 'repeatEdit', edit: { kind: 'end', end } }),
        onPickUntil: () => deps.current.onPickUntil(),
        onCount: (count: number) => dispatch({ type: 'repeatEdit', edit: { kind: 'count', count } }),
      },
      remind: {
        onScope: (scope: RemindScope) => dispatch({ type: 'remindScope', scope }),
        onRemove: (spec: ID) => setReminders((list) => withoutSpec(list, spec)),
        onAdd: addReminder,
        onCustom: (kind: CustomReminder) => deps.current.onCustom(kind),
      },
      who: {
        onMode: (mode: WhoMode) =>
          dispatch({ type: 'whoMode', mode, members: memberIds(ctx.current.snapshot, latest.current.draft.groupId) }),
        onToggleMember: (id: ID) => {
          dispatch({ type: 'togglePerson', id });
          // Сняли или добавили человека вручную — это уже «ВЫБРАТЬ»
          if (latest.current.ui.whoMode === 'all') dispatch({ type: 'whoMode', mode: 'pick', members: [] });
        },
      },
      visible: {
        onToggleOnly: () => dispatch({ type: 'onlyMe' }),
        onToggleGroup: (id: ID) => {
          const g = visibleGroups(latest.current.draft, ctx.current.snapshot).find((x) => x.id === id);
          if (g) dispatch({ type: 'shareGroup', id, visible: !g.visible });
        },
      },
      addReminder,
    };
  }, [dispatch, latest, ctx]);
}
