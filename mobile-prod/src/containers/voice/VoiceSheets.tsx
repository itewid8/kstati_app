/**
 * Голосовые окна по видам (VoiceHost выбирает одно): запись и разбор, ожидание нажатия по ссылке,
 * C-Voice, C-AskDelete, C-AskMove, C-AskWeek / C-AskWeekend, ошибка.
 */
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { dayNo } from '@/lib/calendarLayout';
import type { Clock, Snapshot } from '@/adapters/snapshot';
import { agendaSheetProps } from '@/adapters/voice/agenda';
import { deleteSheetProps, moveSheetProps } from '@/adapters/voice/change';
import { createFields } from '@/adapters/voice/create';
import { sheetHeader } from '@/adapters/voice/header';
import { problemSheet, type ProblemCard } from '@/adapters/voice/problem';
import { voiceDay } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { AddSheet } from '@/screens/home/HomeScreen';
import { MIN_HOLD_MS, recButtons, type RecButton, type RecMode } from '@/adapters/voice/recording';
import type { PlansAnswer } from '@/lib/plans';
import type { ChangeDraft, DraftItem } from '@/lib/types';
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
import type { Insets } from '../common/useInsets';
import {
  applyDelete,
  applyMove,
  closeCard,
  closeVoice,
  editChange,
  editVoiceItem,
  addManually,
  openAgenda,
  openMicSettings,
  retryVoice,
  saveVoiceItem,
} from './actions';
import { ProblemSheet } from './ProblemSheet';

/** Расход команды, а сразу после оценки — пару секунд ответ на неё («СПАСИБО») */
export function useNote(): string | null {
  return useVoiceSpend((x) => x.note);
}

function useHeaderNote(): string | null {
  const spend = useNote();
  const flash = useVoiceRate((x) => x.flash);
  return flash ? flash.text : spend;
}

/** 👍 / 👎 разбора последней команды; нет номера команды (старый сервер, заглушка) — без оценки */
export function useRate(): VoiceRate | undefined {
  const id = useVoiceRate((x) => x.id);
  const value = useVoiceRate((x) => x.rating);
  return useMemo(() => (id ? { value, onUp: rateUp, onDown: rateDown } : undefined), [id, value]);
}

/** Шапка окна ответа: вместо ярлыка — расход команды («1 840 ТОК · 0,37 ₽»), если сервер его прислал; оценка разбора */
function useAnswerHeader(levels: readonly number[], ms: number, badge?: string) {
  const note = useHeaderNote();
  const rate = useRate();
  return useMemo(() => ({ ...sheetHeader(levels, ms, badge), ...(note && { note }), ...(rate && { rate }) }), [levels, ms, badge, note, rate]);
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

export const CreateSheet = memo(function CreateSheet({ item, transcript, s, levels, ms, bottomInset }: CreateProps) {
  const fields = useMemo(() => createFields(item, s), [item, s]);
  const onSave = useCallback(() => saveVoiceItem(item, transcript), [item, transcript]);
  const onEdit = useCallback(() => editVoiceItem(item, transcript), [item, transcript]);
  const quota = useTodayQuota();
  const note = useNote();
  const rate = useRate();
  return (
    <VoiceCreateSheet
      quota={quota}
      onRetry={retryVoice}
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
  if (!data) return null;
  return (
    <AskDeleteSheet
      header={header}
      phrase={transcript}
      task={data.task}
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

export const MoveSheet = memo(function MoveSheet({ change, transcript, s, clock, levels, ms, bottomInset }: ChangeProps) {
  const data = useMemo(() => moveSheetProps(change, s, clock), [change, s, clock]);
  const badge = data?.badge;
  const header = useAnswerHeader(levels, ms, badge);
  const onConfirm = useCallback(() => applyMove(change), [change]);
  const onEdit = useCallback(() => editChange(change, s), [change, s]);
  if (!data) return null;
  return (
    <AskMoveSheet
      header={header}
      phrase={transcript}
      task={data.task}
      changes={data.changes}
      conflicts={data.conflicts}
      confirmLabel={data.confirmLabel}
      bottomInset={bottomInset}
      onCancel={closeCard}
      onEdit={onEdit}
      onConfirm={onConfirm}
      onClose={closeCard}
    />
  );
});

/* ---------- C-AskWeek / C-AskWeekend ---------- */

/** Окно без списка дел: поля и ручка, шапка, фраза в две строки, шапка списка, кнопки (см. VoiceSheet, AgendaList) */
const AGENDA_CHROME = 215;
/** Рамка «Свободно» с отступом */
const FREE_BOX = 58;
const TOP_GAP = 8;

type AgendaProps = SheetBase & { answer: PlansAnswer; transcript: string; s: Snapshot; clock: Clock; insets: Insets };

export const AgendaSheet = memo(function AgendaSheet({ answer, transcript, s, clock, insets, levels, ms, bottomInset }: AgendaProps) {
  const { height } = useWindowDimensions();
  // Окно не прокручивается: что не влезло под верхний край — последним днём «ЕЩЁ N»
  const mayFree = answer.who?.length === 1 && dayNo(answer.to) - dayNo(answer.from) <= 2;
  const maxHeight = height - insets.top - insets.bottom - TOP_GAP - AGENDA_CHROME - (mayFree ? FREE_BOX : 0);
  const data = useMemo(() => agendaSheetProps(answer, s, clock, { maxHeight }), [answer, s, clock, maxHeight]);
  const header = useAnswerHeader(levels, ms, 'Показать');
  const groupId = data.groupId;
  const view = data.view;
  const onOpen = useCallback(() => openAgenda(answer, { groupId, view }), [answer, groupId, view]);
  return (
    <AskAgendaSheet
      header={header}
      phrase={transcript}
      title={data.title}
      count={data.count}
      days={data.days}
      free={data.free}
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
