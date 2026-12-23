/**
 * Голосовые окна по видам (VoiceHost выбирает одно): запись и разбор, ожидание нажатия по ссылке,
 * C-Voice, C-AskDelete, C-AskMove, C-AskWeek / C-AskWeekend, ошибка.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react';
import { CardTaskEditor } from '@/components/CardTaskEditor';
import { VoiceAction, VoicePanel } from '@/screens/voice/RecordingSheet';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import type { VoiceTaskItem } from '@/adapters/voice/view';
import type { Clock, Snapshot } from '@/adapters/snapshot';
import { agendaSheetProps } from '@/adapters/voice/agenda';
import { deleteSheetProps, moveSheetProps } from '@/adapters/voice/change';
import { createFields } from '@/adapters/voice/create';
import { sheetHeader } from '@/adapters/voice/header';
import { problemSheet, type ProblemCard } from '@/adapters/voice/problem';
import { shortDate, voiceDay } from '@/lib/dates';
import { shiftIso } from '@/lib/span';
import { useStore } from '@/lib/store';
import { AddSheet } from '@/screens/home/HomeScreen';
import { MIN_HOLD_MS, recButtons, type RecButton, type RecMode } from '@/adapters/voice/recording';
import type { PlansAnswer } from '@/lib/plans';
import type { ChangeDraft, DraftItem } from '@/lib/types';
import { taskGroups } from '@/lib/visibility';
import { beginRecording, cancelVoice, recordedMs, disarmRecording, finishRecording, rateDown, rateUp, useVoiceRate, useVoiceSpend } from '@/lib/voice';
import { recDrag } from '@/ui/BottomNav';
import {
  AskAgendaSheet,
  AskDeleteSheet,
  AskMoveSheet,
  RecordingSheet,
  VoiceCreateSheet,
  VoiceSheet,
  type DeleteScope,
  type SheetAction,
  type VoiceRate,
} from '@/screens/voice';
import { VoiceResult } from '@/screens/voice/VoiceCreateSheet';
import type { Insets } from '../common/useInsets';
import {
  applyDelete,
  applyMove,
  closeCard,
  closeVoice,
  editChange,
  moveEditorItem,
  editVoiceItem,
  addManually,
  openAgenda,
  openMicSettings,
  openUsage,
  reparseVoice,
  retryVoice,
  saveVoiceItem,
} from './actions';
import { ProblemSheet } from './ProblemSheet';

/** Расход команды; оценка разбора показывается отдельно и его не заменяет */
export function useNote(): string | null {
  return useVoiceSpend((x) => x.note);
}

/** 👍 / 👎 разбора последней команды; нет номера команды (старый сервер, заглушка) — без оценки */
export function useRate(): VoiceRate | undefined {
  const id = useVoiceRate((x) => x.id);
  const value = useVoiceRate((x) => x.rating);
  return useMemo(() => (id ? { value, onUp: rateUp, onDown: rateDown } : undefined), [id, value]);
}

/** Шапка окна ответа: вместо ярлыка — расход команды («1 840 ТОК · 0,37 ₽»), если сервер его прислал; оценка разбора */
function useAnswerHeader(levels: readonly number[], ms: number, badge?: string) {
  const note = useNote();
  const rate = useRate();
  return useMemo(() => ({ ...sheetHeader(levels, ms, badge), ...(note && { note }), ...(rate && { rate }) }), [levels, ms, badge, note, rate]);
}

/* ---------- Подписи дел ---------- */

type SnapshotTask = Snapshot['tasks'][number];

const ONLY_ME = 'Только я';
/** «Сегодня · 10:00», «Завтра», «25 дек · 18:30», «Без даты» */
function whenLabel(date: string | null | undefined, time: string | null | undefined, clock: Clock): string {
  let day = 'Без даты';
  if (date) {
    if (date === clock.today) day = 'Сегодня';
    else if (date === shiftIso(clock.today, 1)) day = 'Завтра';
    else day = shortDate(date);
  }
  return time ? `${day} · ${time}` : day;
}

