/**
 * Действия голосовых окон: сохранить, применить правку, открыть редактор или календарь.
 * Окно закрывается до изменения данных — иначе на миг его подхватил бы CardSheet (запись стала дубликатом, дело пропало).
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { emptyDraft } from '@/components/CardSheet';
import { deleteChange, editItem, editSeed, occOfChange } from '@/adapters/voice/change';
import type { AgendaSheetData } from '@/adapters/voice/agenda';
import type { Snapshot } from '@/adapters/snapshot';
import type { DeleteScope } from '@/screens/voice';
import { track } from '@/lib/analytics';
import type { PlansAnswer } from '@/lib/plans';
import { instance, occurrences } from '@/lib/recur';
import { same } from '@/lib/merge';
import { uid } from '@/lib/ids';
import { useStore } from '@/lib/store';
import { canEditTask, voiceGroup } from '@/lib/visibility';
import type { VoiceTaskItem } from '@/adapters/voice/view';
import { INBOX, type ChangeDraft, type DraftItem, type ID, type ItemType } from '@/lib/types';
import { TAB_FOR, beginRecording, cancelVoice, handleTranscript } from '@/lib/voice';
import { toPlanGrid, toTabRoute, toTopic } from '../common/go';
import { nav } from '../common/nav';
import { accountRoutes } from '../account/routes';
import { withUndo } from '../quick/actions';

const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

export const closeCard = () => useStore.getState().setCard(null);

/** Закрыть всё голосовое: запись или разбор — отменить, окно ссылки или ответа — закрыть (автомат adapters/voice/recording) */
export const closeVoice = () => cancelVoice();

export const retryVoice = () => void beginRecording();

/** Та же фраза ещё раз: без новой записи, считается отдельной командой */
export function reparseVoice() {
  const text = useStore.getState().card?.transcript?.trim();
  if (text) void handleTranscript(text);
}

export function openUsage() {
  closeCard();
  router.push('/settings/usage');
}

export function saveVoiceTasks(items: VoiceTaskItem[], groupId: ID) {
  const s = useStore.getState();
  const card = s.card;
  if (!items.length || card?.source !== 'voice' || !('items' in card) || s.voice !== 'idle') return;
  if (voiceGroup(s) !== groupId || items.some(({ data }) =>
    data.parentId && !s.tasks.some((t) => t.id === data.parentId && !t.parentId))) return;
  const n = items.length;
  const noun = n % 100 >= 11 && n % 100 <= 14 ? 'дел' : n % 10 === 1 ? 'дело' : [2, 3, 4].includes(n % 10) ? 'дела' : 'дел';
  const label = n === 1 ? 'Дело сохранено' : `Сохранено ${n} ${noun}`;
  s.setCard(null);
  if (!s.saveItems(items, { groupId, label }).length) return showNoGroup(card.transcript ?? '');
  if (items[0]?.data.date) s.setCalendarDate(items[0].data.date);
  track('save', { type: 'task', source: 'voice' });
  success();
}

export function openMicSettings() {
  closeCard();
  Linking.openSettings().catch(() => {});
}

/** Тема первой из только что созданных идей (куда перейти после сохранения); не идея — null */
export function createdIdeaTopic(created: readonly ID[]): ID | null {
  const idea = useStore.getState().ideas.find((x) => created.includes(x.id));
  return idea ? (idea.topicId ?? INBOX) : null;
}

/** Дело и «Смотреть» живут в группе: без неё запись не сохранилась — говорим об этом в том же окне, а не закрываем молча */
function showNoGroup(transcript: string) {
  useStore.getState().setCard({ source: 'voice', transcript, problem: 'info', query: 'Нет группы' });
}

/** C-Voice «Сохранить»: запись → вкладка её типа (идея — в тему, подзадача — в план) */
export function saveVoiceItem(item: DraftItem, transcript = '') {
  const s = useStore.getState();
  s.setCard(null);
  const created = s.saveItems([item]);
  if (!created.length) return showNoGroup(transcript);
  track('save', { type: item.type, source: 'voice' });
  success();
  if (item.type === 'idea') toTopic(createdIdeaTopic(created) ?? INBOX);
  else if (item.type === 'task' && item.data.parentId) toPlanGrid(item.data.parentId);
  else toTabRoute(TAB_FOR[item.type]);
}

