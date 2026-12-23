/**
 * Голосовые окна поверх всех экранов: состояние s.voice × s.card (source 'voice') × ожидание нажатия
 * по ссылке kstatiapp://record. Что рисует хост, а что старый CardSheet — voiceView (одна функция для обоих).
 * Запись и разбор — окно над нижней навигацией (REC не закрыта); как начата запись (пальцем / нажатием) — useVoiceUi.held.
 * Android «назад» закрывает окно (запись — отменяет).
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';
import type { Snapshot } from '@/adapters/snapshot';
import { reviewTasks, voiceGroup, voiceView, type VoiceTaskItem } from '@/adapters/voice/view';
import { CardTaskEditor } from '@/components/CardTaskEditor';
import { addDays, fromISODate, shortDate, toISODate } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { closeRateDown, sendRateDown, useVoiceRate, useVoiceUi } from '@/lib/voice';
import { VoiceAction, VoicePanel } from '@/screens/voice/RecordingSheet';
import { VoiceResult } from '@/screens/voice/VoiceCreateSheet';
import { InputSheet } from '@/ui/InputSheet';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { useSignedIn } from '../common/signedIn';
import { useClock } from '../common/useClock';
import { useInsets } from '../common/useInsets';
import { useSnapshot } from '../common/useSnapshot';
import { closeVoice, retryVoice, saveVoiceTasks } from './actions';
import { useLevelHistory, useRecordedMs } from './useLevelHistory';
import {
  AgendaSheet,
  ArmSheet,
  CreateSheet,
  DeleteSheet,
  ErrorSheet,
  LiveSheet,
  MoveSheet,
  useNote,
  useRate,
  useTodayQuota,
} from './VoiceSheets';

/** Столбиков в волне шапки (VoiceSheet) */
const BARS = 54;

/** Escape / «назад» внутри окна; false — событие не наше (открыт редактор или отзыв) */
type BackAction = () => boolean;

type ReviewRow = { id: string; item: VoiceTaskItem };
type ReviewState = {
  rows: ReviewRow[];
  picked: Record<string, boolean | undefined>;
  dirty: boolean;
  groupId: string | null;
};
// Отмена перезаписи возвращает ту же карточку. Храним правки только на время её жизни.
const reviews = new WeakMap<VoiceTaskItem[], ReviewState>();

function saveLabel(n: number): string {
  if (n === 0) return 'Выберите дело';
  if (n === 1) return 'Сохранить дело';
  const tens = n % 100;
  const ones = n % 10;
  const teen = tens >= 11 && tens <= 14;
  const word = !teen && ones === 1 ? 'дело' : !teen && ones >= 2 && ones <= 4 ? 'дела' : 'дел';
  return `Сохранить ${n} ${word}`;
}

type TaskReviewProps = {
  items: VoiceTaskItem[];
  transcript: string;
  s: Snapshot;
  bottomInset: number;
  backRef: Ref<BackAction>;
};