function groupsLabel(task: SnapshotTask, s: Snapshot): string {
  return taskGroups(task, s.groups, s.me.id).map((id) => s.groups.find(g => g.id === id)?.name).filter(Boolean).join(', ') || ONLY_ME;
}

/** Дело, к которому относится правка; для идей и списков — undefined */
function changedTask(change: ChangeDraft, s: Snapshot): SnapshotTask | undefined {
  return change.type === 'task' ? s.tasks.find((t) => t.id === change.chosen) : undefined;
}

/** Минуты от начала дня; дела без времени — в конец списка */
function timeOrder(time: string | null | undefined): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : 24 * 60;
}

/** Общее для окон: волна и длительность последней записи, отступ снизу */
export type SheetBase = { levels: readonly number[]; ms: number; bottomInset: number };

/* ---------- Запись и разбор ---------- */

const BUTTON: Record<RecButton, SheetAction> = {
  cancel: { key: 'cancel', label: 'Отмена', onPress: cancelVoice },
  done: { key: 'done', label: 'Разобрать', tone: 'primary', onPress: finishRecording },
};

type LiveProps = SheetBase & { live: boolean; mode: RecMode };

export function useTodayQuota() {
  const today = voiceDay();
  return useStore((s) => s.voiceQuotaDay === today ? s.voiceQuota : null);
}

export const LiveSheet = memo(function LiveSheet({ levels, ms, bottomInset, live, mode }: LiveProps) {
  const quota = useTodayQuota();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!live || mode !== 'hold') return;
    const timer = setTimeout(() => setReady(true), Math.max(0, MIN_HOLD_MS - recordedMs()));
    return () => clearTimeout(timer);
  }, [live, mode]);
  const header = useMemo(() => sheetHeader(levels, ms, undefined, live), [levels, ms, live]);
  const actions = useMemo(
    () => recButtons({ phase: live ? 'recording' : 'processing', mode }).map((b) => live ? BUTTON[b] : { ...BUTTON[b], label: 'Отменить' }),
    [live, mode],
  );
  // Удержание начинается до записи: к первому кадру окна кнопка, которую держат, уже известна
  const drag = live && mode === 'hold' ? recDrag() : null;
  return (
    <RecordingSheet header={header} quota={quota} ready={ready} mode={mode} actions={actions} drag={drag} bottomInset={bottomInset} onClose={cancelVoice} />
  );
});

/* ---------- Ссылка kstatiapp://record: запись только по нажатию ---------- */

const ARM_HEADER = sheetHeader([], 0);
const ARM_ACTIONS: SheetAction[] = [
  { key: 'cancel', label: 'Отмена', onPress: disarmRecording },
  { key: 'rec', label: 'Записать', tone: 'primary', onPress: () => void beginRecording() },
];

export const ArmSheet = memo(function ArmSheet({ bottomInset }: { bottomInset: number }) {
  return (
    <VoiceSheet
      header={ARM_HEADER}
      phrase="Записать команду?"
      quoted={false}
      actions={ARM_ACTIONS}
      onClose={disarmRecording}
      bottomInset={bottomInset}
    />
  );
});

/* ---------- C-Voice ---------- */

type CreateProps = SheetBase & { item: DraftItem; transcript: string; s: Snapshot };

/** Заголовок окна новой записи; null — прежнее окно */
function resultTitle(item: DraftItem): string | null {
  if (item.id) return null;
  switch (item.type) {
    case 'wish': return 'Новое желание';
    case 'watch': return 'Новый фильм';
    case 'idea': return 'Новая заметка';
    case 'task': return item.data.parentId ? 'Подзадача' : null;
    default: return null;
  }
}

