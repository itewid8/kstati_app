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
import { Keyboard, Platform, ScrollView, StyleSheet, View, type TextInput } from 'react-native';
import { canSaveDraft, draftFromSeed, draftFromTask, draftToItem, emptyDraft, initialUi, reduceDraft, seriesDiff, type EditorDraft, type EditorState } from '@/adapters/editors/draft';
import { endLabel } from '@/adapters/editors/labels';
import { taskEditorProps } from '@/adapters/editors/taskEditor';
import { seriesOptions } from '@/adapters/common/series';
import { colorOf } from '@/adapters/common/people';
import { kidsOf } from '@/adapters/common/tasks';
import { dayNo, isoOf, type IsoDate } from '@/lib/calendarLayout';
import { longDate, shortDate } from '@/lib/dates';
import { nextOpen } from '@/lib/recur';
import { useStore, type Menu, type MenuAction } from '@/lib/store';
import type { ID, Task, TaskKind } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';
import type { CustomReminder } from '@/screens/editors/panels/RemindPanel';
import { TaskEditorScreen, type TaskEditorScreenProps, type TaskField } from '@/screens/editors/TaskEditorScreen';
import { ET } from '@/screens/editors/components/text';
import { TopBar, fonts, size as S, space, useTheme } from '@/ui';
import { useDensity } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { usePlanTransfer } from '../quick/usePlanTransfer';
import { openPlanEditor, toPlanGrid } from '../common/go';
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
  whenClash,
  useEditorState,
  usePanelHandlers,
  type EditorContext,
} from './useEditorState';
import { spacing } from '@/ui/tokens';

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
        ? draftFromTask(task, s, props.occ ?? (task.repeat && task.date ? seriesRef(task, null, today)?.occ : null))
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

/** Поля для вопроса при выходе */
const FIELDS: readonly (readonly [string, readonly (keyof EditorDraft)[]])[] = [
  ['название', ['title']],
  ['дата', ['date']],
  ['время', ['time']],
  ['окончание', ['endDate', 'endTime']],
  ['повтор', ['repeat']],
  ['кто', ['people']],
  ['описание', ['note']],
  ['напоминания', ['mine', 'shared']],
  ['тип', ['kind']],
  ['именинник', ['celebrant']],
  ['видимость', ['only', 'share']],
];
const flat = (v: unknown) => JSON.stringify(typeof v === 'string' ? v.trim() : (v ?? null));
const changedFields = (d: EditorDraft, from: EditorDraft): string[] =>
  FIELDS.filter(([, keys]) => keys.some((k) => flat(d[k]) !== flat(from[k]))).map(([name]) => name);

/** Экранная клавиатура в браузере: Keyboard.isVisible() там всегда false */
function webKeyboard(): boolean {
  if (Platform.OS !== 'web') return false;
  const v = window.visualViewport;
  const tag = document.activeElement?.tagName ?? '';
  return !!v && (tag === 'INPUT' || tag === 'TEXTAREA') && window.innerHeight - v.height * v.scale > 120;
}

type RemoveEvent = {
  preventDefault: () => void;
  data: { action: Readonly<{ type: string; payload?: object; source?: string; target?: string }> };
};

/**
 * Только свой введённый фрагмент: новое поле целиком или единичная вставка между неизменными началом и концом.
 * Замена, удаление, несколько правок или повтор исходного текста — '' (чужое не показываем)
 */
