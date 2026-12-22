/**
 * Окно дела (C-EditDate / -Repeat / -Remind / -Who). Правки — в черновике (useEditorState), в хранилище — по «СОХРАНИТЬ»;
 * «назад» ничего не меняет. Новое дело: из «+», из календаря (date, time), подзадача плана (parentId),
 * из голоса (s.editorSeed — забираем при открытии). Открытый раз серии (occ): при сохранении — вопрос, что править:
 * только этот раз, этот и все следующие или все повторы. «⋯ → Завершить повторы» — серия кончается, прошлые разы остаются.
 * Новое дело открывается чистым шаблоном, без окон поверх: название и описание правятся прямо в окне,
 * «СОХРАНИТЬ» недоступна, пока нет названия.
 */
import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, type TextInput } from 'react-native';
import { canSaveDraft, draftFromSeed, draftFromTask, draftToItem, emptyDraft, initialUi, reduceDraft, seriesDiff, type EditorDraft, type EditorState } from '@/adapters/editors/draft';
import { endLabel } from '@/adapters/editors/labels';
import { taskEditorProps } from '@/adapters/editors/taskEditor';
import { colorOf } from '@/adapters/common/people';
import { kidsOf } from '@/adapters/common/tasks';
import { dayNo, isoOf, type IsoDate } from '@/lib/calendarLayout';
import { shortDate } from '@/lib/dates';
import { nextOpen } from '@/lib/recur';
import { useStore, type MenuAction } from '@/lib/store';
import type { ID, Task, TaskKind } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';
import type { CustomReminder } from '@/screens/editors/panels/RemindPanel';
import { TaskEditorScreen, type TaskEditorScreenProps, type TaskField } from '@/screens/editors/TaskEditorScreen';
import { openPlanEditor } from '../common/go';
import { LinksContainer } from '../links';
import { taskRef } from '@/lib/linked';
import { nav, type TaskEditorField } from '../common/nav';
import { signedInOnly } from '../common/signedIn';
import { useClock } from '../common/useClock';
import { useInsets } from '../common/useInsets';
import { usePersonColors } from '../common/usePersonColors';
import { pickSnapshot, useSnapshot } from '../common/useSnapshot';
import { CustomRemindSheet, EndSheet, UntilSheet } from './EditorSheets';
import {
  endSeriesBefore,
  leaveEditor,
  notSaved,
  removeTask,
  saveBase,
  saveDraft,
  saveMerged,
  useEditorState,
  usePanelHandlers,
  type EditorContext,
} from './useEditorState';

/** field — строка, раскрытая при открытии (ДАТА… из быстрых действий) */
export type TaskEditorContainerProps = { id: ID | null; occ?: string; date?: string; time?: string; parentId?: ID; field?: TaskEditorField };

/** Нижние окна, для которых нет места в строках: конец дела, дата окончания повтора */
type Sheet = 'end' | 'until';

/** Черновик при открытии: голос (seed) → существующее дело → новое. null — дела уже нет */
function initial(props: TaskEditorContainerProps, today: string): EditorState | null {
  const st = useStore.getState();
  const s = pickSnapshot(st);
  const seed = st.editorSeed;
  const task = props.id ? s.tasks.find((t) => t.id === props.id) : undefined;
  const draft =
    seed && (!props.id || seed.id === props.id)
      ? draftFromSeed(seed, s)
      : task
        ? draftFromTask(task, s, props.occ)
        : props.id
          ? null
          : emptyDraft(s, { date: props.date, time: props.time, parentId: props.parentId });
  if (!draft) return null;
  // Тап по сетке задаёт начало и час на дело. Существующие дела и голосовые черновики не меняем.
  const timed = !seed && !props.id && props.date && props.time && !props.parentId;
  const initialDraft = timed ? reduceDraft(draft, { type: 'initEnd' }) : draft;
  return { draft: initialDraft, ui: initialUi(initialDraft, today, props.field ?? null) };
}

/** Раз серии для «только этот раз» и «этот и все следующие»: открытый в окне, иначе ближайший несделанный */
type SeriesRef = { occ: IsoDate; opened: boolean };