/** Экран новой заметки с черновиком. Текст идёт через хранилище, не через URL; ничего не сохраняется */
export function openVoiceNote(text: string, topicId: ID | null = null, newTopic?: string | null) {
  const st = useStore.getState();
  if (!st.me) return;
  const id = uid();
  useStore.setState({
    voiceNoteSeed: { id, ownerId: st.me.id, text, newTopic: newTopic?.trim() || null },
    card: null,
  });
  router.push(nav.note(id, topicId));
}

/** C-Voice «Изменить»: дело — полный редактор, новая идея — экран заметки, остальное — старое окно правки */
export function editVoiceItem(item: DraftItem, transcript: string) {
  const s = useStore.getState();
  if (item.type === 'watch' && !item.id && !s.groups.length) return offerFilmGroup();
  if (item.type === 'idea' && !item.id) {
    openVoiceNote(item.data.title, item.data.topicId, item.data.newTopic);
    return;
  }
  if (item.type !== 'task') {
    s.setCard({ source: 'voice', transcript, items: [item], editing: true });
    return;
  }
  // Родителя могли удалить, пока окно было открыто
  const { parentId } = item.data;
  if (!item.id && parentId && !s.tasks.some((t) => t.id === parentId && !t.parentId)) {
    s.setCard({ source: 'voice', transcript, problem: 'notFound' });
    return;
  }
  s.setCard(null);
  s.setEditorSeed({ ...item.data, ...(item.id ? { id: item.id } : null) });
  router.push(nav.taskEditor({}));
}

/**
 * Можно ли применить действие: голосовой ответ всё ещё открыт (второе нажатие — молча мимо),
 * дело существует, его можно менять, и выбранный раз не удалён. Иначе — объяснение в том же окне
 */
function canApply(change: ChangeDraft, occ: string | null): boolean {
  const s = useStore.getState();
  const card = s.card;
  if (card?.source !== 'voice' || !('changes' in card)) return false;
  const current = card.changes.some((c) =>
    c.key === change.key && c.type === change.type && c.chosen === change.chosen && c.action === change.action);
  if (!current) return false;
  if (change.type !== 'task') return true;

  const transcript = card.transcript ?? '';
  const task = s.tasks.find((t) => t.id === change.chosen);
  if (!task) {
    s.setCard({ source: 'voice', transcript, problem: 'notFound' });
    return false;
  }
  if (card.originalTask && !same(card.originalTask, task)) {
    s.setCard({ source: 'voice', transcript, problem: 'info', query: 'Дело изменилось. Проверьте его и повторите команду.' });
    return false;
  }
  if (!s.me || !canEditTask(task, s.groups, s.me.id)) {
    s.setCard({ source: 'voice', transcript, problem: 'info', query: 'Нет прав на изменение этого дела' });
    return false;
  }
  if (occ && (!task.repeat || !occurrences(task, occ, occ).length)) {
    s.setCard({ source: 'voice', transcript, problem: 'info', query: 'Этого повтора уже нет' });
    return false;
  }
  return true;
}

/** C-AskDelete «Удалить»: этот раз или вся серия. Дело — остаёмся на том же экране */
export function applyDelete(change: ChangeDraft, scope: DeleteScope, occ: string | null) {
  if (!canApply(change, scope === 'one' ? occ : null)) return;
  const s = useStore.getState();
  s.setCard(null);
  s.applyChanges([deleteChange(change, scope, occ)]);
  success();
  if (change.type !== 'task') toTabRoute(TAB_FOR[change.type]);
}

/** Черновик дела для редактора в шторке: правка применена, но ничего не сохранено. Один раз серии — уже без повтора */
export function moveEditorItem(change: ChangeDraft, s: Snapshot): VoiceTaskItem | null {
  if (change.type !== 'task' || change.action !== 'update') return null;
  const task = s.tasks.find((t) => t.id === change.chosen);
  if (!task) return null;
  const occ = occOfChange(change, s);
  // Подставляем сам раз вместо серии, чтобы дата и время конца считались от него
  const source: Snapshot = occ
    ? { ...s, tasks: s.tasks.map((t) => (t.id === task.id ? { ...instance(task, occ), id: task.id } : t)) }
    : s;
  const seed = editSeed(change, source);
  if (!seed) return null;
  const { id: _id, ...fields } = seed;
  const data = occ ? { ...fields, repeat: null } : fields;
  return { type: 'task', key: change.key, id: change.chosen, data };
}