function ownFragment(from: EditorDraft, to: EditorDraft, key: 'title' | 'note'): string {
  // По символам, а не по UTF-16: эмодзи не режем
  const a = Array.from(from[key] ?? '');
  const b = Array.from(to[key] ?? '');
  let part = b.join('');
  if (a.join('').trim()) {
    if (b.length <= a.length) return '';
    let p = 0;
    while (p < a.length && a[p] === b[p]) p++;
    let q = 0;
    while (q < a.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    if (p + q !== a.length) return '';
    part = b.slice(p, b.length - q).join('');
  }
  const text = part.trim();
  const foreign = [from.title, from.note].map((v) => (v ?? '').trim()).filter(Boolean);
  return foreign.some((v) => v.includes(text) || text.includes(v)) ? '' : text;
}

/** Запись недоступна: объяснение, «Назад» и, если есть, свои фрагменты для выделения */
function Unavailable({ reason, title, note, top, onBack }: { reason: string; title: string; note: string; top: number; onBack: () => void }) {
  const { c } = useTheme();
  const density = useDensity();
  const side = density.px(space.side);
  const own = [['Ваш фрагмент названия', title], ['Ваш фрагмент описания', note]] as const;
  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <TopBar
        lead={{ kind: 'back', label: 'Назад', onBack }}
        actions={[]}
        iconSize={S.iconSmall}
        style={[styles.top, { left: side, right: side, top: top + S.topBarTop }]}
      />
      <ScrollView
        style={{ marginTop: top + density.titleTop }}
        contentContainerStyle={{ paddingHorizontal: side, paddingBottom: density.px(spacing[16]), gap: density.px(spacing[12]) }}
      >
        <Text accessibilityRole="header" style={[ET.editorTitle, { fontFamily: fonts.sans600, color: c.text }]}>
          Запись недоступна
        </Text>
        <Text accessibilityRole="alert" style={[ET.description, { color: c.text }]}>{reason}</Text>
        {own.map(([label, text]) =>
          text ? (
            <View key={label} style={{ gap: density.px(spacing[4]) }}>
              <Text style={[ET.description, { color: c.muted }]}>{label}</Text>
              <Text selectable style={[ET.description, { color: c.text }]}>{text}</Text>
            </View>
          ) : null,
        )}
      </ScrollView>
    </View>
  );
}