/** Текст записи одной строкой, без разметки заголовков; у подзадачи — со временем */
function resultDescription(item: DraftItem): string {
  const parts = item.data.title.split(/\r?\n/).map((line) => line.replace(/^\s*#{1,6}(?:\s+|$)/, '').trim());
  if (item.type === 'task' && item.data.time) parts.push(item.data.time);
  return parts.filter(Boolean).join(' · ');
}

export const CreateSheet = memo(function CreateSheet({ item, transcript, s, levels, ms, bottomInset }: CreateProps) {
  const fields = useMemo(() => createFields(item, s), [item, s]);
  const onSave = useCallback(() => saveVoiceItem(item, transcript), [item, transcript]);
  const onEdit = useCallback(() => editVoiceItem(item, transcript), [item, transcript]);
  const quota = useTodayQuota();
  const note = useNote();
  const rate = useRate();
  const title = resultTitle(item);
  if (title) {
    return (
      <VoiceResult
        title={title}
        phrase={transcript}
        rate={rate}
        note={note ?? undefined}
        quota={quota}
        bottomInset={bottomInset}
        rows={[]}
        description={resultDescription(item)}
        confirmLabel="Открыть редактор"
        onConfirm={onEdit}
        onClose={closeCard}
        onRetry={retryVoice}
        onReparse={reparseVoice}
        onUsage={openUsage}
      />
    );
  }
  return (
    <VoiceCreateSheet
      quota={quota}
      onRetry={retryVoice}
      onReparse={reparseVoice}
      onUsage={openUsage}
      duration={sheetHeader(levels, ms).duration}
      note={note ?? undefined}
      rate={rate}
      levels={levels}
      recording={false}
      phrase={transcript}
      fields={fields}
      bottomInset={bottomInset}
      onCancel={closeCard}
      onEdit={onEdit}
      onSave={onSave}
      onClose={closeCard}
    />
  );
});

/* ---------- C-AskDelete ---------- */

type ChangeProps = SheetBase & { change: ChangeDraft; transcript: string; s: Snapshot; clock: Clock };

/** VoiceHost ставит key по команде: новый ответ — выбор «этот раз / все» заново */
export const DeleteSheet = memo(function DeleteSheet({ change, transcript, s, clock, levels, ms, bottomInset }: ChangeProps) {
  const data = useMemo(() => deleteSheetProps(change, s, clock), [change, s, clock]);
  const [scope, setScope] = useState<DeleteScope>(data?.scope ?? 'all');
  const occ = data?.occ ?? null;
  const onDelete = useCallback(() => applyDelete(change, scope, occ), [change, scope, occ]);
  const header = useAnswerHeader(levels, ms, 'Удалить');
  const quota = useTodayQuota();
  const task = useMemo(() => {
    if (!data) return null;
    const source = changedTask(change, s);
    if (!source) return data.task;
    return { ...data.task, meta: `${whenLabel(data.occ ?? source.date, source.time, clock)} · ${groupsLabel(source, s)}` };
  }, [data, change, s, clock]);
  if (!data || !task) return null;
  return (
    <AskDeleteSheet
      header={header}
      phrase={transcript}
      quota={quota}
      onRetry={retryVoice}
      onReparse={reparseVoice}
      onUsage={openUsage}
      isTask={change.type === 'task'}
      task={task}
      onceLabel={data.onceLabel}
      scope={scope}
      bottomInset={bottomInset}
      onScopeChange={setScope}
      onCancel={closeCard}
      onDelete={onDelete}
      onClose={closeCard}
    />
  );
});

/* ---------- C-AskMove ---------- */

type MoveProps = ChangeProps & { backRef?: Ref<() => boolean> };

export function DiscardVoiceChanges({ bottomInset, onContinue }: { bottomInset: number; onContinue: () => void }) {
  const { c } = useTheme();
  return (
    <VoicePanel title="Закрыть без сохранения?" onClose={onContinue} bottomInset={bottomInset}>
      <Text style={{ fontFamily: fonts.sans500, fontSize: 15, lineHeight: 21, color: c.muted, marginVertical: 9 }}>
        Изменения в делах пропадут. Команда уже учтена.
      </Text>
      <VoiceAction label="Продолжить редактирование" tone="primary" onPress={onContinue} />
      <VoiceAction label="Закрыть без сохранения" onPress={closeVoice} />
    </VoicePanel>
  );
}

const moveDrafts = new WeakMap<ChangeDraft, VoiceTaskItem>();

export const MoveSheet = memo(function MoveSheet({ change: initial, transcript, s, clock, levels, ms, bottomInset, backRef }: MoveProps) {
  const [editing, setEditing] = useState(false);
  const [guard, setGuard] = useState(false);
  const [edited, setEdited] = useState<VoiceTaskItem | null>(() => moveDrafts.get(initial) ?? null);
  const requestClose = useCallback(() => edited ? setGuard(true) : closeVoice(), [edited]);
  const change = useMemo<ChangeDraft>(() => {
    if (!edited) return initial;
    const { date, time, title, people, endDate, endTime, repeat } = edited.data;
    return { ...initial, patch: { date, time, title, people, endDate, endTime, repeat } };
  }, [initial, edited]);
  const draft = useMemo(() => edited ?? moveEditorItem(initial, s), [edited, initial, s]);
  // Сохранение в редакторе обновляет лишь предпросмотр. Дело меняется по кнопке «Перенести».
  const data = useMemo(() => moveSheetProps(change, s, clock) ?? moveSheetProps(initial, s, clock), [change, initial, s, clock]);
  useImperativeHandle(backRef, () => () => {
    if (editing || useVoiceRate.getState().asking) return false;
    if (guard) setGuard(false);
    else requestClose();
    return true;
  }, [editing, guard, requestClose]);
  const quota = useTodayQuota();
  const shown = useMemo(() => {
    if (!data) return null;
    const source = changedTask(change, s);
    if (!source) return { task: data.task, changes: data.changes };
    const date = change.occ ?? source.date;
    // null в правке — поле очищено, undefined — не менялось
    const nextDate = change.patch?.date === undefined ? date : change.patch.date;
    const nextTime = change.patch?.time === undefined ? source.time : change.patch.time;
    return {
      task: { ...data.task, meta: [
        !data.changes.some(c => c.key === 'when') && whenLabel(date, source.time, clock),
        groupsLabel(source, s),
        source.repeat && (change.occ ? 'Только этот раз' : data.task.tag),
      ].filter(Boolean).join(' · ') },
      changes: data.changes.map((c) =>
        c.key === 'when' ? { ...c, was: whenLabel(date, source.time, clock), now: whenLabel(nextDate, nextTime, clock) } : c,
      ),
    };
  }, [data, change, s, clock]);
  const badge = data?.badge;
  const header = useAnswerHeader(levels, ms, badge);
  const onConfirm = useCallback(() => applyMove(initial, edited ?? undefined), [initial, edited]);
  const onEdit = useCallback(() => draft ? setEditing(true) : editChange(initial, s), [draft, initial, s]);
  const original = changedTask(initial, s);
  const unchanged = !!edited && !!original && initial.action === 'update' &&
    (initial.patch?.date !== undefined || initial.patch?.time !== undefined) &&
    edited.data.date === (initial.occ ?? original.date) && edited.data.time === original.time;
  if (!data || !shown) return null;
  if (guard) return <DiscardVoiceChanges bottomInset={bottomInset} onContinue={() => setGuard(false)} />;
  return (
    <>
    <AskMoveSheet
      disabled={unchanged}
      header={header}
      phrase={transcript}
      quota={quota}
      onRetry={retryVoice}
      onReparse={reparseVoice}
      onUsage={openUsage}
      task={shown.task}
      changes={shown.changes}
      conflicts={data.conflicts}
      confirmLabel={data.confirmLabel}
      bottomInset={bottomInset}
      onCancel={requestClose}
      onEdit={onEdit}
      onConfirm={onConfirm}
      onClose={requestClose}
    />
    {draft && <CardTaskEditor
      item={editing ? draft : null}
      onClose={() => setEditing(false)}
      onRemove={() => setEditing(false)}
      onSave={(next) => {
        const updated = { ...draft, data: next };
        moveDrafts.set(initial, updated);
        setEdited(updated);
        setEditing(false);
      }}
    />}
    </>
  );
});

/* ---------- C-AskWeek / C-AskWeekend ---------- */

type AgendaProps = SheetBase & { answer: PlansAnswer; transcript: string; s: Snapshot; clock: Clock; insets: Insets };

/** Планы на один день: заголовок и плоский список дел по времени; для периода и поиска («…») — null */
function singleDayProps(answer: PlansAnswer, days: ReturnType<typeof agendaSheetProps>['days'], clock: Clock) {
  if (!answer.singleDay || answer.title.startsWith('«')) return null;
  const day = whenLabel(answer.from, null, clock);
  const isToday = answer.from === clock.today;
  const isTomorrow = answer.from === shiftIso(clock.today, 1);
  const rows = days
    .flatMap((d) => [...d.items])
    .sort((a, b) => timeOrder(a.time) - timeOrder(b.time))
    .map((item) => {
      // id строки — taskKey + '/' + день
      const slash = item.id.lastIndexOf('/');
      const key = slash < 0 ? item.id : item.id.slice(0, slash);
      const group = answer.sections
        .filter((section) => section.taskIds.includes(key))
        .map((section) => (section.groupId === '@me' ? ONLY_ME : section.groupName))
        .join(', ');
      // Прочерк вместо времени не показываем
      const time = item.time && /[^\s—–-]/.test(item.time) ? item.time : null;
      const meta = [whenLabel(answer.from, time, clock), group, item.done ? 'Сделано' : ''].filter(Boolean).join(' · ');
      return { key: item.id, title: item.title, meta };
    });
  return {
    heading: isToday ? 'Планы на сегодня' : isTomorrow ? 'Планы на завтра' : `Планы · ${day}`,
    rows,
    emptyText: isToday || isTomorrow ? `${day} дел нет.` : `На ${day} дел нет.`,
  };
}

export const AgendaSheet = memo(function AgendaSheet({ answer, transcript, s, clock, levels, ms, bottomInset }: AgendaProps) {
  const data = useMemo(() => agendaSheetProps(answer, s, clock), [answer, s, clock]);
  const single = useMemo(() => singleDayProps(answer, data.days, clock), [answer, data.days, clock]);
  const quota = useTodayQuota();
  const header = useAnswerHeader(levels, ms, 'Показать');
  const groupId = data.groupId;
  const view = data.view;
  const onOpen = useCallback(() => openAgenda(answer, { groupId, view }), [answer, groupId, view]);
  return (
    <AskAgendaSheet
      header={header}
      phrase={transcript}
      quota={quota}
      onRetry={retryVoice}
      onReparse={reparseVoice}
      onUsage={openUsage}
      title={data.title}
      count={data.count}
      days={data.days}
      free={answer.singleDay ? undefined : data.free}
      {...single}
      openLabel={data.openLabel}
      bottomInset={bottomInset}
      onOpen={onOpen}
      onClose={closeCard}
    />
  );
});

/* ---------- Ошибка ---------- */

export const ErrorSheet = memo(function ErrorSheet({ card, levels, ms, bottomInset }: SheetBase & { card: ProblemCard }) {
  const data = useMemo(() => problemSheet(card), [card]);
  const header = useAnswerHeader(levels, ms);
  const [adding, setAdding] = useState(false);
  const quota = useTodayQuota();
  return (
    <>
    <ProblemSheet
      header={header}
      data={data}
      card={card}
      quota={quota}
      bottomInset={bottomInset}
      onClose={closeVoice}
      onRetry={retryVoice}
      onOpenSettings={openMicSettings}
      onAdd={() => setAdding(true)}
    />
    <AddSheet
      visible={adding}
      onClose={() => setAdding(false)}
      onCreate={(kind) => addManually(kind === 'note' ? 'idea' : kind, data.add?.title ?? '')}
    />
    </>
  );
});