/** C-AskMove: перенести / сохранить / отметить. edited — дело из редактора в шторке. Правка дела оставляет на том же экране */
export function applyMove(change: ChangeDraft, edited?: VoiceTaskItem) {
  const s = useStore.getState();
  const occ = change.type === 'task' ? occOfChange(change, s) : null;
  if (!canApply(change, occ)) return;

  if (change.type !== 'task' || change.action !== 'update') {
    s.setCard(null);
    s.applyChanges([change]);
    success();
    toTabRoute(TAB_FOR[change.type]);
    return;
  }

  const transcript = s.card?.source === 'voice' && 'changes' in s.card ? (s.card.transcript ?? '') : '';
  const original = s.tasks.find((t) => t.id === change.chosen);
  const before = occ ?? original?.date ?? null;
  const date = edited ? edited.data.date : change.patch?.date === undefined ? before : change.patch.date;
  const beforeTime = original?.time;
  const time = edited ? edited.data.time : change.patch?.time;
  const moved = !!date && (date !== before || (time !== undefined && time !== beforeTime));
  const label = moved ? 'Дело перенесено' : 'Дело изменено';

  s.setCard(null);
  if (edited && occ) {
    // Отмена уже есть внутри saveSeriesEdit
    if (!s.saveSeriesEdit(change.chosen, occ, 'one', edited)) {
      s.setCard({ source: 'voice', transcript, problem: 'info', query: 'Не удалось сохранить изменения' });
      return;
    }
  } else if (edited) {
    withUndo(label, () => {
      s.saveItems([{ ...edited, id: change.chosen }]);
    });
  } else {
    withUndo(label, () => {
      s.applyChanges([change]);
    });
  }
  if (date && moved) s.setCalendarDate(date);
  success();
}

/**
 * C-AskMove «Изменить». Правка дела редактируется внутри шторки (moveEditorItem → applyMove), здесь ничего не делаем.
 * Отметка — редактор этого дела.
 * Хотелка, «Смотреть», идея — старое окно правки
 */
export function editChange(change: ChangeDraft, s: Snapshot) {
  const store = useStore.getState();
  if (change.type !== 'task') {
    const item = editItem(change, s);
    store.setCard(item ? { source: 'edit', items: [item], editing: true } : null);
    return;
  }
  if (change.action === 'update') return;
  const occ = occOfChange(change, s);
  store.setCard(null);
  router.push(nav.taskEditor({ id: change.chosen, ...(occ ? { occ } : null) }));
}

/** C-AskWeek / C-AskWeekend «Открыть неделю / день» */
export function openAgenda(answer: PlansAnswer, data: Pick<AgendaSheetData, 'groupId' | 'view'>) {
  const s = useStore.getState();
  s.setCard(null);
  if (data.groupId) s.selectGroup(data.groupId);
  s.setCalendarDate(answer.from);
  s.setTasksView(data.view);
  toTabRoute(nav.tab('tasks'));
}

/** У фильма обязательно должна быть группа. */
function offerFilmGroup() {
  const s = useStore.getState();
  s.setCard(null);
  s.setMenu({
    title: 'Фильмы собирают вместе — создайте группу или войдите по коду',
    actions: [
      { label: 'Создать группу', onPress: () => router.push(accountRoutes.createGroup('onboarding')) },
      { label: 'Войти по коду', onPress: () => router.push(accountRoutes.joinGroup('onboarding')) },
    ],
  });
}

export function addManually(type: ItemType, title: string) {
  if (type === 'watch' && !useStore.getState().groups.length) return offerFilmGroup();
  if (type === 'idea') {
    openVoiceNote(title.trim() ? title : '# ');
    return;
  }
  const s = useStore.getState();
  s.setCard(null);
  if (type === 'task') {
    s.setEditorSeed({ title, date: null, time: null });
    router.push(nav.taskEditor({}));
    return;
  }
  s.setCard({ source: 'manual', items: [emptyDraft(type, title)], editing: true });
}