function seriesRef(task: Task, occ: IsoDate | null, today: IsoDate): SeriesRef | null {
  if (occ) return { occ, opened: true };
  const next = nextOpen(task, today);
  return next ? { occ: next, opened: false } : null;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Удаление серии — всегда с вопросом, даже если окно открыто без раза (лента, план, «Изменить»; QA-1 М2, М3):
 * только этот (ближайший) раз / этот и все следующие (как в старом приложении) / все повторы.
 * verb — подписи пунктов меню «⋯» («Удалить …»); без него — пункты окна «Удалить «…»?»
 */
function seriesDeleteActions(task: Task, ref: SeriesRef | null, verb: boolean): MenuAction[] {
  const prefix = verb ? 'удалить ' : '';
  const all: MenuAction = { label: capital(`${prefix}все повторы`), danger: true, onPress: () => removeTask(task.id) };
  if (!ref) return [all];
  const one = ref.opened ? 'этот раз' : `ближайший · ${shortDate(ref.occ)}`;
  const rest = ref.opened ? 'этот и все следующие' : 'ближайший и все следующие';
  return [
    { label: capital(`${prefix}только ${one}`), danger: true, onPress: () => removeTask(task.id, ref.occ) },
    { label: capital(`${prefix}${rest}`), danger: true, onPress: () => endSeriesBefore(task.id, ref.occ) },
    all,
  ];
}

/** Сохранить правку раза серии: только этот раз или этот и все следующие; «все» — обычное сохранение */
function saveSeries(d: EditorDraft, scope: 'one' | 'following' | 'all') {
  if (scope === 'all' || !d.id || !d.occ) {
    if (!saveDraft(d)) return notSaved(d);
    return leaveEditor();
  }
  if (!useStore.getState().saveSeriesEdit(d.id, d.occ, scope, draftToItem(d, { occurrence: true }))) return notSaved(d);
  leaveEditor();
}

/**
 * Окно открыто на разе серии — что спросить перед сохранением: меню «только этот / этот и следующие / все»,
 * 'none' — ничего не поменяли, null — сохранить как обычно (не серия; поменяли только конец серии; правило с первого раза)
 */
function seriesQuestion(d: EditorDraft, s: Parameters<typeof draftFromTask>[1]): { title: string; actions: MenuAction[] } | 'none' | null {
  const task = d.id ? useStore.getState().tasks.find((t) => t.id === d.id) : undefined;
  if (!task?.repeat || !task.date || !d.occ) return null;
  const diff = seriesDiff(d, draftFromTask(task, s, d.occ));
  if (!diff.changed) return 'none';
  if (diff.endOnly) return null;
  const first = d.occ <= task.date;
  const actions: MenuAction[] = [];
  if (!diff.rule) actions.push({ label: 'Только этот раз', onPress: () => saveSeries(d, 'one') });
  if (!first) actions.push({ label: 'Этот и все следующие', onPress: () => saveSeries(d, 'following') });
  actions.push({ label: 'Все повторы', onPress: () => saveSeries(d, 'all') });
  return actions.length > 1 ? { title: 'Изменить повторяющееся дело', actions } : null;
}

/** «Завершить повторы»: прошлые разы остаются, будущих больше нет. Последний раз — сегодня, открытый раз или своя дата */
function endActions(task: Task, occ: IsoDate | null, today: IsoDate, pickDate: () => void): MenuAction[] {
  const end = (last: IsoDate) => () => {
    useStore.getState().endSeries(task.id, last);
    leaveEditor();
  };
  const actions: MenuAction[] = [];
  if (task.date && today >= task.date) actions.push({ label: 'Сегодня', onPress: end(today) });
  if (occ && occ !== today && task.date && occ >= task.date) actions.push({ label: capital(shortDate(occ)), onPress: end(occ) });
  actions.push({ label: 'Выбрать дату…', onPress: pickDate });
  return actions;
}

export const TaskEditorContainer = signedInOnly(function TaskEditorRoot(props: TaskEditorContainerProps) {
  const clock = useClock();
  const [start] = useState(() => initial(props, clock.today));
  // Дело удалили (или его ещё нет на телефоне) — окно сразу закрывается
  useEffect(() => {
    if (!start) leaveEditor();
  }, [start]);
  return start ? <TaskEditor start={start} /> : null;
});

function TaskEditor({ start }: { start: EditorState }) {
  const s = useSnapshot();
  const clock = useClock();
  const insets = useInsets();
  const navigation = useNavigation();
  const colors = usePersonColors(s);
  const { state, dispatch, latest } = useEditorState(() => start);
  // Дело (или план подзадачи) при открытии — для слияния с правками, пришедшими, пока окно открыто
  const [base] = useState(() => saveBase(start.draft));
  const { draft } = state;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const titleRef = useRef<TextInput>(null);
  const noteRef = useRef<TextInput>(null);
  const [custom, setCustom] = useState<CustomReminder | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const closeCustom = useCallback(() => setCustom(null), []);

  // Черновик из голоса забран — в хранилище он больше не нужен
  useEffect(() => {
    if (useStore.getState().editorSeed) useStore.getState().setEditorSeed(null);
  }, []);

  const ctx = useRef<EditorContext>({ today: clock.today, snapshot: s });
  ctx.current = { today: clock.today, snapshot: s };

  const handlers = usePanelHandlers({
    dispatch,
    latest,
    ctx,
    onPickUntil: useCallback(() => setSheet('until'), []),
    onCustom: setCustom,
  });

  /** Сохранить и сделать планом: окно плана, поверх — новая подзадача. Не сохранилось (нет группы) — окно остаётся */
  const makePlan = useCallback(() => {
    const d = latest.current.draft;
    // Без названия — сначала назвать: курсор в заголовок
    if (!canSaveDraft(d)) return titleRef.current?.focus();
    Keyboard.dismiss();
    saveMerged(base, d, (r) => {
      const id = saveDraft(r);
      if (!id) return notSaved(r);
      router.replace(nav.planEditor(id));
      router.push(nav.taskEditor({ parentId: id, date: r.date }));
    });
  }, [latest, base]);

  /** Окно плана: уже открытое ниже (подзадачу открыли из него) — назад к нему, иначе новое */
  const openPlan = useCallback(
    (planId: ID) => {
      Keyboard.dismiss();
      openPlanEditor(navigation.getState(), planId);
    },
    [navigation],
  );

  const onField = useCallback(
    (field: TaskField) => {
      const d = latest.current.draft;
      switch (field) {
        case 'note':
          return noteRef.current?.focus();
        case 'end':
          // Без даты конца нет — сначала «КОГДА»
          if (!d.date) return dispatch({ type: 'toggle', field: 'when', today: ctx.current.today });
          dispatch({ type: 'initEnd' });
          dispatch({ type: 'collapse' });
          return setSheet('end');
        case 'subtasks':
          if (d.id && kidsOf(useStore.getState().tasks, d.id).length) return openPlan(d.id);
          return makePlan();
        default:
          return dispatch({ type: 'toggle', field, today: ctx.current.today });
      }
    },
    [dispatch, latest, makePlan, openPlan],
  );

  const onSave = useCallback(() => {
    const d = latest.current.draft;
    // Кнопка без названия недоступна; на всякий случай — курсор в заголовок
    if (!canSaveDraft(d)) return titleRef.current?.focus();
    Keyboard.dismiss();
    // Слияние с правками, пришедшими, пока окно открыто; конфликт — выбор, без него окно не закрывается
    saveMerged(base, d, (r, recheck) => {
      const ask = seriesQuestion(r, ctx.current.snapshot);
      if (ask === 'none') return leaveEditor();
      if (ask) {
        // Выбор серии — как был; данные снова изменились — перечитываем
        const actions = ask.actions.map((a) => ({
          ...a,
          onPress: () => {
            if (recheck()) a.onPress();
          },
        }));
        return useStore.getState().setMenu({ ...ask, actions });
      }
      // Новое дело без группы не сохраняется — не закрываем окно молча
      if (!saveDraft(r)) return notSaved(r);
      leaveEditor();
    });
  }, [latest, base]);

  const onDelete = useCallback(() => {
    const d = latest.current.draft;
    const st = useStore.getState();
    const task = d.id ? st.tasks.find((t) => t.id === d.id) : undefined;
    if (!task) return leaveEditor();
    if (!task.repeat || !task.date) return removeTask(task.id);
    st.setMenu({ title: `Удалить «${task.title}»?`, actions: seriesDeleteActions(task, seriesRef(task, d.occ, ctx.current.today), false) });
  }, [latest]);

  const onMore = useCallback(() => {
    const d = latest.current.draft;
    const st = useStore.getState();
    const task = d.id ? st.tasks.find((t) => t.id === d.id) : undefined;
    const kids = d.id ? kidsOf(st.tasks, d.id).length : 0;
    const actions: MenuAction[] = [];
    const planId = d.parentId ?? (task && kids ? task.id : null);
    if (planId) actions.push({ label: 'Открыть план', onPress: () => openPlan(planId) });
    else if (!d.repeat) actions.push({ label: 'Сделать планом', onPress: makePlan });
    if (d.date) actions.push({ label: 'Без даты', onPress: () => dispatch({ type: 'clearDate' }) });
    if (task?.repeat && task.date) {
      const ended = endActions(task, d.occ, ctx.current.today, () => setSheet('until'));
      actions.push({ label: 'Завершить повторы', onPress: () => st.setMenu({ title: 'Последний раз', actions: ended }) });
      actions.push(...seriesDeleteActions(task, seriesRef(task, d.occ, ctx.current.today), true));
    }
    else if (task) actions.push({ label: 'Удалить', danger: true, onPress: () => removeTask(task.id) });
    if (actions.length) st.setMenu({ title: d.title.trim() || 'Дело', actions });
  }, [dispatch, latest, makePlan, openPlan]);

  const onClearEnd = useCallback(() => dispatch({ type: 'clearEnd' }), [dispatch]);
  const onKind = useCallback((kind: TaskKind) => dispatch({ type: 'kind', kind }), [dispatch]);
  const onCelebrantName = useCallback((name: string) => dispatch({ type: 'celebrantName', name }), [dispatch]);
  const onCelebrantPick = useCallback((id: ID, name: string) => dispatch({ type: 'celebrantPick', id, name }), [dispatch]);
  const onChangeTitle = useCallback((title: string) => dispatch({ type: 'title', title }), [dispatch]);
  const onChangeNote = useCallback((note: string) => dispatch({ type: 'note', note }), [dispatch]);
  const onUntil = useCallback((until: string) => dispatch({ type: 'repeatEdit', edit: { kind: 'until', until } }), [dispatch]);

  const data = useMemo(() => taskEditorProps(state.draft, state.ui, s, clock), [state, s, clock]);
  // Чужое дело без прав админа: править можно только свои напоминания (сервер всё равно примет лишь «сделано»)
  const editable = useMemo(() => {
    const task = state.draft.id ? s.tasks.find((t) => t.id === state.draft.id) : undefined;
    return !task || canEditTask(task, s.groups, s.me.id);
  }, [state.draft.id, s]);
  const remindOnly = useCallback((field: TaskField) => (field === 'remind' ? onField(field) : undefined), [onField]);
  // Связи — у сохранённого дела (у нового ещё нечего связывать)
  const saved = state.draft.id ? s.tasks.find((t) => t.id === state.draft.id) : undefined;
  const linkSelf = useMemo(() => (saved ? taskRef(saved) : null), [saved]);
  const links = useMemo(() => (linkSelf ? <LinksContainer self={linkSelf} /> : null), [linkSelf]);
  const screen = useMemo<TaskEditorScreenProps>(
    () => ({
      ...data,
      creating: !state.draft.id,
      done: !!(saved && (saved.repeat ? state.draft.occ && saved.doneDates?.includes(state.draft.occ) : saved.doneAt)),
      onToggleDone: editable && saved && (!saved.repeat || state.draft.occ)
        ? () => useStore.getState().toggleTask(saved.id, state.draft.occ ?? undefined)
        : undefined,
      onQuickMove: editable ? (target) => {
        if (target === 'hour') dispatch({ type: 'laterHour' });
        else dispatch({ type: 'day', date: target === 'today' ? clock.today : isoOf(dayNo(clock.today) + 1) });
      } : undefined,
      canMoveHour: !!state.draft.time,
      whenPanel: data.whenPanel && { ...data.whenPanel, ...handlers.when },
      repeatPanel: data.repeatPanel && { ...data.repeatPanel, ...handlers.repeat },
      remindPanel: data.remindPanel && { ...data.remindPanel, ...handlers.remind },
      whoPanel: data.whoPanel && { ...data.whoPanel, ...handlers.who },
      visiblePanel: data.visiblePanel && { ...data.visiblePanel, ...handlers.visible },
      insets,
      titleRef,
      noteRef,
      onBack: leaveEditor,
      onMore,
      onChangeTitle,
      onChangeNote,
      onField,
      onClearEnd,
      onKind,
      onCelebrantName,
      onCelebrantPick,
      onDelete,
      onSave,
      links,
      ...(!editable && {
        onChangeTitle: undefined,
        onChangeNote: undefined,
        onField: remindOnly,
        onMore: undefined,
        onDelete: undefined,
        onClearEnd: undefined,
        onKind: undefined,
        onCelebrantName: undefined,
        onCelebrantPick: undefined,
      }),
    }),
    [data, dispatch, clock.today, state.draft.time, handlers, insets, onMore, onChangeTitle, onChangeNote, onField, onClearEnd, onKind, onCelebrantName, onCelebrantPick, onDelete, onSave, editable, remindOnly, links, saved, state.draft.id, state.draft.occ],
  );

  const color = colorOf(colors, draft.people[0] ?? draft.createdBy);

  return (
    <View style={styles.fill}>
      <TaskEditorScreen {...screen} />
      <EndSheet
        visible={sheet === 'end'}
        draft={draft}
        label={endLabel(draft) ?? data.when}
        color={color}
        today={clock.today}
        bottomInset={insets.bottom}
        dispatch={dispatch}
        onClose={closeSheet}
      />
      <UntilSheet
        visible={sheet === 'until'}
        until={draft.repeat?.until ?? null}
        from={draft.date ?? clock.today}
        today={clock.today}
        bottomInset={insets.bottom}
        onPick={onUntil}
        onClose={closeSheet}
      />
      <CustomRemindSheet kind={custom} bottomInset={insets.bottom} onAdd={handlers.addReminder} onClose={closeCustom} />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