/** Проверка новых дел перед сохранением: отметки, правка, дубли */
function TaskReview({ items, transcript, s, bottomInset, backRef }: TaskReviewProps) {
  const { c } = useTheme();
  const previous = reviews.get(items);
  const [rows, setRows] = useState<ReviewRow[]>(() =>
    previous?.rows ?? items.map((item, i) => ({ id: `task-${i}`, item: { ...item, key: item.key || `task-${i}` } })),
  );
  // Группа фиксируется при открытии: смена группы не должна незаметно менять видимость дел
  const [groupId] = useState(() => previous ? previous.groupId : voiceGroup(s));
  // Только ручные отличия от отметки по умолчанию (всё, кроме дублей)
  const [picked, setPicked] = useState<ReviewState['picked']>(() => previous?.picked ?? {});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(previous?.dirty ?? false);
  const [guard, setGuard] = useState(false);
  const quota = useTodayQuota();
  const { today } = useClock();
  const tomorrow = toISODate(addDays(fromISODate(today), 1));
  const day = (date: string | null) => !date ? 'Без даты' : date === today ? 'Сегодня'
    : date === tomorrow ? 'Завтра' : shortDate(date);
  const note = useNote();
  const rate = useRate();

  const reviewed = useMemo(() => {
    const checks = groupId ? reviewTasks(rows.map((r) => r.item), s, groupId) : [];
    return rows.map((row, i) => ({ ...row, item: checks[i]?.item ?? row.item, duplicate: checks[i]?.duplicate ?? false, visible: checks[i]?.visible ?? [] }));
  }, [rows, s, groupId]);

  const list = reviewed.map((r) => ({ ...r, checked: picked[r.id] ?? !r.duplicate }));
  const selected = list.filter((r) => r.checked);
  const orphan = selected.find(({ item }) => !!item.data.parentId && !s.tasks.some((t) => t.id === item.data.parentId && !t.parentId));

  let blocked: string | undefined;
  if (!groupId) blocked = 'Не удалось определить группу. Выберите группу и повторите запись.';
  else if (voiceGroup(s) !== groupId) blocked = 'Группа изменилась. Вернитесь в прежнюю группу или повторите запись.';
  else if (orphan) blocked = `Дело, к которому относится «${orphan.item.data.title}», удалено. Снимите отметку, чтобы сохранить остальные.`;

  const requestClose = () => {
    if (dirty) setGuard(true);
    else closeVoice();
  };

  useImperativeHandle(backRef, () => () => {
    if (editingId !== null || useVoiceRate.getState().asking) return false;
    if (guard) setGuard(false);
    else requestClose();
    return true;
  });

  const applyRows = (next: ReviewRow[]) => {
    setRows(next);
    if (editingId) setPicked((prev) => ({ ...prev, [editingId]: undefined }));
    setDirty(true);
    setEditingId(null);
  };

  const confirm = () => {
    if (!groupId || blocked || selected.length === 0) return;
    // Дубль попадает сюда только после ручной отметки
    saveVoiceTasks(
      selected.map((r) => (r.duplicate ? { ...r.item, force: true } : r.item)),
      groupId,
    );
  };

  if (guard) {
    return (
      <VoicePanel title="Закрыть без сохранения?" onClose={() => setGuard(false)} bottomInset={bottomInset}>
        <Text style={{ fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20, color: c.muted, marginVertical: 14 }}>
          Изменения в делах пропадут. Команда уже учтена.
        </Text>
        <VoiceAction label="Продолжить редактирование" tone="primary" onPress={() => setGuard(false)} />
        <VoiceAction label="Закрыть без сохранения" onPress={() => closeVoice()} />
      </VoicePanel>
    );
  }

  return (
    <>
      <VoiceResult
        title={rows.length === 1 ? 'Новое дело' : 'Новые дела'}
        phrase={transcript}
        rows={list.map(({ id, item, duplicate, visible, checked }) => {
          const names = visible.map((v) => s.groups.find((g) => g.id === v)?.name ?? v);
          const audience = !groupId ? [] : names.length > 0 ? names : ['Только я'];
          return {
            key: id,
            title: item.data.title,
            meta: [day(item.data.date), item.data.time, ...audience].filter(Boolean).join(' · '),
            checked,
            duplicate,
            onEdit: () => setEditingId(id),
            onToggle: () =>
              setPicked((prev) => {
                const next = !checked;
                return { ...prev, [id]: next === !duplicate ? undefined : next };
              }),
          };
        })}
        note={note ?? undefined}
        rate={rate}
        quota={quota}
        bottomInset={bottomInset}
        onClose={requestClose}
        onRetry={() => {
          reviews.set(items, { rows, picked, dirty, groupId });
          retryVoice();
        }}
        onConfirm={confirm}
        confirmLabel={saveLabel(selected.length)}
        disabled={selected.length === 0 || !!blocked}
        description={blocked}
      />
      <CardTaskEditor
        item={reviewed.find((r) => r.id === editingId)?.item ?? null}
        onSave={(data) => applyRows(rows.map((r) => (r.id === editingId ? { ...r, item: { ...r.item, data, force: false } } : r)))}
        onClose={() => setEditingId(null)}
        onRemove={() => rows.length > 1 ? applyRows(rows.filter((r) => r.id !== editingId)) : closeVoice()}
      />
    </>
  );
}