/** Меню могло открыться до отзыва прав — проверяем в момент нажатия */
function canChange(id: ID, me: ID): boolean {
  const s = pickSnapshot(useStore.getState());
  const task = s.tasks.find((t) => t.id === id);
  if (s.me.id === me && task && canEditTask(task, s.groups, s.me.id)) return true;
  useStore.getState().notice('Дело недоступно для изменений');
  return false;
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
function seriesQuestion(
  d: EditorDraft,
  s: Parameters<typeof draftFromTask>[1],
  save: (scope: 'one' | 'following' | 'all') => void,
): Pick<Menu, 'title' | 'actions' | 'choice'> | 'none' | null {
  const task = d.id ? useStore.getState().tasks.find((t) => t.id === d.id) : undefined;
  if (!task?.repeat || !task.date || !d.occ) return null;
  const diff = seriesDiff(d, draftFromTask(task, s, d.occ));
  if (!diff.changed) return 'none';
  if (diff.endOnly) return null;
  const first = d.occ <= task.date;
  const scopes = [...(diff.rule ? [] : ['one'] as const), ...(first ? [] : ['following'] as const), 'all'] as const;
  if (scopes.length < 2) return null;
  const from = draftFromTask(task, s, d.occ);
  const moved = (d.date ?? null) !== (from.date ?? null) || (d.time ?? null) !== (from.time ?? null);
  const { options, days, when } = seriesOptions(task, d.occ, scopes, moved ? 'move' : 'edit');
  const change = moved ? [d.date !== from.date && d.date ? longDate(d.date) : '', d.time ?? 'без времени'].filter(Boolean).join(' · ') : undefined;
  return {
    title: moved ? 'Перенос дела' : 'Изменение повторов',
    choice: { lead: { title: d.title.trim() || task.title, meta: when, change }, days, hint: 'Остальные даты не изменятся.' },
    actions: options.map(({ scope, ...o }) => ({ ...o, onPress: () => save(scope) })),
  };
}

/** «Завершить повторы»: прошлые разы остаются, будущих больше нет. Последний раз — сегодня, открытый раз или своя дата */
function endActions(task: Task, occ: IsoDate | null, today: IsoDate, me: ID, pickDate: () => void): MenuAction[] {
  const end = (last: IsoDate) => () => {
    if (!canChange(task.id, me)) return;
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
  // С чем сравнивать при выходе; у нового дела название и описание из голоса — уже несохранённое
  const [origin] = useState<EditorDraft>(() => (start.draft.id ? base.draft : { ...start.draft, title: '', note: '' }));
  /** Выход разрешён без вопроса (сохранили, удалили, открыли план) */
  const free = useRef(false);
  const [, wake] = useState(0);
  // Дело (у новой подзадачи — план) пропало, права отозваны или сменился аккаунт
  const targetId = draft.id ?? draft.parentId;
  const target = targetId ? s.tasks.find((t) => t.id === targetId) : undefined;
  const switched = s.me.id !== base.me;
  const editable = target ? canEditTask(target, s.groups, s.me.id) || (!draft.id && !base.editable) : !targetId;
  const revoked =
    base.editable && !editable && (!draft.id || changedFields(draft, { ...origin, mine: draft.mine }).length > 0);
  // Выходим сами (удалили, сохранили) — экран недоступности не мелькает
  const blocked = switched || (!free.current && ((!!targetId && !target) || revoked));
  // Свой фрагмент — только если запись на месте и аккаунт прежний (отозвано лишь право изменения)
  const fragment = (k: 'title' | 'note') => (blocked && !switched && target ? ownFragment(origin, draft, k) : '');
  const clash = useMemo(() => (target && draft.id && editable ? whenClash(base, draft, s) : null), [target, draft, editable, base, s]);
  const lock = useRef(blocked);
  lock.current = blocked;
  const exit = useCallback((go: () => void = leaveEditor) => {
    free.current = true;
    go();
  }, []);
  const freed = useCallback(
    (a: MenuAction): MenuAction => ({
      ...a,
      onPress: () => {
        const id = latest.current.draft.id;
        if (id && canChange(id, base.me)) exit(a.onPress);
      },
    }),
    [latest, exit, base],
  );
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
    if (d.id && !canChange(d.id, base.me)) return;
    // Без названия — сначала назвать: курсор в заголовок
    if (!canSaveDraft(d)) return titleRef.current?.focus();
    Keyboard.dismiss();
    saveMerged(base, d, (r) => {
      const id = saveDraft(r);
      if (!id) return r.id ? exit(() => notSaved(r)) : notSaved(r);
      free.current = true;
      router.replace(nav.planEditor(id));
      router.push(nav.taskEditor({ parentId: id, date: r.date }));
    });
  }, [latest, base, exit]);

  /** Сохранить правки; done — вместе с ними поставить (true) или снять (false) отметку выполнения */
  const commit = useCallback((done?: boolean) => {
    const d = latest.current.draft;
    // Кнопка без названия недоступна; на всякий случай — курсор в заголовок
    if (!canSaveDraft(d)) return titleRef.current?.focus();
    Keyboard.dismiss();
    // Слияние с правками, пришедшими, пока окно открыто; конфликт — выбор, без него окно не закрывается
    saveMerged(base, d, (r, recheck) => {
      const complete = (status: boolean, scope?: 'one' | 'following') => {
        // Уже сохранили и выходим — второе нажатие не считается
        if (free.current) return;
        free.current = true;
        const item = scope ? draftToItem(r, { occurrence: true }) : draftToItem(r);
        // Повтор добавили этими же правками — отмечаем только раз с датой дела, а не всю серию
        const occ = r.occ ?? (r.repeat ? r.date : null) ?? undefined;
        if (useStore.getState().saveTaskCompletion(item, status, occ, scope)) return leaveEditor();
        // Не сохранилось (сообщение уже показано) — остаёмся, вопрос при выходе снова нужен
        free.current = false;
        wake((n) => n + 1);
      };
      const ask = seriesQuestion(r, ctx.current.snapshot, (scope) =>
        done === undefined ? exit(() => saveSeries(r, scope)) : complete(done, scope === 'all' ? undefined : scope),
      );
      if (ask === 'none') return done === undefined ? exit() : complete(done);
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
      if (done !== undefined) return complete(done);
      // Новое дело без группы не сохраняется — не закрываем окно молча
      if (!saveDraft(r)) return r.id ? exit(() => notSaved(r)) : notSaved(r);
      exit();
    });
  }, [latest, base, exit]);
  const onSave = useCallback(() => commit(), [commit]);

  /** Есть изменения — спросить (true); закрыли меню — остаёмся в окне */
  const askLeave = useCallback(
    (go: () => void): boolean => {
      const fields = changedFields(latest.current.draft, origin);
      if (!fields.length || lock.current) return false;
      useStore.getState().setMenu({
        title: `Изменено: ${fields.join(', ')}`,
        actions: [
          { label: 'Сохранить', onPress: onSave },
          { label: 'Не сохранять', danger: true, onPress: () => exit(go) },
        ],
      });
      return true;
    },
    [latest, origin, onSave, exit],
  );

  /** Окно плана: уже открытое ниже (подзадачу открыли из него) — назад к нему, иначе новое. Есть правки — сначала вопрос */
  const openPlan = useCallback(
    (planId: ID) => {
      Keyboard.dismiss();
      const go = () => openPlanEditor(navigation.getState(), planId);
      if (!askLeave(go)) exit(go);
    },
    [navigation, askLeave, exit],
  );

  const { choose, transferSheet } = usePlanTransfer();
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
          if (d.id && !d.repeat && !d.parentId && !changedFields(d, origin).length) {
            Keyboard.dismiss();
            return choose('pickTask', d.id, makePlan, toPlanGrid);
          }
          return makePlan();
        default:
          return dispatch({ type: 'toggle', field, today: ctx.current.today });
      }
    },
    [dispatch, latest, makePlan, openPlan, origin, choose],
  );

  // В браузере фокус уходит до onPress — клавиатуру запоминаем в начале касания
  const webUp = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const down = () => {
      webUp.current = webKeyboard();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, []);

  const onBack = useCallback(() => {
    // Каркас уже вызвал dismiss, но isVisible() сбросится только по событию скрытия
    const up = webUp.current || Keyboard.isVisible();
    webUp.current = false;
    if (up) return Keyboard.dismiss();
    if (!askLeave(leaveEditor)) exit();
  }, [askLeave, exit]);

  useEffect(() => {
    const offRemove = navigation.addListener('beforeRemove', (e: RemoveEvent) => {
      if (free.current || !changedFields(latest.current.draft, origin).length) return;
      // Сохранить нельзя — выход без вопроса
      if (lock.current) return;
      e.preventDefault();
      if (webKeyboard() || Keyboard.isVisible()) return Keyboard.dismiss();
      askLeave(() => navigation.dispatch(e.data.action));
    });
    // План открылся поверх и закрыт — вопрос при выходе снова нужен
    const offFocus = navigation.addListener('focus', () => {
      free.current = false;
      wake((n) => n + 1);
    });
    return () => {
      offRemove();
      offFocus();
    };
  }, [navigation, latest, origin, askLeave]);

  // Нативный свайп iOS может обойти beforeRemove — с изменениями он выключен
  const dirty = changedFields(draft, origin).length > 0;
  useEffect(() => {
    if (!dirty) return undefined;
    navigation.setOptions({ gestureEnabled: false });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [navigation, dirty]);

  const onDelete = useCallback(() => {
    const d = latest.current.draft;
    const st = useStore.getState();
    const task = d.id ? st.tasks.find((t) => t.id === d.id) : undefined;
    if (!task) return exit();
    if (!canChange(task.id, base.me)) return;
    if (!task.repeat || !task.date) return exit(() => removeTask(task.id));
    st.setMenu({ title: `Удалить «${task.title}»?`, actions: seriesDeleteActions(task, seriesRef(task, d.occ, ctx.current.today), false).map(freed) });
  }, [latest, exit, freed, base]);

  const onMore = useCallback(() => {
    const d = latest.current.draft;
    const st = useStore.getState();
    const task = d.id ? st.tasks.find((t) => t.id === d.id) : undefined;
    const kids = d.id ? kidsOf(st.tasks, d.id).length : 0;
    const actions: MenuAction[] = [];
    const planId = d.parentId ?? (task && kids ? task.id : null);
    if (planId) actions.push({ label: 'Открыть план', onPress: () => openPlan(planId) });
    else if (!d.repeat) {
      if (task && !changedFields(d, origin).length) {
        actions.push({ label: 'В план', afterClose: true, onPress: () => choose('pickPlan', task.id, makePlan, toPlanGrid) });
      }
      actions.push({ label: 'Сделать планом', onPress: makePlan });
    }
    if (d.date) actions.push({ label: 'Без даты', onPress: () => dispatch({ type: 'clearDate' }) });
    if (task?.repeat && task.date) {
      const ended = endActions(task, d.occ, ctx.current.today, base.me, () => {
        if (canChange(task.id, base.me)) setSheet('until');
      });
      actions.push({ label: 'Завершить повторы', onPress: () => st.setMenu({ title: 'Последний раз', actions: ended }) });
      actions.push(...seriesDeleteActions(task, seriesRef(task, d.occ, ctx.current.today), true).map(freed));
    }
    else if (task) actions.push({ label: 'Удалить', danger: true, onPress: () => { if (canChange(task.id, base.me)) exit(() => removeTask(task.id)); } });
    if (actions.length) st.setMenu({ title: d.title.trim() || 'Дело', actions });
  }, [dispatch, latest, makePlan, openPlan, exit, freed, base, origin, choose]);

  const onClearEnd = useCallback(() => dispatch({ type: 'clearEnd' }), [dispatch]);
  const onKind = useCallback((kind: TaskKind) => dispatch({ type: 'kind', kind }), [dispatch]);
  const onCelebrantName = useCallback((name: string) => dispatch({ type: 'celebrantName', name }), [dispatch]);
  const onCelebrantPick = useCallback((id: ID, name: string) => dispatch({ type: 'celebrantPick', id, name }), [dispatch]);
  const onChangeTitle = useCallback((title: string) => dispatch({ type: 'title', title }), [dispatch]);
  const onChangeNote = useCallback((note: string) => dispatch({ type: 'note', note }), [dispatch]);
  const onUntil = useCallback((until: string) => dispatch({ type: 'repeatEdit', edit: { kind: 'until', until } }), [dispatch]);

  const data = useMemo(() => taskEditorProps(state.draft, state.ui, s, clock), [state, s, clock]);
  // Чужое дело без прав админа: править можно только свои напоминания (сервер всё равно примет лишь «сделано»)
  const remindOnly = useCallback((field: TaskField) => (field === 'remind' ? onField(field) : undefined), [onField]);
  // Связи — у сохранённого дела (у нового ещё нечего связывать)
  const saved = state.draft.id ? s.tasks.find((t) => t.id === state.draft.id) : undefined;
  const linkSelf = useMemo(() => (saved ? taskRef(saved) : null), [saved]);
  const links = useMemo(() => (linkSelf ? <LinksContainer self={linkSelf} row /> : null), [linkSelf]);
  const done = !!(saved && (saved.repeat ? state.draft.occ && saved.doneDates?.includes(state.draft.occ) : saved.doneAt));
  const screen = useMemo<TaskEditorScreenProps>(
    () => ({
      ...data,
      whenNotice: clash ? { text: clash, action: 'Сравнить', onPress: () => commit() } : undefined,
      creating: !state.draft.id,
      done,
      dirty,
      onSaveDone: editable && saved && (!saved.repeat || state.draft.occ) ? () => commit(!done) : undefined,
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
      onBack,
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
    [data, onBack, dispatch, clock.today, state.draft.time, handlers, insets, onMore, onChangeTitle, onChangeNote, onField, onClearEnd, onKind, onCelebrantName, onCelebrantPick, onDelete, onSave, editable, remindOnly, links, saved, state.draft.id, state.draft.occ, done, dirty, commit, clash],
  );

  if (blocked) {
    const reason = switched
      ? 'Аккаунт изменён. Правки прежнего аккаунта скрыты.'
      : target
        ? 'Больше нет прав на изменение. Правки не сохранены.'
        : 'Запись удалена или доступ к ней закрыт. Правки не сохранены.';
    return <Unavailable reason={reason} title={fragment('title')} note={fragment('note')} top={insets.top} onBack={onBack} />;
  }

  const color = colorOf(colors, draft.people[0] ?? draft.createdBy);

  return (
    <View style={styles.fill}>
      <TaskEditorScreen {...screen} />
      {transferSheet}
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

const styles = StyleSheet.create({ fill: { flex: 1 }, top: { position: 'absolute' } });