export function VoiceHost() {
  const phase = useStore((s) => s.voice);
  const card = useStore((s) => s.card);
  const signedIn = useSignedIn();
  const { armed, cancelling, held } = useVoiceUi(useShallow((u) => ({ armed: u.armed, cancelling: u.cancelling, held: u.held })));
  const s = useSnapshot();
  const clock = useClock();
  const insets = useInsets();
  const levels = useLevelHistory(BARS);
  const live = phase === 'recording';
  const ms = useRecordedMs(live);

  const view = useMemo(() => (card && signedIn ? voiceView(card, s, clock) : null), [card, signedIn, s, clock]);
  const asking = useVoiceRate((x) => x.asking);
  const backRef = useRef<BackAction | null>(null);

  const busy = phase === 'recording' || (phase === 'processing' && !cancelling);
  const visible = busy || !!view || (armed && phase === 'idle');

  useEffect(() => {
    if (!visible) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useVoiceRate.getState().asking) return;
      const back = backRef.current;
      if (back) {
        if (back()) e.preventDefault();
        return;
      }
      e.preventDefault();
      closeVoice();
    };
    if (Platform.OS === 'web') document.addEventListener('keydown', escape);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const back = backRef.current;
      if (back) back();
      else closeVoice();
      return true;
    });
    return () => {
      sub.remove();
      if (Platform.OS === 'web') document.removeEventListener('keydown', escape);
    };
  }, [visible]);

  if (!visible) return null;
  const base = { levels, ms, bottomInset: insets.bottom };
  let sheet: ReactNode = null;
  if (busy) sheet = <LiveSheet {...base} live={live} mode={held ? 'hold' : 'tap'} />;
  else if (view?.kind === 'create') sheet = <CreateSheet {...base} item={view.item} transcript={view.transcript} s={s} />;
  else if (view?.kind === 'delete')
    sheet = (
      <DeleteSheet
        key={`${view.transcript}|${view.change.key}|${view.change.chosen}|${view.change.occ ?? ''}`}
        {...base}
        change={view.change}
        transcript={view.transcript}
        s={s}
        clock={clock}
      />
    );
  else if (view?.kind === 'move') sheet = <MoveSheet {...base} change={view.change} transcript={view.transcript} s={s} clock={clock} />;
  else if (view?.kind === 'agenda')
    sheet = <AgendaSheet {...base} answer={view.answer} transcript={view.transcript} s={s} clock={clock} insets={insets} />;
  else if (view?.kind === 'tasks')
    sheet = (
      <TaskReview
        key={view.transcript}
        items={view.items}
        transcript={view.transcript}
        s={s}
        bottomInset={insets.bottom}
        backRef={backRef}
      />
    );
  else if (view?.kind === 'problem') sheet = <ErrorSheet {...base} card={view.card} />;
  else sheet = <ArmSheet bottomInset={insets.bottom} />;

  return (
    <Animated.View
      entering={Platform.OS === 'web' ? undefined : FadeIn.duration(140)}
      exiting={Platform.OS === 'web' ? undefined : FadeOut.duration(120)}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none">
      {sheet}
      <InputSheet
        visible={asking}
        value=""
        multiline
        maxLength={500}
        title="Что должно было получиться"
        submitLabel="Отправить"
        bottomInset={insets.bottom}
        onSubmit={sendRateDown}
        onClose={closeRateDown}
      />
    </Animated.View>
  );
}
