import { create } from 'zustand';
import { markEventsRead, mergeEventReads, undoEventsRead } from './activity';
import { createJSONStorage, persist } from 'zustand/middleware';
import { makeNoteTopic, isTopicRoot, topicTitle } from './noteTopic';
import { readUiScale, type UiScale } from './uiScale';
import { API_URL } from './config';
import { errorText, failKind, opKey, request, type Op, type OpResult } from './net';
import { opsResults } from './http';
import { enqueue, type DirectOutcome } from './outbox';
import {
  migrateQuarantine,
  quarantineAccept,
  quarantineReject,
  quarantineSupersede,
  QUARANTINE_MAX,
  quarantineTake,
  type Quarantined,
} from './quarantine';
import { fileStorage, flushStorage } from './storage';
import { shortDate, toISODate, voiceDay } from './dates';
import { nextOpen } from './recur';
import { DEFAULT_REMINDERS, migrateRules } from './remind';
import * as M from './mock';
import { NO_PHONE_SETTINGS, type PhoneCal, type PhoneCalSettings, type PhoneDraft, type PhoneEvent, type PhoneExt } from './phoneCalendar';
import { uid as newUid } from './ids';
import { changeFolders, folderChangeLabel, folderTree, type FolderChange } from './folders';
import type { IncomingNote } from './noteImport';
import { addToTrash, canRestore, removedEntries, restore as restoreFromTrash, trashKey, type TrashEntry } from './trash';
import { applyAccess, canEditTask, PERSONAL as PERSONAL_VIEW, newTaskShare as shareFor } from './visibility';
import type { GroupAccessChoice, GroupPreview } from './ops';
import { applyChangeList, editSeriesOcc, ownTopic, saveCompletedTask, saveDraftItems, skipOcc, syncParent, toggleOcc, type Lists, type SavedIds, type SeriesScope } from './edits';
import { captureList, isEmptyUndo, revertList, type ListUndo } from './undo';
import type { Revs } from './remote';
import type { PlansAnswer } from './plans';
import {
  emptyFilters,
  NICK_RULE,
  canRemoveMember,
  type Activity,
  type ChangeDraft,
  type Gender,
  type PersonColor,
  type GroupCategory,
  type ThemePref, type MicMode,
  type DraftItem,
  type Group,
  type ID,
  type Idea,
  type Link,
  type LinkRef,
  type Me,
  type Topic,
  type ReminderRule,
  type ReminderSettings,
  type Task,
  type TaskDraft,
  type TaskReminderOverride,
  type User,
  type VoiceLang,
  type WatchFilters,
  type WatchItem,
  type Wish,
} from './types';

import { uid } from './ids';
import { PERSONAL } from './visibility';
import { linkedToDeleted, noteRef, pairsToLink, taskRef, watchRef, wishRef, canLink, canDeleteLinked, refExists, refKey, sameRef } from './linked';
export { uid };
const code = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
};

/** Сообщение внизу экрана: с отменой (после удаления) или просто текст (restore нет) */
export type Undo = { label: string; groupNotice?: ID; restore?: () => void; watchId?: ID; filmEdit?: boolean; at: number;
  completion?: { id: ID; occ?: string }; taskEdit?: ID };

/** Сколько висит «ВЕРНУТЬ». Пока висит, правка не уходит на сервер (sync.ts ждёт): вернули — серверу нечего отменять */
export const UNDO_MS = 5000;

/** Сколько ещё ждать отправки: висит «ВЕРНУТЬ» — до её конца */
export const undoHoldLeft = (u: Undo | null, now = Date.now()): number => (u?.restore ? Math.max(0, u.at + UNDO_MS - now) : 0);

/** Состояние карточки (bottom sheet) */
export type Card =
  | {
      source: 'voice' | 'manual' | 'edit';
      transcript?: string;
      items: DraftItem[];
      editing: boolean;
    }
  | { source: 'voice'; transcript: string; changes: ChangeDraft[]; originalTask?: Task }
  | { source: 'voice'; transcript: string; plans: PlansAnswer }
  | {
      source: 'voice';
      transcript: string;
      problem: 'notUnderstood' | 'silence' | 'unknownPerson' | 'notFound' | 'offline' | 'server' | 'micDenied' | 'info';
      person?: string;
      query?: string;
      /** техническая причина — видна под текстом ошибки */
      detail?: string;
    };

export type VoicePhase = 'idle' | 'recording' | 'processing';
export type TasksView = 'list' | 'day' | 'week' | 'month' | 'year';


/** Меню действий по долгому нажатию */
export type MenuAction = { label: string; afterClose?: boolean; danger?: boolean; onPress: () => void; /** Только для выбора с подтверждением (choice) */ sub?: string; value?: string; dates?: readonly string[]; confirm?: string };
export type Menu = {
  title: string; actions: MenuAction[]; accountMessage?: string;
  /** Выбор с переключателями и подтверждением вместо списка действий */
  choice?: { text?: string; lead?: { title: string; meta?: string; change?: string }; days?: readonly { date: string; done?: boolean }[]; hint?: string; keep?: string; open?: boolean };
};

export type NickStatus = 'free' | 'taken' | 'invalid' | 'same';

/** Без адреса сервера приложение работает в демо-режиме на выдуманных данных — для работы над дизайном */
export const DEMO = !API_URL;

export type { Me };

/** Счётчик голосовых команд за сегодня (GET /voice/quota и поле left в ответе /voice) */
export type VoiceQuota = { limit: number; used: number; left: number };

/** Черновик для окна дела, пришедший из голоса или «Изменить»: id — правка существующего */
export type EditorSeed = TaskDraft & { id?: ID };

export type { Revs, SavedIds };
const emptyRevs = (): Revs => ({ groups: {}, owners: {} });

/** Модуль синхронизации подключается сюда при запуске (чтобы не было циклического импорта) */
export const syncHooks = { kick: () => {} };

/**
 * Сессии, у которых идёт прямая отправка правки (ответ нужен сразу): пока запрос в полёте, flush и pull этой сессии ждут —
 * операция из очереди не уйдёт второй раз, а pull не затрёт правку до ответа. По окончании отправка сама запускает синхронизацию
 */
const directCount = new Map<object, number>();
export const busy = (session: object | null | undefined): boolean => !!session && (directCount.get(session) ?? 0) > 0;

/**
 * Правки «как с сервера»: синхронизация не превращает их в операции очереди.
 * Так применяется ответ /sync и то, что сервер делает сам (исключение участника удаляет его записи в группе)
 */
let remoteDepth = 0;
export const isApplyingRemote = () => remoteDepth > 0;
export function applyRemote(fn: () => void): void {
  remoteDepth++;
  try {
    fn();
  } finally {
    remoteDepth--;
  }
}

/** Отложенное аккаунта, из которого вышли: вернётся при входе в тот же аккаунт */
type Parked = { outbox: Op[]; quarantine: Quarantined[]; trash: TrashEntry[]; reminders: ReminderSettings };

type State = {
  me: Me | null;
  /** Токен входа на сервер */
  session: { token: string } | null;
  /**
   * Сервер отверг токен (401) и мы вышли из аккаунта: экраны переходят на вход.
   * Сбрасывается при входе и при обычном выходе
   */
  authLost: boolean;
  /** Изменения, ещё не отправленные на сервер (офлайн-очередь). Сохраняется на диск сразу при постановке */
  outbox: Op[];
  /** Сколько правок ждут отправки (outbox.length): для значка «не отправлено» в контейнерах */
  pendingCount: number;
  /**
   * Неотправленные правки аккаунтов, из которых вышли (сами или по 401): вернутся в очередь при входе в тот же аккаунт.
   * Иначе выход без связи (или истёкший токен) стирал бы правки
   */
  parked: Record<ID, Parked>;
  /** Какие ревизии групп и людей уже скачаны */
  revs: Revs;
  /** offline — последняя попытка связи с сервером не удалась */
  net: 'ok' | 'offline';
  users: User[];
  groups: Group[];
  currentGroupId: ID | null;
  tasks: Task[];
  wishes: Wish[];
  watch: WatchItem[];
  /** Идеи: мои темы и темы, которые мне открыли другие (только чтение) */
  topics: Topic[];
  ideas: Idea[];
  /** Связи записей (мои и тех, с кем у меня общие группы); видна, если видны оба конца (lib/linked.ts) */
  links: Link[];
  /**
   * Удаляют запись, с которой что-то связано: окно «что сделать со связанным» (LinkDeleteHost).
   * refs — что удаляют, linked — что с ними связано, run — само удаление
   */
  linkAsk: { refs: LinkRef[]; linked: LinkRef[]; run: () => void } | null;
  /** Какие ревизии идей людей уже скачаны (строки сервера) */
  ideaRevs: Record<ID, string>;
  /** Открытая на экране тема: голос кладёт идеи в неё */
  voiceTopicId: ID | null;
  /** Открытый план большого дела: голос добавляет подзадачи в него */
  voiceParentId: ID | null;
  overrides: Record<ID, TaskReminderOverride>;
  reminders: ReminderSettings;
  watchFilters: WatchFilters;
  wishPersonId: ID | null;
  undo: Undo | null;
  card: Card | null;
  groupSheet: boolean;
  voice: VoicePhase;
  tasksView: TasksView;
  /** Последний вид календаря: в него ведёт переключатель из списка */
  calendarView: Exclude<TasksView, 'list'>;
  /** Вкладки людей в календаре: чьи дела скрыты (дело скрыто, если скрыты все его люди) */
  calendarHidden: ID[];
  /**
   * Свёрнутые разделы: списка дел («past», «today»…) и экранов «wishes.list», «wishes.gifted», «watch.queue»,
   * «watch.watched», «ideas.topics», «ideas.archive». Нет ключа — раздел открыт
   */
  collapsedSections: string[];
  /** Вид папок: список или значки */
  folderView: 'list' | 'icons';
  /** Планы в списке дел, раскрытые до подзадач (остальные свёрнуты); помнится между запусками */
  expandedPlans: string[];
  /** Кнопка-жучок поверх приложения и её место (доли ширины и высоты экрана); null — у правого края по центру */
  bugButton: boolean;
  compactLists: boolean;
  bugPos: { x: number; y: number } | null;
  /** Календарь телефона: слой в календаре и настройки календарей */
  phoneCal: PhoneCalSettings;
  /** Открытое событие телефона (шторка) */
  phoneSheet: { ev: PhoneEvent; cal: PhoneCal } | null;
  /** Пришло через «Поделиться» (одна заметка — шторка, несколько — экран переноса); from — «GOOGLE KEEP» */
  noteInbox: { notes: IncomingNote[]; from: string | null; skipped: number } | null;
  /** Тема, куда переносили заметку в прошлый раз (null — «Без темы») */
  noteTopicLast: ID | null;
  /** Недавно удалённые (lib/trash.ts), 30 дней */
  trash: TrashEntry[];
  menu: Menu | null;
  /** Выбранный день календаря — общий для экрана «Дела» и ответа ассистента */
  calendarDate: string;
  /** Повторный вход в ту же неделю тоже возвращает к текущему часу. */
  calendarEntry: number;
  /** Число, запомненное при листании месяцев и лет (31 → 28 февраля → 31 марта); null — нет. Не сохраняется */
  preferredCalendarDay: number | null;
  theme: ThemePref;
  uiScale: UiScale;
  micMode: MicMode;
  /** Лента активности: что сделали другие и свои события (свежие первыми) */
  activity: Activity[];
  /** id последней чужой записи ленты, которую человек уже видел (для точки на колокольчике); свои не в счёт */
  activitySeen: string;
  /** Первичная загрузка ленты уже была (в том числе только со своими событиями) */
  activitySynced: boolean;
  /** Аккаунт, из которого вышли: при входе снова данные остаются на месте */
  lastMe: User | null;
  /** Язык распознавания голоса */
  voiceLang: VoiceLang;
  /** Уже сказали, что на телефоне нет встроенного распознавания речи */
  speechNotice: boolean;
  /** Голосовые команды за сегодня; null — ещё не знаем */
  voiceQuota: VoiceQuota | null;
  /** День (YYYY-MM-DD), за который известен voiceQuota: лимит действует только в этот день */
  voiceQuotaDay: string;
  /**
   * Операции, которые сервер окончательно отверг — убраны из очереди, хранятся для разбора (последние 50).
   * Отказ с временным кодом повторяется один раз после удачной синхронизации (quarantine.ts)
   */
  quarantine: readonly Quarantined[];
  /** Черновик для окна дела (голос → «Изменить»); окно забирает его при открытии */
  editorSeed: EditorSeed | null;
  /** Черновик распознанной заметки до открытия редактора. Не пишем на диск и в URL. */
  voiceNoteSeed: { id: ID; ownerId: ID; text: string; newTopic: string | null } | null;
};

export type Profile = { name: string; nick: string; gender: Gender | null };

type Actions = {
  /** Связать две записи разных типов; уже связаны или одного типа — null */
  linkItems: (a: LinkRef, b: LinkRef) => ID | null;
  unlink: (id: ID) => void;
  /** Ответ на окно удаления со связанным: что из связанного удалить вместе ([] — ничего); null — не удалять вовсе */
  resolveLinkAsk: (alsoDelete: LinkRef[] | null) => void;
  /** Связать записи, сохранённые одной голосовой командой */
  linkSaved: (refs: LinkRef[]) => void;
  /** Демо-режим без сервера */
  demoLogin: () => void;
  demoRegister: (name: string) => void;
  /** Вход на сервер прошёл: сохраняем токен, данные придут синхронизацией */
  signIn: (token: string, me: Me) => void;
  logout: () => void;
  /** Сервер отверг токен (401): выход с флагом authLost — экраны переводят на вход */
  authExpired: () => void;
  /** null — удалено, иначе текст ошибки */
  deleteAccount: () => Promise<string | null>;
  /** В очередь на сервер (сразу на диск) */
  queue: (ops: Op[]) => void;
  /** Синхронизация: сервер ответил на эти операции — убрать из очереди */
  outboxSent: (done: readonly Op[]) => void;
  /** Синхронизация: сервер окончательно отверг операцию (code — код его ошибки) */
  quarantineOp: (op: Op, code: string) => void;
  /** Синхронизация, после удачного pull: один раз повторить отвергнутое с временным кодом */
  retryQuarantined: () => void;
  setNet: (n: 'ok' | 'offline') => void;
  setName: (name: string) => void;
  /** null — сохранено, иначе текст ошибки */
  setNick: (nick: string) => string | null;
  /** Имя, ник и пол разом. null — сохранено, иначе текст ошибки */
  saveProfile: (p: Profile) => Promise<string | null>;
  /** Иконка: свой цвет (null — подбирать самому) и символ (null — первая буква имени). Сразу на экране, на сервер — следом */
  setLook: (patch: { color?: PersonColor | null; avatar?: string | null }) => Promise<string | null>;
  setTheme: (t: ThemePref) => void;
  setUiScale: (scale: UiScale) => void;
  setMicMode: (m: MicMode) => void;
  /** Добавить свежие записи ленты (с сервера) */
  mergeActivity: (list: Activity[], fetched?: boolean) => void;
  markActivitySeen: (ids: readonly ID[]) => number;
  undoActivityRead: (ids: readonly ID[], stamp: number) => void;

  selectGroup: (id: ID) => void;
  createGroup: (name: string, category?: GroupCategory, access?: GroupAccessChoice) => void;
  previewGroup: (code: string) => Promise<GroupPreview | string>;
  setGroupCategory: (id: ID, category: GroupCategory) => void;
  /** null — вступили, иначе текст ошибки */
  joinGroup: (code: string, id: ID, access: GroupAccessChoice) => Promise<string | null>;
  saveGroupAccess: (id: ID, previous: GroupAccessChoice, access: GroupAccessChoice) => Promise<string | null>;
  renameGroup: (id: ID, name: string) => void;
  leaveGroup: (id: ID) => void;
  /** Мой режим в группе: true — «Только выбранные», false — «Все, кроме скрытых» (lib/visibility.ts) */
  setShareMode: (groupId: ID, selectOnly: boolean) => void;
  /** Видимость моих дел: показать или скрыть группе (null — по режиму группы) */
  setTaskShare: (ids: readonly ID[], groupId: ID, visible: boolean | null) => void;

  /**
   * Сохранить карточку. Возвращает id сохранённых записей (новых — новые id, изменённых — прежние) по порядку;
   * [] — ничего не сохранено (например, новое дело без текущей группы и без плана).
   * ideaTopicId — тема первой идеи (куда перейти после сохранения)
   */
  saveItems: (items: DraftItem[], voiceTasks?: { groupId: ID; label: string }) => SavedIds;
  applyChanges: (changes: ChangeDraft[]) => void;
  /** occ — дата повтора: у серии отмечается только этот раз */
  toggleTask: (id: ID, occ?: string) => void;
  /** occ — удалить только этот повтор серии */
  deleteTask: (id: ID, occ?: string) => void;
  /** Завершить серию: больше не повторять после этой даты (включительно) */
  endSeries: (id: ID, lastDate: string) => void;
  /** Правка раза серии из окна: только этот раз или этот и все следующие (item — в датах этого раза). id нового дела */
  saveTaskCompletion: (item: Extract<DraftItem, { type: 'task' }>, done: boolean, occ?: string, scope?: SeriesScope) => boolean;
  saveSeriesEdit: (id: ID, occ: string, scope: SeriesScope, item: Extract<DraftItem, { type: 'task' }>) => ID | null;
  deleteWish: (id: ID) => void;
  /** Своя хотелка: получил / не получил */
  setReceived: (id: ID, received: boolean) => void;
  /**
   * Подарок чужой хотелки — сразу на сервер (отказ надо показать). null — сохранено или ждёт связи в очереди,
   * иначе текст ошибки; при отказе отметка откатывается
   */
  giftWish: (ownerId: ID, id: ID, gifted: boolean) => Promise<string | null>;
  toggleWatched: (id: ID) => void;
  deleteWatch: (id: ID) => void;
  /** Несколько разом — одна «ВЕРНУТЬ» на всё. Дела — по ключам «id@раз»: у серии удаляется только этот раз */
  deleteTasksMany: (keys: readonly string[]) => void;
  deleteWishesMany: (ids: readonly ID[]) => void;
  deleteWatchMany: (ids: readonly ID[]) => void;
  /** Идеи: удалить идею, тему (вместе с её идеями), переименовать / открыть группам */
  deleteIdea: (id: ID) => void;
  /** Несколько заметок разом — одна отмена на всё */
  deleteIdeas: (ids: readonly ID[]) => void;
  /** Создать личную тему и оставить запись в ней основной. */
  promoteNote: (id: ID) => ID | null;
  /** Заметка из окна C-Note: новая (своя, в теме topicId) или новый текст своей */
  putNote: (id: ID, topicId: ID | null, text: string, photos?: string[]) => void;
  /** Удалить без «ВЕРНУТЬ» (заметку очистили и вышли) */
  dropIdea: (id: ID) => void;
  deleteTopic: (id: ID) => void;
  /** Несколько тем разом вместе с заметками внутри — одна отмена на всё */
  deleteTopics: (ids: readonly ID[]) => void;
  /** Любая операция с папками и заметками в них — одна отмена */
  folderChange: (change: FolderChange) => { error?: string; id?: ID };
  setFolderView: (view: 'list' | 'icons') => void;
  updateTopic: (id: ID, patch: Partial<Pick<Topic, 'title' | 'groupIds'>>) => void;
  /** Своя тема: в архив / из архива */
  archiveTopic: (id: ID, archived: boolean) => void;
  /** Новая тема; если такая уже есть — её id */
  createTopic: (title: string) => ID | null;
  /** Своя тема из экрана темы: новая с этим id или новые название и текст */
  putTopic: (id: ID, title: string, body: string) => void;
  setVoiceTopic: (id: ID | null) => void;
  setVoiceParent: (id: ID | null) => void;

  setReminders: (p: Partial<ReminderSettings>) => void;
  setOverride: (taskId: ID, o: TaskReminderOverride | undefined) => void;

  setWatchFilters: (f: WatchFilters) => void;
  setWishPerson: (id: ID | null) => void;

  setCard: (c: Card | null) => void;
  setGroupSheet: (v: boolean) => void;
  setVoice: (v: VoicePhase) => void;
  setTasksView: (v: TasksView) => void;
  /** Вкладка человека в календаре: скрыть / показать его дела */
  toggleCalendarPerson: (id: ID) => void;
  setVoiceLang: (lang: VoiceLang) => void;
  setSpeechNotice: (v: boolean) => void;
  /** Счётчик команд за сегодня; день запоминается сам (voiceQuotaDay) */
  setVoiceQuota: (q: VoiceQuota | null) => void;
  setEditorSeed: (seed: EditorSeed | null) => void;
  toggleSection: (key: string) => void;
  togglePlanOpen: (id: string) => void;
  setBugButton: (on: boolean) => void;
  setCompactLists: (on: boolean) => void;
  setBugPos: (pos: { x: number; y: number }) => void;
  setPhoneShow: (on: boolean) => void;
  setPhoneCal: (id: string, patch: { on?: boolean; dest?: string }) => void;
  setPhoneSheet: (v: { ev: PhoneEvent; cal: PhoneCal } | null) => void;
  /** Перенести события телефона в дела (dest: 'me' — только мне, иначе id группы); «ВЕРНУТЬ» снимает все разом */
  importPhone: (items: readonly { draft: PhoneDraft; ext: PhoneExt; dest: string }[]) => ID[];
  /** Убрать дела по id (отмена переноса), с «ВЕРНУТЬ» */
  dropTasks: (ids: readonly ID[], label: string) => void;
  /** Вернуть из «Недавно удалённых» (с тем, что удалено вместе) */
  restoreTrash: (keys: readonly string[]) => number;
  /** Удалить навсегда */
  purgeTrash: (keys: readonly string[]) => void;
  setNoteInbox: (v: { notes: IncomingNote[]; from: string | null; skipped: number } | null) => void;
  /**
   * Перенести заметки: тема — своя по id, новая/своя по названию или null («Без темы»). Одна «ВЕРНУТЬ» на всё.
   * Возвращает, сколько перенесено
   */
  importNotes: (items: readonly { text: string; topic: { id: ID } | { title: string } | null; asTopic?: { title: string; body: string } }[]) => number;
  /** Перенесённое дело — заново из изменённого в телефоне события (видимость и отметки остаются) */
  refreshPhoneTask: (id: ID, draft: PhoneDraft, ext: PhoneExt) => void;
  /** Удалить все перенесённые из телефона дела (с «ВЕРНУТЬ») */
  dropImported: () => number;
  /** Короткое сообщение внизу экрана без кнопки */
  notice: (label: string) => void;
  notifyGroup: (groupNotice: ID, label: string) => void;
  clearUndo: () => void;
  setMenu: (m: Menu | null) => void;
  openToday: (view: 'week' | 'day') => void;
  /** preferredDay — запомненное число при листании; без него запомненное сбрасывается */
  setCalendarDate: (iso: string, preferredDay?: number) => void;
  /** Назначить / снять админа — только создатель группы */
  setAdmin: (groupId: ID, userId: ID, admin: boolean) => void;
  /** Исключить участника — создатель и админы (см. canRemoveMember) */
  removeMember: (groupId: ID, userId: ID) => void;
  /** Проверка ника: на сервере — GET /nick/check; в демо — среди известных людей */
  checkNick: (nick: string) => Promise<NickStatus>;
};

/** Данные аккаунта — стираются при выходе */
const emptyData = () => ({
  me: null as Me | null,
  session: null as State['session'],
  outbox: [] as Op[],
  pendingCount: 0,
  revs: emptyRevs(),
  users: [] as User[],
  groups: [] as Group[],
  currentGroupId: null as ID | null,
  tasks: [] as Task[],
  wishes: [] as Wish[],
  watch: [] as WatchItem[],
  topics: [] as Topic[],
  ideas: [] as Idea[],
  links: [] as Link[],
  linkAsk: null as State['linkAsk'],
  trash: [] as TrashEntry[],
  ideaRevs: {} as Record<ID, string>,
  overrides: {} as Record<ID, TaskReminderOverride>,
  wishPersonId: null as ID | null,
  lastMe: null as User | null,
  activity: [] as Activity[],
  activitySeen: '',
  activitySynced: false,
  calendarHidden: [] as ID[],
  voiceQuota: null as VoiceQuota | null,
  voiceQuotaDay: '',
  editorSeed: null as EditorSeed | null,
  voiceNoteSeed: null,
  quarantine: [] as readonly Quarantined[],
});

const initial: State = {
  ...emptyData(),
  authLost: false,
  net: 'ok',
  parked: {},
  reminders: DEFAULT_REMINDERS,
  watchFilters: emptyFilters,
  undo: null,
  card: null,
  groupSheet: false,
  voice: 'idle',
  // При запуске — общая неделя, раскрыт сегодняшний день
  tasksView: 'week',
  calendarView: 'week' as Exclude<TasksView, 'list'>,
  collapsedSections: ['past', 'done', 'ideas.archive'],
  folderView: 'icons' as 'list' | 'icons',
  expandedPlans: [],
  bugButton: true,
  compactLists: true,
  bugPos: null,
  phoneCal: NO_PHONE_SETTINGS,
  phoneSheet: null,
  noteInbox: null,
  noteTopicLast: null,
  menu: null,
  calendarDate: toISODate(new Date()),
  calendarEntry: 0,
  preferredCalendarDay: null,
  voiceTopicId: null,
  voiceParentId: null,
  theme: 'system',
  uiScale: 100,
  micMode: 'tap',
  voiceLang: 'ru-RU',
  speechNotice: false,
};

export const useStore = create<State & Actions>()(
  persist((set, get) => {
  type UndoLists = Omit<Lists, 'overrides'>;
  /**
   * «ОТМЕНИТЬ» после действия: before — списки до него. Запоминаются только затронутые записи,
   * отмена сливает их с текущими списками по id (чужие правки, пришедшие за это время, остаются)
   */
  // Удаление вместе со связанным — одна отмена на всё: внутренние удаления отмену не ставят
  let muteUndo = false;
  const withUndo = (label: string, before: Partial<UndoLists>, filmEdit = false,
    completion?: Undo['completion'], edit?: { id: ID; reminder?: TaskReminderOverride }) => {
    if (muteUndo) return;
    const after = get();
    const plan: { [K in keyof UndoLists]?: ListUndo<UndoLists[K][number]> } = {};
    if (before.tasks) plan.tasks = captureList(before.tasks, after.tasks);
    if (before.wishes) plan.wishes = captureList(before.wishes, after.wishes);
    if (before.watch) plan.watch = captureList(before.watch, after.watch);
    if (before.topics) plan.topics = captureList(before.topics, after.topics);
    if (before.ideas) plan.ideas = captureList(before.ideas, after.ideas);
    const created = new Map<ID, TaskReminderOverride>();
    for (const id of plan.tasks?.added ?? []) {
      const ov = after.overrides[id];
      if (ov) created.set(id, ov);
    }
    const restore = () => {
      const cur = get();
      const patch: Partial<UndoLists> = {};
      if (plan.tasks && !isEmptyUndo(plan.tasks)) patch.tasks = revertList(cur.tasks, plan.tasks);
      if (plan.wishes && !isEmptyUndo(plan.wishes)) patch.wishes = revertList(cur.wishes, plan.wishes);
      if (plan.watch && !isEmptyUndo(plan.watch)) patch.watch = revertList(cur.watch, plan.watch);
      if (plan.topics && !isEmptyUndo(plan.topics)) patch.topics = revertList(cur.topics, plan.topics);
      if (plan.ideas && !isEmptyUndo(plan.ideas)) patch.ideas = revertList(cur.ideas, plan.ideas);
      // Личные напоминания убираем вместе с отменёнными новыми делами.
      let overrides: Record<ID, TaskReminderOverride> | undefined;
      if (created.size && patch.tasks) {
        for (const [id, ov] of created) {
          if (!patch.tasks.some((t) => t.id === id) && cur.overrides[id] === ov) {
            overrides ??= { ...cur.overrides };
            delete overrides[id];
          }
        }
      }
      // Отмена общей правки возвращает и личное напоминание, если с тех пор его не меняли.
      if (edit && cur.overrides[edit.id] === after.overrides[edit.id] && patch.tasks?.some(t => t.id === edit.id)) {
        overrides ??= { ...cur.overrides };
        if (edit.reminder) overrides[edit.id] = edit.reminder;
        else delete overrides[edit.id];
      }
      // Вернули — из «Недавно удалённых» тоже
      const back = new Set(removed.map(trashKey));
      set({ ...patch, ...(overrides && { overrides }), undo: null, ...(back.size && { trash: get().trash.filter((e) => !back.has(trashKey(e))) }) });
    };
    // Что исчезло из списков — в «Недавно удалённые»
    const now = new Date().toISOString();
    // При возврате исключения в серию отдельная запись исчезает без удаления в корзину.
    const removed = edit ? [] : removedEntries(before, after, now, newUid());
    set({ undo: { label, at: Date.now(), restore, filmEdit, completion, taskEdit: edit?.id }, ...(removed.length && { trash: addToTrash(get().trash, removed) }) });
  };

  /** Профиль на экране: и me, и запись в users */
  const patchMe = (patch: Partial<User>) => {
    const cur = get().me;
    if (!cur) return;
    set({ me: { ...cur, ...patch }, users: get().users.map((u) => (u.id === cur.id ? { ...u, ...patch } : u)) });
  };

  /** Одна операция сразу на сервер (POST /ops); ответ не того вида — NetError, как нет связи */
  const sendOp = async <R extends OpResult = OpResult>(op: Op): Promise<R> => {
    const [r] = opsResults(await request<unknown>('/ops', { token: get().session?.token, body: { ops: [op] } }), 1);
    return (r ?? { ok: false }) as R;
  };

  /** Текст отказа сервера для человека */
  const refusal = (r: OpResult | null, e: unknown) => (r ? (r.message ?? 'Не удалось сохранить') : errorText(e));

  /** В очередь: supersede — новая правка делает неактуальными ожидающие повтора отказы тех же записей */
  const pushOps = (ops: Op[], supersede: boolean) => {
    if (DEMO || !get().session || !ops.length) return;
    if (supersede) {
      const q = quarantineSupersede(get().quarantine, ops);
      if (q !== get().quarantine) set({ quarantine: q });
    }
    enqueue(ops, {
      read: () => get().outbox,
      write: (outbox) => set({ outbox, pendingCount: outbox.length }),
      // Отложенная запись (0,4 с) не успела бы, если приложение закроют сразу после правки
      persistNow: flushStorage,
      kick: () => syncHooks.kick(),
      keyOf: opKey,
    });
  };

  /** Сервер ответил на операцию прямой отправки: убрать из очереди именно её (по ссылке) и только в той же сессии */
  const settle = (session: State['session'], op: Op) => {
    if (get().session !== session || !get().outbox.includes(op)) return;
    const outbox = get().outbox.filter((o) => o !== op);
    set({ outbox, pendingCount: outbox.length });
    flushStorage();
  };

  /**
   * Правка уже на экране; ответ нужен сразу (показать отказ), но терять её нельзя. Операция сначала ложится в постоянную
   * очередь (сразу на диск): убьют приложение во время запроса — уйдёт при следующем запуске. Есть неотправленные —
   * только обычной очередью (порядок правок). Иначе шлём сами; пока запрос в полёте, flush и pull этой сессии ждут (busy),
   * поэтому операция не уйдёт второй раз, даже если её в очереди вытеснила более свежая. Ответ сервера — убираем её
   * из очереди; нет связи или токен истёк — остаётся в очереди и заново не добавляется (устаревшая правка не вернётся)
   */
  const sendDirect = async <R extends OpResult = OpResult>(op: Op): Promise<DirectOutcome<R>> => {
    const session = get().session;
    if (!session || get().outbox.length) {
      pushOps([op], true);
      return { kind: 'queued' };
    }
    // Занята — до постановки в очередь: kick из pushOps не успеет отправить её обычным путём
    directCount.set(session, (directCount.get(session) ?? 0) + 1);
    try {
      pushOps([op], true);
      let result: R;
      try {
        result = await sendOp<R>(op);
      } catch (e) {
        if (failKind(e) !== 'reject') return { kind: 'queued' };
        settle(session, op);
        return { kind: 'rejected', result: null, error: e };
      }
      settle(session, op);
      return result.ok ? { kind: 'sent', result } : { kind: 'rejected', result, error: null };
    } finally {
      const n = (directCount.get(session) ?? 1) - 1;
      if (n > 0) directCount.set(session, n);
      else directCount.delete(session);
      // Отправка и pull этой сессии ждали ответа — запускаем
      syncHooks.kick();
    }
  };

  /** Данные текущего аккаунта, которые должны пережить выход, — в parked (вернутся при входе в тот же аккаунт) */
  const parkCurrent = (): Record<ID, Parked> => {
    const { me, session, outbox, quarantine, trash, reminders, parked } = get();
    if (!me || !session) return parked;
    const was = unpark(parked[me.id]);
    return {
      ...parked,
      [me.id]: {
        outbox: [...(was?.outbox ?? []), ...outbox],
        quarantine: [...(was?.quarantine ?? []), ...quarantine].slice(-QUARANTINE_MAX),
        trash: [...(was?.trash ?? []), ...trash],
        reminders,
      },
    };
  };

  /** Выход: данные аккаунта стираются, его настройки — исходные; сразу на диск */
  const signOut = (authLost: boolean, parked: Record<ID, Parked>) => {
    set({ ...emptyData(), parked, authLost, reminders: DEFAULT_REMINDERS, card: null, undo: null, groupSheet: false, menu: null });
    flushStorage();
  };

  /** Ответ (и ошибку) запроса, начатого в сессии session, применяем и показываем, только если она всё ещё открыта: новый вход — другой сеанс */
  const sameSession = (session: State['session']) => !!session && get().session === session;

  /** Номера правок полей: запоздалый ответ или откат не перетирает более свежую правку того же поля */
  const fieldSeq = new Map<string, number>();
  const touch = (keys: readonly string[]) => {
    for (const k of keys) fieldSeq.set(k, (fieldSeq.get(k) ?? 0) + 1);
    const mark = new Map(fieldSeq);
    return (k: string) => fieldSeq.get(k) === mark.get(k);
  };
  /** Поля профиля, которые с начала запроса больше никто не правил */
  const freshPatch = <T extends object>(p: T, fresh: (k: string) => boolean): Partial<T> =>
    Object.fromEntries(Object.entries(p).filter(([k]) => fresh(`me.${k}`))) as Partial<T>;

  /** Что видит человек сейчас — для решения, показывать ли связь */
  const world = () => {
    const s = get();
    return { tasks: s.tasks, watch: s.watch, wishes: s.wishes, topics: s.topics, ideas: s.ideas };
  };
  /** Удаление записей, с которыми что-то связано, — сначала окно со связанным; иначе сразу */
  const guard = (refs: LinkRef[], run: () => void) => {
    // Показываем всё видимое связанное (и только для чтения); удалить UI даёт по canDeleteLinked
    const linked = refs.length ? linkedToDeleted(refs, get().links, world()) : [];
    if (!linked.length) return run();
    set({ linkAsk: { refs, linked, run } });
  };
  /** Удалить связанную запись без своей отмены (её ставит resolveLinkAsk) */
  const dropRef = (r: LinkRef) => {
    const s = get();
    // Ещё раз права и точное совпадение (id и владелец): запись чужой группы с тем же id не трогаем
    if (!canDeleteLinked(r, s.me?.id, s.groups)) return;
    if (r.type === 'task') {
      const t = s.tasks.find((x) => sameRef(taskRef(x), r));
      if (t) set({ tasks: syncParent(s.tasks.filter((x) => x !== t && x.parentId !== t.id), t.parentId) });
    } else if (r.type === 'watch') set({ watch: s.watch.filter((w) => !sameRef(watchRef(w), r)) });
    else if (r.type === 'wish') set({ wishes: s.wishes.filter((w) => !sameRef(wishRef(w), r)) });
    else if (r.type === 'note') {
      // Папка уходит со всем вложенным, но только своим: id чужих записей могут совпасть
      const owner = get().me?.id;
      const topic = s.topics.find((t) => t.ownerId === owner && sameRef(noteRef(t), r));
      const gone = topic ? folderTree(s.topics, [topic.id], topic.ownerId) : new Set<ID>();
      set({
        topics: s.topics.filter((t) => t.ownerId !== owner || !gone.has(t.id)),
        ideas: s.ideas.filter((i) => i.ownerId !== owner || !(sameRef(noteRef(i), r) || (!!i.topicId && gone.has(i.topicId)))),
      });
    }
  };
  const taskRefOf = (id: ID) => {
    const t = get().tasks.find((x) => x.id === id);
    return t ? [taskRef(t)] : [];
  };
  const watchRefOf = (id: ID) => {
    const w = get().watch.find((x) => x.id === id);
    return w ? [watchRef(w)] : [];
  };
  const wishRefOf = (id: ID) => {
    const meId = get().me?.id;
    const w = get().wishes.find((x) => x.id === id && x.ownerId === meId);
    return w ? [wishRef(w)] : [];
  };
  const noteRefOf = (id: ID) => {
    const n = get().topics.find((x) => x.id === id) ?? get().ideas.find((x) => x.id === id);
    return n ? [noteRef(n)] : [];
  };

  /** Из ids — только свои папки */
  const ownFolderIds = (ids: readonly ID[]): ID[] => {
    const { me, topics } = get();
    return topics.filter((t) => t.ownerId === me?.id && ids.includes(t.id)).map((t) => t.id);
  };
  /** Свои папки и заметки из ids вместе со всем вложенным — их связи проверяем перед удалением */
  const folderRefs = (ids: ID[]): LinkRef[] => {
    const { me, topics, ideas } = get();
    if (!me) return [];
    const gone = folderTree(topics, ids, me.id);
    return [
      ...topics.filter((t) => t.ownerId === me.id && gone.has(t.id)).map((t) => noteRef(t)),
      ...ideas
        .filter((i) => i.ownerId === me.id && (ids.includes(i.id) || (!!i.topicId && gone.has(i.topicId))))
        .map((i) => noteRef(i)),
    ];
  };
  /** Удаление папок и заметок; пока открыто окно со связанным, возвращает {} */
  const deleteFolders = (ids: ID[]): { id?: ID; error?: string } => {
    const owner = get().me?.id;
    let result: { id?: ID; error?: string } = {};
    guard(folderRefs(ids), () => {
      // Пока окно было открыто, мог войти другой пользователь
      if (get().me?.id === owner) result = base.folderChange({ kind: 'delete', ids });
    });
    return result;
  };

  const base: State & Actions = {
    ...initial,

    linkItems: (a, b) => {
      const me = get().me;
      if (!me || !canLink(a, b, get().links)) return null;
      const l: Link = { id: uid(), ownerId: me.id, a, b, createdAt: new Date().toISOString() };
      set({ links: [...get().links, l] });
      return l.id;
    },
    unlink: (id) => set({ links: get().links.filter((l) => l.id !== id) }),
    resolveLinkAsk: (alsoDelete) => {
      const ask = get().linkAsk;
      set({ linkAsk: null });
      if (!ask || alsoDelete === null) return;
      const s0 = get();
      const before = { tasks: s0.tasks, wishes: s0.wishes, watch: s0.watch, topics: s0.topics, ideas: s0.ideas };
      // Только выбранное из окна, всё ещё связанное с существующей исходной записью и доступное к удалению; без повторов.
      // Исходной записи уже нет — постороннее не трогаем
      const w0 = world();
      const live = ask.refs.filter((r) => refExists(r, w0));
      const offered = new Map(ask.linked.map((r) => [refKey(r), r] as const));
      const still = new Set(linkedToDeleted(live, s0.links, w0).map(refKey));
      const pick = new Map<string, LinkRef>();
      for (const r of alsoDelete) {
        const k = refKey(r);
        const o = offered.get(k);
        if (o && still.has(k) && canDeleteLinked(o, s0.me?.id, s0.groups)) pick.set(k, o);
      }
      muteUndo = true;
      try {
        ask.run();
        for (const r of pick.values()) dropRef(r);
      } finally {
        muteUndo = false;
      }
      withUndo(pick.size ? `Удалено вместе со связанными: ${pick.size}` : 'Удалено', before);
    },
    linkSaved: (refs) => {
      for (const [a, b] of pairsToLink(refs)) get().linkItems(a, b);
    },

    demoLogin: () => set({ ...emptyData(), authLost: false, me: M.ME, users: M.USERS, groups: M.GROUPS, currentGroupId: 'g1', tasks: M.TASKS, wishes: M.WISHES, watch: M.WATCH }),
    demoRegister: (name) => set({ ...emptyData(), authLost: false, me: { id: M.ME.id, name: name.trim() || M.ME.name }, users: [] }),
    signIn: (token, me) => {
      // Прямая смена аккаунта — сначала откладываем текущий. Отложенное этого же аккаунта забираем (один раз)
      const { [me.id]: mine, ...parked } = parkCurrent();
      const p = unpark(mine);
      const outbox = p?.outbox ?? [];
      set({
        ...emptyData(),
        authLost: false,
        session: { token },
        me,
        users: [me],
        card: null,
        undo: null,
        groupSheet: false,
        menu: null,
        outbox,
        pendingCount: outbox.length,
        quarantine: p?.quarantine ?? [],
        trash: p?.trash ?? [],
        reminders: p?.reminders ?? DEFAULT_REMINDERS,
        parked,
      });
      flushStorage();
      syncHooks.kick();
    },
    // Выход стирает данные с телефона: они хранятся на сервере и вернутся при входе.
    // Неотправленное, карантин, корзина и напоминания — в parked
    logout: () => signOut(false, parkCurrent()),
    authExpired: () => signOut(true, parkCurrent()),
    deleteAccount: async () => {
      const id = get().me?.id;
      const token = get().session?.token;
      if (!DEMO) {
        try {
          await request('/me', { method: 'DELETE', token });
        } catch (e) {
          return errorText(e);
        }
      }
      // Аккаунта больше нет — его отложенное некуда возвращать. Пока шёл запрос, могли войти в другой аккаунт — его не трогаем
      const { [id ?? '']: _gone, ...parked } = get().parked;
      if (get().me?.id === id) signOut(false, parked);
      else {
        set({ parked });
        flushStorage();
      }
      return null;
    },
    queue: (ops) => pushOps(ops, true),
    outboxSent: (done) => {
      const outbox = get().outbox.filter((o) => !done.includes(o));
      set({ outbox, pendingCount: outbox.length, quarantine: quarantineAccept(get().quarantine, done) });
    },
    quarantineOp: (op, code) => set({ quarantine: quarantineReject(get().quarantine, op, code, new Date().toISOString()) }),
    retryQuarantined: () => {
      const { list, ops } = quarantineTake(get().quarantine, get().outbox);
      if (list !== get().quarantine) set({ quarantine: list });
      pushOps(ops, false);
    },
    setNet: (net) => get().net !== net && set({ net }),
    setName: (name) => {
      const me = get().me;
      if (!me) return;
      touch(['me.name']);
      const next = { ...me, name };
      set({ me: next, users: get().users.map((u) => (u.id === me.id ? next : u)) });
    },

    setNick: (raw) => {
      const me = get().me;
      if (!me) return 'Нет аккаунта';
      const nick = raw.trim().replace(/^@/, '');
      if (!NICK_RULE.test(nick)) return 'От 3 до 20 символов: буквы, цифры, «_» и «.»';
      // Заглушка проверки уникальности: среди известных пользователей. На сервере — уникальный индекс по lower(nick).
      const taken = get().users.some((u) => u.id !== me.id && u.nick?.toLowerCase() === nick.toLowerCase());
      if (taken) return 'Этот никнейм занят';
      touch(['me.nick']);
      const next = { ...me, nick };
      set({ me: next, users: get().users.map((u) => (u.id === me.id ? next : u)) });
      return null;
    },

    saveProfile: async ({ name, nick: rawNick, gender }) => {
      const me = get().me;
      if (!me) return 'Нет аккаунта';
      const nick = rawNick.trim().replace(/^@/, '');
      const nickChanged = nick.toLowerCase() !== (me.nick ?? '').toLowerCase();
      if (!DEMO) {
        // Прежняя правка профиля ещё ждёт отправки: она несёт старый ник и, уйдя позже, вернула бы его
        if (nickChanged && get().outbox.some((o) => o.op === 'profile')) return 'Новый ник можно сохранить, когда отправятся прежние изменения профиля';
        const op: Op = { op: 'profile', name: name.trim() || me.name, nick: nick || null, gender };
        type Saved = OpResult & { me?: Me };
        // Ответ и откат — только в этот же сеанс и только в поля, которые с тех пор не правили
        const session = get().session;
        const fresh = touch(['me.name', 'me.nick', 'me.gender']);
        if (nickChanged) {
          // Новый ник сохраняем сразу на сервере: он должен быть уникальным. Нет связи — форма остаётся с введённым
          // и текстом ошибки, «Сохранить» можно нажать ещё раз
          try {
            const r = await sendOp<Saved>(op);
            if (!sameSession(session)) return null;
            if (!r.ok || !r.me) return refusal(r, null);
            patchMe(freshPatch(r.me, fresh));
            return null;
          } catch (e) {
            // Запоздалая ошибка после нового входа в другой сеанс не попадает
            return sameSession(session) ? errorText(e) : null;
          }
        }
        // Ник прежний — проверять нечего: правка сразу на экране, операция сначала в постоянной очереди и не теряется
        const prev: Partial<User> = { name: me.name, nick: me.nick, gender: me.gender };
        patchMe({ name: name.trim() || me.name, nick: nick || undefined, gender: gender ?? undefined });
        const res = await sendDirect<Saved>(op);
        if (!sameSession(session)) return null;
        if (res.kind === 'rejected') {
          patchMe(freshPatch(prev, fresh));
          return refusal(res.result, res.error);
        }
        if (res.kind === 'sent' && res.result.me) patchMe(freshPatch(res.result.me, fresh));
        return null;
      }
      if (nickChanged && nick) {
        if (!NICK_RULE.test(nick)) return 'От 3 до 20 символов: буквы, цифры, «_» и «.»';
        const taken = get().users.some((u) => u.id !== me.id && u.nick?.toLowerCase() === nick.toLowerCase());
        if (taken) return 'Этот никнейм занят';
      }
      const next: Me = { ...me, name: name.trim() || me.name, nick: nick || undefined, gender: gender ?? undefined };
      set({ me: next, users: get().users.map((u) => (u.id === me.id ? next : u)) });
      return null;
    },
    setLook: async (patch) => {
      const me = get().me;
      if (!me) return 'Нет аккаунта';
      type Look = { color?: PersonColor; avatar?: string };
      const apply = (look: Look) => {
        const cur = get().me;
        if (!cur) return;
        set({ me: { ...cur, ...look }, users: get().users.map((u) => (u.id === cur.id ? { ...u, ...look } : u)) });
      };
      const next: Look = {};
      if (patch.color !== undefined) next.color = patch.color ?? undefined;
      if (patch.avatar !== undefined) next.avatar = patch.avatar?.trim() || undefined;
      // Откат — только полей этой правки, которые с тех пор не меняли
      const prev = Object.fromEntries(Object.keys(next).map((k) => [k, me[k as keyof Look]])) as Look;
      const fresh = touch(Object.keys(next).map((k) => `me.${k}`));
      apply(next);
      if (DEMO) return null;
      // Отказ сервера — откат; нет связи — в очередь (раньше откатывалось, и выбранный цвет терялся)
      const op: Op = { op: 'profile', ...patch };
      const session = get().session;
      const res = await sendDirect(op);
      if (res.kind !== 'rejected' || !sameSession(session)) return null;
      apply(freshPatch(prev, fresh));
      return refusal(res.result, res.error);
    },
    setTheme: (theme) => set({ theme }),
    setUiScale: (scale) => set({ uiScale: readUiScale(scale) }),
    setMicMode: (micMode) => set({ micMode }),
    mergeActivity: (list, fetched = false) => {
      const s = get();
      // Только доступное сейчас: события ушедших групп и бывших участников убираем и из имеющегося
      const cur = allowedActivity(s.activity, s.groups, s.me?.id);
      const fresh = allowedActivity(list, s.groups, s.me?.id);
      const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString();
      if (!fresh.length) {
        const recent = cur.filter((a) => a.at >= monthAgo);
        if (cur !== s.activity || recent.length !== cur.length) set({ activity: recent });
        if (fetched && !s.activitySynced) set({ activitySynced: true });
        return;
      }
      const byId = new Map([...cur, ...mergeEventReads(cur, fresh)].map((a) => [a.id, a]));
      const activity = [...byId.values()].filter((a) => a.at >= monthAgo).sort((a, b) => b.id.localeCompare(a.id)).slice(0, 200);
      // Отметка прочитанного — по чужим записям: свои её не двигают
      const meId = s.me?.id;
      const otherTop = activity.find((a) => a.actor !== meId)?.id ?? '';
      // Первая загрузка на этом телефоне: старое не считаем новым. Была загрузка только со своими — чужое дальше новое
      const first = !s.activitySeen && !s.activitySynced;
      set({ activity, activitySynced: true, ...(first && { activitySeen: otherTop }) });
    },
    markActivitySeen: (ids) => {
      const stamp = Date.now();
      const s = get();
      const activity = markEventsRead(s.activity, ids, s.me?.id, s.activitySeen, stamp);
      if (activity !== s.activity) set({ activity });
      return stamp;
    },
    undoActivityRead: (ids, stamp) => {
      set({ activity: undoEventsRead(get().activity, ids, stamp) });
    },

    selectGroup: (id) => set({ currentGroupId: id }),
    createGroup: (name, category = 'other', access = { selectOnly: true, marks: {} }) => {
      const me = get().me;
      if (!me) return;
      const g: Group = { id: uid(), name: name.trim(), category, inviteCode: DEMO ? code() : '', memberIds: [me.id],
        ownerId: me.id, adminIds: [], selectOnly: access.selectOnly ? [me.id] : [] };
      applyRemote(() => set({ groups: [...get().groups, g], currentGroupId: g.id, tasks: applyAccess(get().tasks, me.id, g.id, access) }));
      get().queue([{ op: 'group.create', group: { id: g.id, name: g.name, category }, access }]);
    },
    previewGroup: async (c) => {
      const code = c.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) return 'Код не подошёл';
      if (DEMO) {
        const id = 'demo-' + code;
        return { id, name: 'Группа ' + code, category: 'other', count: 1,
          member: get().groups.some(g => g.id === id), selectOnly: true, marks: {} };
      }
      try {
        const r = await sendOp<OpResult & { preview?: GroupPreview }>({ op: 'group.preview', code });
        if (!r.ok || !r.preview) return r.message ?? 'Код не подошёл. Проверьте его у того, кто вас пригласил.';
        return r.preview;
      } catch (e) {
        return failKind(e) === 'retry' ? 'Нет связи. Код остался в поле, попробуйте ещё раз.' : errorText(e);
      }
    },
    joinGroup: async (c, id, access) => {
      const codeIn = c.trim().toUpperCase();
      const me = get().me;
      if (!me) return 'Нет аккаунта';
      const accept = (g: Group, alreadyMember = false) => applyRemote(() => set({
        groups: [...get().groups.filter(x => x.id !== g.id), g], currentGroupId: g.id,
        ...(!alreadyMember && { tasks: applyAccess(get().tasks, me.id, g.id, access) }),
      }));
      if (DEMO) {
        if (id !== 'demo-' + codeIn) return 'Код не подошёл';
        accept({ id, name: 'Группа ' + codeIn, category: 'other', inviteCode: '', memberIds: ['u2', me.id],
          ownerId: 'u2', adminIds: [], selectOnly: access.selectOnly ? [me.id] : [] });
        return null;
      }
      // Не открываем серверные копии дел до применения локальных правок видимости.
      if (get().outbox.some(o => o.op === 'task.put' || o.op === 'item.delete')) {
        syncHooks.kick();
        return 'Дождитесь синхронизации дел и повторите попытку.';
      }
      const session = get().session;
      try {
        const r = await sendOp<OpResult & { group?: Group; alreadyMember?: boolean }>({ op: 'group.accept', code: codeIn, id, access });
        if (!sameSession(session)) return null;
        if (!r.ok || !r.group || r.group.id !== id || !r.group.memberIds.includes(me.id)) return r.message ?? 'Код не подошёл';
        accept(r.group, r.alreadyMember);
        syncHooks.kick();
        return null;
      } catch (e) {
        return sameSession(session) ? errorText(e) : null;
      }
    },
    saveGroupAccess: async (id, previous, access) => {
      const { session, me, groups, outbox } = get();
      if (!me || !groups.some(g => g.id === id && g.memberIds.includes(me.id))) return 'Группа недоступна';
      if (!DEMO) {
        if (outbox.some(o => o.op === 'task.put' || o.op === 'item.delete'
          || (o.op === 'group.create' && o.group.id === id) || (o.op === 'group.mode' && o.id === id))) {
          syncHooks.kick();
          return 'Дождитесь синхронизации дел и повторите попытку.';
        }
        try {
          const r = await sendOp<OpResult & { group?: Group }>({ op: 'group.access', id, previous, access });
          if (!sameSession(session)) return null;
          if (!r.ok || r.group?.id !== id || !r.group.memberIds.includes(me.id)) {
            syncHooks.kick();
            return r.message ?? 'Не удалось сохранить доступ. Попробуйте ещё раз.';
          }
        } catch (e) {
          return sameSession(session) ? errorText(e) : null;
        }
      }
      // Не заменяем группу целиком — за время запроса могли поменяться название и состав.
      if (!get().groups.some(g => g.id === id && g.memberIds.includes(me.id))) return 'Группа недоступна';
      applyRemote(() => set({
        groups: get().groups.map(g => {
          if (g.id !== id) return g;
          const others = (g.selectOnly ?? []).filter(uid => uid !== me.id);
          return { ...g, selectOnly: access.selectOnly ? [...others, me.id] : others };
        }),
        tasks: applyAccess(get().tasks, me.id, id, access),
      }));
      syncHooks.kick();
      return null;
    },
    setGroupCategory: (id, category) => {
      set({ groups: get().groups.map((g) => (g.id === id ? { ...g, category } : g)) });
      get().queue([{ op: 'group.update', id, category }]);
    },
    renameGroup: (id, name) => {
      set({ groups: get().groups.map((g) => (g.id === id ? { ...g, name } : g)) });
      get().queue([{ op: 'group.update', id, name }]);
    },
    leaveGroup: (id) => {
      // Если уходит создатель, группа переходит первому админу, иначе первому участнику.
      // Пустая группа удаляется вместе с делами и «Смотреть» — это делает сервер.
      const { groups: all, tasks, watch, me } = get();
      const groups = all.filter((g) => g.id !== id);
      // Свои дела остаются в личном календаре; чужие, видные только этой группе, пропадают.
      // Как с сервера: удалять на сервере ничего не нужно
      applyRemote(() =>
        set({
          groups,
          tasks: tasks.filter((t) => t.createdBy === me?.id || (t.in ?? [t.groupId]).some((g) => g !== id)),
          watch: watch.filter((w) => w.groupId !== id),
          // Хотелки личные — при выходе из группы остаются
          currentGroupId: get().currentGroupId === id ? (groups[0]?.id ?? PERSONAL) : get().currentGroupId,
        }),
      );
      get().mergeActivity([]);
      get().queue([{ op: 'group.leave', id }]);
    },
    setShareMode: (groupId, selectOnly) => {
      const me = get().me;
      if (!me) return;
      set({
        groups: get().groups.map((g) => {
          if (g.id !== groupId) return g;
          const rest = (g.selectOnly ?? []).filter((m) => m !== me.id);
          return { ...g, selectOnly: selectOnly ? [...rest, me.id] : rest };
        }),
      });
      get().queue([{ op: 'group.mode', id: groupId, selectOnly }]);
    },
    setTaskShare: (ids, groupId, visible) => {
      const me = get().me;
      const set_ = new Set(ids);
      // Подзадачи — вместе с планом
      for (const t of get().tasks) if (t.parentId && set_.has(t.parentId)) set_.add(t.id);
      set({
        tasks: get().tasks.map((t) => {
          if (!set_.has(t.id) || t.createdBy !== me?.id) return t;
          const { [groupId]: _, ...rest } = t.share ?? {};
          return { ...t, share: visible === null ? rest : { ...rest, [groupId]: visible } };
        }),
      });
    },

    saveItems: (items, voiceTasks) => {
      const { me, currentGroupId } = get();
      if (!me) return [];
      const { tasks, wishes, watch, overrides, topics, ideas } = get();
      const res = saveDraftItems({ tasks, wishes, watch, overrides, topics, ideas }, items, {
        meId: me.id,
        currentGroupId: voiceTasks?.groupId ?? currentGroupId,
        now: new Date().toISOString(),
        linkedTaskIds: taskIdsInLinks(get().links),
      });
      set(res.lists);
      if (voiceTasks && res.ids.length) withUndo(voiceTasks.label, { tasks });
      if (items.length === 1 && items[0]?.type === 'watch' && items[0].id && res.ids.length) {
        withUndo('Изменения сохранены', { watch }, true);
      }
      return res.ids;
    },

    applyChanges: (changes) => {
      const { tasks, wishes, watch, topics, ideas, overrides } = get();
      const res = applyChangeList({ tasks, wishes, watch, topics, ideas, overrides }, changes, {
        meId: get().me?.id,
        now: new Date().toISOString(),
        linkedTaskIds: taskIdsInLinks(get().links),
      });
      const { overrides: nextOverrides, ...lists } = res.lists;
      set({ ...lists, ...(nextOverrides !== overrides && { overrides: nextOverrides }) });
      if (res.deleted) withUndo(res.deleted > 1 ? `Удалено: ${res.deleted}` : 'Удалено', { tasks, wishes, watch, topics, ideas });
    },

    toggleTask: (id, occ) => {
      const t0 = get().tasks.find((t) => t.id === id);
      if (!t0) return;
      if (t0.repeat && occ) {
        const done = !t0.doneDates?.includes(occ);
        const before = { tasks: get().tasks };
        const next = toggleOcc(t0, occ, done);
        set({ tasks: before.tasks.map((t) => (t.id === id ? next : t)) });
        // Подсказываем, когда следующий раз: строка в списке сразу переезжает на новую дату
        if (done) {
          const n = nextOpen(next, toISODate(new Date()));
          withUndo(n ? `Готово · следующий раз ${shortDate(n)}` : 'Готово · повторов больше нет', before, false, { id, occ });
        }
        return;
      }
      const before = { tasks: get().tasks };
      const toggled = before.tasks.map((t) => (t.id === id ? { ...t, doneAt: t.doneAt ? null : new Date().toISOString() } : t));
      set({ tasks: syncParent(toggled, t0.parentId) });
      // Отмечено — «ВЕРНУТЬ» внизу: видно, что именно отметили; дело остаётся на месте зачёркнутым
      if (!t0.doneAt) withUndo(`Готово · ${t0.title}`, before, false, { id });
    },
    deleteTask: (id, occ) => {
      const before = { tasks: get().tasks };
      const t0 = before.tasks.find((t) => t.id === id);
      if (t0?.repeat && occ) {
        set({ tasks: before.tasks.map((t) => (t.id === id ? skipOcc(t, occ) : t)) });
        withUndo('Удалён один раз', before);
        return;
      }
      // План удаляется вместе с подзадачами (отмена вернёт всё); удалили подзадачу — план пересчитываем
      const kids = before.tasks.filter((t) => t.parentId === id).length;
      set({ tasks: syncParent(before.tasks.filter((t) => t.id !== id && t.parentId !== id), t0?.parentId) });
      withUndo(kids ? 'План удалён вместе с подзадачами' : 'Дело удалено', before);
    },
    endSeries: (id, lastDate) => {
      const before = { tasks: get().tasks };
      const t0 = before.tasks.find((t) => t.id === id);
      // Завершить раньше первого раза — значит удалить серию целиком
      if (t0?.date && lastDate < t0.date) {
        set({ tasks: before.tasks.filter((t) => t.id !== id) });
        withUndo('Дело удалено', before);
        return;
      }
      set({
        tasks: before.tasks.map((t) => (t.id === id && t.repeat ? { ...t, repeat: { ...t.repeat, until: lastDate, count: null } } : t)),
      });
      withUndo('Повторы завершены', before);
    },
    saveTaskCompletion: (item, done, occ, scope) => {
      const state = get();
      const { me, tasks, groups, currentGroupId, links, overrides } = state;
      const task = tasks.find(t => t.id === item.id);
      if (!me || !task || !canEditTask(task, groups, me.id)) {
        state.notice('Дело недоступно для изменений');
        return false;
      }
      const result = saveCompletedTask(state, item, {
        meId: me.id, currentGroupId, linkedTaskIds: taskIdsInLinks(links), now: new Date().toISOString(),
      }, done, occ, scope);
      if (!result) {
        state.notice('Проверьте дату повтора. Изменения не сохранены');
        return false;
      }
      set({ tasks: result.lists.tasks, overrides: result.lists.overrides });
      withUndo(done ? 'Дело выполнено' : 'Отметка о выполнении снята', { tasks }, false,
        done ? { id: result.id, occ: result.occ } : undefined, { id: task.id, reminder: overrides[task.id] });
      return true;
    },
    saveSeriesEdit: (id, occ, scope, item) => {
      const { tasks, wishes, watch, overrides, topics, ideas } = get();
      const res = editSeriesOcc({ tasks, wishes, watch, overrides, topics, ideas }, id, occ, scope, item, new Date().toISOString());
      if (!res.id) return null;
      set({ tasks: res.lists.tasks, overrides: res.lists.overrides });
      withUndo(scope === 'one' ? 'Изменён только этот раз' : 'Изменены этот и следующие', { tasks });
      return res.id;
    },
    deleteTasksMany: (keys) => {
      const before = { tasks: get().tasks };
      let tasks = before.tasks;
      const gone = new Set<ID>();
      for (const key of keys) {
        const at = key.lastIndexOf('@');
        const occ = at > 0 && /^\d{4}-\d{2}-\d{2}$/.test(key.slice(at + 1)) ? key.slice(at + 1) : '';
        const id = occ ? key.slice(0, at) : key;
        const t = tasks.find((x) => x.id === id);
        if (!t) continue;
        if (t.repeat && occ) tasks = tasks.map((x) => (x.id === id ? skipOcc(x, occ) : x));
        else gone.add(id);
      }
      // План — вместе с подзадачами
      tasks = tasks.filter((t) => !gone.has(t.id) && !(t.parentId && gone.has(t.parentId)));
      set({ tasks });
      withUndo(`Удалено: ${keys.length}`, before);
    },
    deleteWishesMany: (ids) => {
      const gone = new Set(ids);
      const before = { wishes: get().wishes };
      set({ wishes: before.wishes.filter((w) => !gone.has(w.id)) });
      withUndo(`Удалено: ${ids.length}`, before);
    },
    deleteWatchMany: (ids) => {
      const gone = new Set(ids);
      const before = { watch: get().watch };
      set({ watch: before.watch.filter((w) => !gone.has(w.id)) });
      withUndo(`Удалено: ${ids.length}`, before);
    },
    deleteWish: (id) => {
      const before = { wishes: get().wishes };
      set({ wishes: before.wishes.filter((w) => w.id !== id) });
      withUndo('Удалено', before);
    },
    setReceived: (id, received) => {
      const meId = get().me?.id;
      set({
        wishes: get().wishes.map((w) => {
          if (w.id !== id || w.ownerId !== meId || !!w.receivedAt === received) return w;
          if (received) return { ...w, receivedAt: new Date().toISOString() };
          // Сняли «получил» — сервер снимает подарок у всех; «от кого» тоже уходит
          const { giftedBy: _by, giftedAt: _at, ...rest } = w;
          return { ...rest, receivedAt: null };
        }),
      });
    },
    giftWish: async (ownerId, id, gifted) => {
      const me = get().me;
      if (!me || ownerId === me.id) return 'Нельзя';
      const find = () => get().wishes.find((w) => w.ownerId === ownerId && w.id === id);
      const w0 = find();
      if (!w0) return 'Хотелка не найдена';
      if (gifted && w0.giftedBy && w0.giftedBy !== me.id) return 'Уже подарили';
      if (!gifted && w0.giftedBy !== me.id) return w0.giftedBy ? 'Нельзя' : null;
      const put = (patch: Pick<Wish, 'giftedBy' | 'giftedAt'>) =>
        set({
          wishes: get().wishes.map((w) => {
            if (w.ownerId !== ownerId || w.id !== id) return w;
            const { giftedBy: _by, giftedAt: _at, ...rest } = w;
            return { ...rest, ...(patch.giftedBy && { giftedBy: patch.giftedBy }), ...(patch.giftedAt && { giftedAt: patch.giftedAt }) };
          }),
        });
      const prev = { giftedBy: w0.giftedBy, giftedAt: w0.giftedAt };
      put(gifted ? { giftedBy: me.id, giftedAt: new Date().toISOString() } : {});
      const fresh = touch([`gift:${ownerId}/${id}`]);
      if (DEMO) return null;
      // Сразу на сервер, чтобы показать отказ (уже подарили). Нет связи — отметка остаётся, операция в очереди
      const op: Op = { op: 'wish.gift', ownerId, id, gifted };
      const session = get().session;
      const res = await sendDirect(op);
      if (res.kind !== 'rejected' || !sameSession(session)) return null;
      // Откат — только если отметку с тех пор не меняли
      if (fresh(`gift:${ownerId}/${id}`)) put(prev);
      const r = res.result;
      return r?.error === 'already_gifted' ? 'Уже подарили' : r?.error === 'forbidden' ? 'Нельзя' : refusal(r, res.error);
    },
    toggleWatched: (id) =>
      set({ watch: get().watch.map((w) => (w.id === id ? { ...w, watchedAt: w.watchedAt ? null : new Date().toISOString() } : w)) }),
    deleteWatch: (id) => {
      const before = { watch: get().watch };
      set({ watch: before.watch.filter((w) => w.id !== id) });
      withUndo('Удалено', before);
    },

    promoteNote: (id) => {
      const s = get();
      if (!s.me) return null;
      const result = makeNoteTopic(s, s.me.id, id, newUid(), new Date().toISOString());
      if (!result) return null;
      // Один переход состояния. sync.ts ставит topic.put раньше зависимой idea.put.
      set({ topics: [...s.topics, result.topic], ideas: result.ideas });
      return result.topic.id;
    },
    putNote: (id, topicId, text, photos) => {
      const media = photos !== undefined ? { photos } : {};
      const s = get();
      const me = s.me;
      if (!me) return;
      const now = new Date().toISOString();
      const cur = s.ideas.find((x) => x.id === id);
      if (cur) {
        if (cur.ownerId !== me.id || (cur.text === text && photos === undefined)) return;
        const topic = cur.topicId ? s.topics.find(t => t.id === cur.topicId) : undefined;
        // Если тему уже назвали отдельно, изменение первой строки не перезаписывает это имя.
        const rename = topic && isTopicRoot(cur, topic) && topic.title === topicTitle(cur.text) && topic.title !== topicTitle(text);
        set({
          ideas: s.ideas.map((x) => (x.id === id ? { ...x, ...media, text, updatedAt: now } : x)),
          ...(rename && { topics: s.topics.map(t => t === topic ? { ...t, title: topicTitle(text) } : t) }),
        });
        return;
      }
      set({ ideas: [{ id, ownerId: me.id, topicId, ...media, text, createdAt: now, updatedAt: now }, ...s.ideas] });
    },
    dropIdea: (id) => set({ ideas: get().ideas.filter((x) => x.id !== id) }),
    deleteIdea: (id) => {
      const before = { ideas: get().ideas };
      set({ ideas: before.ideas.filter((x) => x.id !== id) });
      withUndo('Заметка удалена', before);
    },
    deleteIdeas: (ids) => {
      const gone = new Set(ids);
      const before = { ideas: get().ideas };
      set({ ideas: before.ideas.filter((x) => !gone.has(x.id)) });
      withUndo(ids.length === 1 ? 'Заметка удалена' : `Удалено заметок: ${ids.length}`, before);
    },
    deleteTopics: (ids) => {
      const own = ownFolderIds(ids);
      if (own.length) base.folderChange({ kind: 'delete', ids: own });
    },
    deleteTopic: (id) => base.deleteTopics([id]),
    updateTopic: (id, patch) => {
      const owner = get().me?.id;
      set({ topics: get().topics.map((t) => (t.id === id && t.ownerId === owner ? { ...t, ...patch } : t)) });
    },
    archiveTopic: (id, archived) => {
      const meId = get().me?.id;
      set({
        topics: get().topics.map((t) =>
          t.id !== id || t.ownerId !== meId || !!t.archivedAt === archived ? t : { ...t, archivedAt: archived ? new Date().toISOString() : null },
        ),
      });
    },
    createTopic: (title) => {
      const me = get().me;
      const name = title.trim();
      if (!me || !name) return null;
      const found = ownTopic(get().topics, me.id, name);
      if (found) return found.id;
      const t: Topic = { id: uid(), ownerId: me.id, title: name, groupIds: [], createdAt: new Date().toISOString() };
      set({ topics: [...get().topics, t] });
      return t.id;
    },
    putTopic: (id, title, body) => {
      const s = get();
      const me = s.me;
      const name = title.trim();
      if (!me || !name) return;
      const cur = s.topics.find((t) => t.id === id && t.ownerId === me.id);
      if (cur) {
        if (cur.title === name && (cur.body ?? '') === body) return;
        const updatedAt = new Date().toISOString();
        set({ topics: s.topics.map((t) => (t === cur ? { ...t, title: name, body, updatedAt } : t)) });
        return;
      }
      if (s.topics.some(t => t.id === id)) return;
      set({ topics: [...s.topics, { id, ownerId: me.id, title: name, groupIds: [], body, createdAt: new Date().toISOString() }] });
    },
    folderChange: (change) => {
      const { me, topics, ideas } = get();
      if (!me) return { error: 'Сначала войдите в аккаунт' };
      try {
        const next = changeFolders({ topics, ideas }, me.id, change, () => newUid(), new Date().toISOString());
        if (next.topics !== topics || next.ideas !== ideas) {
          set({ topics: next.topics, ideas: next.ideas });
          withUndo(folderChangeLabel(change), { topics, ideas });
        }
        return next.id ? { id: next.id } : {};
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'Не удалось изменить папку' };
      }
    },
    setFolderView: (folderView) => set({ folderView }),
    setVoiceTopic: (voiceTopicId) => set({ voiceTopicId }),
    setVoiceParent: (voiceParentId) => set({ voiceParentId }),

    setReminders: (p) => set({ reminders: { ...get().reminders, ...p } }),
    setOverride: (taskId, o) => {
      const overrides = { ...get().overrides };
      if (o) overrides[taskId] = o;
      else delete overrides[taskId];
      set({ overrides });
    },

    setWatchFilters: (watchFilters) => set({ watchFilters }),
    setWishPerson: (wishPersonId) => set({ wishPersonId }),

    setCard: (card) => set({ card }),
    setGroupSheet: (groupSheet) => set({ groupSheet }),
    setVoice: (voice) => set({ voice }),
    setTasksView: (tasksView) => {
      // Смена вида забывает число, запомненное при листании
      const reset = get().tasksView !== tasksView ? { preferredCalendarDay: null } : {};
      set(tasksView === 'list' ? { tasksView, ...reset } : { tasksView, calendarView: tasksView, ...reset });
    },
    toggleCalendarPerson: (id) => {
      const cur = get().calendarHidden;
      set({ calendarHidden: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
    },
    setVoiceLang: (voiceLang) => set({ voiceLang }),
    setSpeechNotice: (speechNotice) => set({ speechNotice }),
    setVoiceQuota: (voiceQuota) => set({ voiceQuota, voiceQuotaDay: voiceQuota ? voiceDay() : '' }),
    setEditorSeed: (editorSeed) => set({ editorSeed }),
    setBugButton: (bugButton) => set({ bugButton }),
    setCompactLists: (compactLists) => set({ compactLists }),
    setBugPos: (bugPos) => set({ bugPos }),
    setPhoneShow: (show) => set({ phoneCal: { ...get().phoneCal, show } }),
    setPhoneCal: (id, patch) => {
      const cur = get().phoneCal;
      set({ phoneCal: { ...cur, cals: { ...cur.cals, [id]: { ...cur.cals[id], ...patch } } } });
    },
    setPhoneSheet: (phoneSheet) => set({ phoneSheet }),
    importPhone: (items) => {
      const meId = get().me?.id;
      if (!meId || !items.length) return [];
      const before = { tasks: get().tasks };
      const now = new Date().toISOString();
      const added: Task[] = items.map(({ draft, ext, dest }) => {
        const { celebrant, kind, ...fields } = draft;
        return {
          id: newUid(),
          ...(dest === 'me' ? { groupId: PERSONAL_VIEW, only: true } : shareFor(dest)),
          ...fields,
          ...(kind && { kind }),
          ...(celebrant && { celebrant }),
          ext,
          createdBy: meId,
          doneAt: null,
          createdAt: now,
          people: [],
          parentId: null,
        };
      });
      set({ tasks: [...before.tasks, ...added] });
      withUndo(`Перенесено: ${added.length}`, before);
      return added.map((t) => t.id);
    },
    dropTasks: (ids, label) => {
      const gone = new Set(ids);
      const before = { tasks: get().tasks };
      set({ tasks: before.tasks.filter((t) => !gone.has(t.id)) });
      withUndo(label, before);
    },
    setNoteInbox: (noteInbox) => set({ noteInbox }),
    restoreTrash: (keys) => {
      const s = get();
      // Права проверяем при действии: группу могли потерять, пока запись лежала в корзине
      const meId = s.me?.id;
      const now = Date.now();
      const lists = { tasks: s.tasks, wishes: s.wishes, watch: s.watch, topics: s.topics, ideas: s.ideas };
      const r = restoreFromTrash(lists, s.trash, new Set(keys), (e) => canRestore(e, meId, s.groups, now));
      // Ничего не добавлено — списки не трогаем (синхронизации нечего отправлять)
      if (r.count) set({ ...r.lists, trash: r.trash });
      else if (r.trash.length !== s.trash.length) set({ trash: r.trash });
      return r.count;
    },
    purgeTrash: (keys) => {
      const gone = new Set(keys);
      set({ trash: get().trash.filter((e) => !gone.has(trashKey(e))) });
    },
    importNotes: (items) => {
      const me = get().me;
      if (!me || !items.length) return 0;
      const before = { ideas: get().ideas, topics: get().topics };
      const now = new Date().toISOString();
      let topics = before.topics;
      const topicId = (t: { id: ID } | { title: string } | null): ID | null => {
        if (!t) return null;
        if ('id' in t) return t.id;
        const name = t.title.trim().slice(0, 200);
        if (!name) return null;
        const found = ownTopic(topics, me.id, name);
        if (found) return found.id;
        const created: Topic = { id: newUid(), ownerId: me.id, title: name, groupIds: [], createdAt: now };
        topics = [...topics, created];
        return created.id;
      };
      // «Каждая — отдельной темой»: тема и есть заметка (название и текст), без записей внутри
      const own: Topic[] = items
        .filter((it) => it.asTopic && (it.asTopic.title.trim() || it.asTopic.body.trim()))
        .map((it) => ({
          id: newUid(),
          ownerId: me.id,
          title: (it.asTopic!.title.trim() || 'Без названия').slice(0, 200),
          groupIds: [],
          body: it.asTopic!.body,
          createdAt: now,
        }));
      const added: Idea[] = items
        .filter((it) => !it.asTopic && it.text.trim())
        .map((it) => ({ id: newUid(), ownerId: me.id, topicId: topicId(it.topic), text: it.text, createdAt: now, updatedAt: now }));
      set({ ideas: [...added, ...before.ideas], topics: [...topics, ...own] });
      const n = added.length + own.length;
      withUndo(`Перенесено заметок: ${n}`, before);
      return n;
    },
    refreshPhoneTask: (id, draft, ext) => {
      const before = { tasks: get().tasks };
      const { celebrant, kind, ...fields } = draft;
      set({
        tasks: before.tasks.map((t) =>
          t.id === id ? { ...t, ...fields, kind: kind ?? t.kind, ...(celebrant !== undefined && { celebrant }), ext } : t,
        ),
      });
      withUndo('Обновлено из телефона', before);
    },
    dropImported: () => {
      const meId = get().me?.id;
      const before = { tasks: get().tasks };
      const gone = before.tasks.filter((t) => t.ext && t.createdBy === meId);
      if (!gone.length) return 0;
      const ids = new Set(gone.map((t) => t.id));
      set({ tasks: before.tasks.filter((t) => !ids.has(t.id) && !(t.parentId && ids.has(t.parentId))) });
      withUndo(`Удалено перенесённых: ${gone.length}`, before);
      return gone.length;
    },
    togglePlanOpen: (id) => {
      const cur = get().expandedPlans;
      set({ expandedPlans: cur.includes(id) ? cur.filter((k) => k !== id) : [...cur, id].slice(-100) });
    },
    toggleSection: (key) => {
      const cur = get().collapsedSections;
      set({ collapsedSections: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] });
    },
    clearUndo: () => {
      const held = !!get().undo?.restore;
      set({ undo: null });
      // Правки ждали, пока висит «ВЕРНУТЬ», — отправляем сразу
      if (held) syncHooks.kick();
    },
    notice: (label) => set({ undo: { label, at: Date.now() } }),
    notifyGroup: (groupNotice, label) => set({ undo: { label, groupNotice, at: Date.now() } }),
    setMenu: (menu) => set({ menu }),
    openToday: (view) => set((s) => ({
      calendarDate: toISODate(new Date()), calendarEntry: s.calendarEntry + 1,
      tasksView: view, calendarView: view, preferredCalendarDay: null,
    })),
    setCalendarDate: (calendarDate, preferredDay) => set({ calendarDate, preferredCalendarDay: preferredDay ?? null }),
    setAdmin: (groupId, userId, admin) => {
      const me = get().me;
      set({
        groups: get().groups.map((g) => {
          if (g.id !== groupId || g.ownerId !== me?.id || userId === g.ownerId) return g;
          const rest = g.adminIds.filter((x) => x !== userId);
          return { ...g, adminIds: admin ? [...rest, userId] : rest };
        }),
      });
      get().queue([{ op: 'group.admin', id: groupId, userId, admin }]);
    },
    removeMember: (groupId, userId) => {
      const me = get().me;
      const g = get().groups.find((x) => x.id === groupId);
      if (!me || !g || !canRemoveMember(g, me.id, userId)) return;
      // Всё, что человек добавил в этой группе, удаляется: дела и «Смотреть». Удаляет их сервер (group.remove) —
      // поэтому правка «как с сервера»: синхронизация не ставит в очередь item.delete на каждую запись.
      // Хотелки личные — остаются у него, но участникам этой группы больше не видны.
      applyRemote(() =>
        set({
          groups: get().groups.map((x) =>
            x.id === groupId
              ? { ...x, memberIds: x.memberIds.filter((m) => m !== userId), adminIds: x.adminIds.filter((m) => m !== userId) }
              : x,
          ),
          // Его дела, видные только этой группе, пропадают (у него они остаются)
          tasks: get().tasks.filter((t) => !(t.createdBy === userId && (t.in ?? [t.groupId]).every((g) => g === groupId))),
          watch: get().watch.filter((w) => !(w.groupId === groupId && w.addedBy === userId)),
          wishPersonId: get().wishPersonId === userId ? null : get().wishPersonId,
        }),
      );
      get().mergeActivity([]);
      get().queue([{ op: 'group.remove', id: groupId, userId }]);
    },
    checkNick: async (raw) => {
      const nick = raw.trim().replace(/^@/, '');
      const me = get().me;
      if (!NICK_RULE.test(nick)) return 'invalid';
      if (me?.nick?.toLowerCase() === nick.toLowerCase()) return 'same';
      if (!DEMO) {
        try {
          const r = await request<{ status: NickStatus }>(`/nick/check?nick=${encodeURIComponent(nick)}`, { token: get().session?.token });
          return r.status;
        } catch {
          return 'free'; // нет связи — окончательно проверит сервер при сохранении
        }
      }
      await new Promise((r) => setTimeout(r, 250));
      return get().users.some((u) => u.id !== me?.id && u.nick?.toLowerCase() === nick.toLowerCase()) ? 'taken' : 'free';
    },
  };

  // Удаление записей, с которыми что-то связано, — через окно связанного. Один раз серии (occ) — как раньше
  const occOf = (key: string) => {
    const at = key.lastIndexOf('@');
    return at > 0 && /^\d{4}-\d{2}-\d{2}$/.test(key.slice(at + 1)) ? { id: key.slice(0, at), occ: key.slice(at + 1) } : { id: key, occ: '' };
  };
  return {
    ...base,
    deleteTask: (id, occ) => {
      const t = get().tasks.find((x) => x.id === id);
      guard(t?.repeat && occ ? [] : taskRefOf(id), () => base.deleteTask(id, occ));
    },
    deleteTasksMany: (keys) => guard(keys.map(occOf).flatMap((k) => (k.occ && get().tasks.find((t) => t.id === k.id)?.repeat ? [] : taskRefOf(k.id))), () => base.deleteTasksMany(keys)),
    deleteWish: (id) => guard(wishRefOf(id), () => base.deleteWish(id)),
    deleteWishesMany: (ids) => guard(ids.flatMap(wishRefOf), () => base.deleteWishesMany(ids)),
    deleteWatch: (id) => guard(watchRefOf(id), () => base.deleteWatch(id)),
    deleteWatchMany: (ids) => guard(ids.flatMap(watchRefOf), () => base.deleteWatchMany(ids)),
    deleteIdea: (id) => guard(noteRefOf(id), () => base.deleteIdea(id)),
    deleteIdeas: (ids) => guard(ids.flatMap(noteRefOf), () => base.deleteIdeas(ids)),
    // Папка удаляется со всеми вложенными папками и заметками — их связи тоже в счёт
    folderChange: (change) => (change.kind === 'delete' ? deleteFolders(change.ids) : base.folderChange(change)),
    deleteTopic: (id) => {
      const own = ownFolderIds([id]);
      if (own.length) deleteFolders(own);
    },
    deleteTopics: (ids) => {
      const own = ownFolderIds(ids);
      if (own.length) deleteFolders(own);
    },
  };
  },
  {
    name: 'kstati-state',
    version: 6,
    // Версия 6: parked — по аккаунту очередь, карантин, корзина и напоминания (раньше только очередь)
    // Версия 2: напоминания стали строками («d1@20:00», «m60») — переносим старые правила.
    // Версия 3: одна закладка calendarPerson заменена списком скрытых calendarHidden (новые поля берутся из начального состояния)
    // Версия 4: карантин — записи с кодом отказа (раньше просто операции)
    // Версия 5: в списке дел раздел СДЕЛАНО — свёрнут, пока не раскроют
    migrate: (old: unknown, version) => {
      if (!isRecord(old)) return old as State & Actions;
      if (version < 6) {
        const parked = isRecord(old.parked) ? old.parked : {};
        old.parked = Object.fromEntries(
          Object.entries(parked).flatMap(([k, v]) => {
            const p = unpark(v);
            return p ? [[k, p] as const] : [];
          }),
        );
      }
      if (version < 5 && Array.isArray(old.collapsedSections) && !old.collapsedSections.includes('done')) old.collapsedSections = [...old.collapsedSections, 'done'];
      if (version < 4) old.quarantine = migrateQuarantine(old.quarantine);
      if (version < 3) delete old.calendarPerson;
      if (version < 2) {
        const r = isRecord(old.reminders) ? old.reminders : null;
        const dayTime = typeof r?.dayTime === 'string' ? r.dayTime : '20:00';
        const sameDayTime = typeof r?.sameDayTime === 'string' ? r.sameDayTime : '09:00';
        if (r && Array.isArray(r.rules)) {
          const rules = r.rules.filter((x): x is ReminderRule => typeof x === 'string');
          old.reminders = {
            enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
            timed: migrateRules(rules, dayTime, sameDayTime),
            allDay: migrateRules(rules.filter((x) => !x.startsWith('h')), dayTime, sameDayTime),
          };
        }
        if (isRecord(old.overrides)) {
          old.overrides = Object.fromEntries(
            Object.entries(old.overrides).map(([k, v]) => [
              k,
              migrateRules(Array.isArray(v) ? v.filter((x): x is ReminderRule => typeof x === 'string') : [], dayTime, sameDayTime),
            ]),
          );
        }
      }
      return old as State & Actions;
    },
    storage: createJSONStorage(() => fileStorage),
    // pendingCount не сохраняем — считаем по сохранённой очереди
    merge: (saved, current) => {
      const next: State & Actions = { ...current, ...(isRecord(saved) ? (saved as Partial<State>) : {}) };
      return { ...next, uiScale: readUiScale(next.uiScale), pendingCount: next.outbox.length };
    },
    // Сохраняем данные и настройки; экранное состояние (карточки, запись, отмена) — нет
    partialize: (s) => ({
      me: s.me,
      session: s.session,
      outbox: s.outbox,
      revs: s.revs,
      lastMe: s.lastMe,
      users: s.users,
      groups: s.groups,
      currentGroupId: s.currentGroupId,
      tasks: s.tasks,
      wishes: s.wishes,
      watch: s.watch,
      topics: s.topics,
      ideas: s.ideas,
      links: s.links,
      ideaRevs: s.ideaRevs,
      overrides: s.overrides,
      reminders: s.reminders,
      theme: s.theme,
      uiScale: s.uiScale,
      micMode: s.micMode,
      collapsedSections: s.collapsedSections,
      folderView: s.folderView,
      expandedPlans: s.expandedPlans,
      bugButton: s.bugButton,
      compactLists: s.compactLists,
      bugPos: s.bugPos,
      phoneCal: s.phoneCal,
      noteTopicLast: s.noteTopicLast,
      trash: s.trash,
      activity: s.activity,
      activitySeen: s.activitySeen,
      activitySynced: s.activitySynced,
      calendarHidden: s.calendarHidden,
      voiceLang: s.voiceLang,
      speechNotice: s.speechNotice,
      quarantine: s.quarantine,
      parked: s.parked,
    }),
  },
  ),
);

/** Запись parked, в том числе из старого снимка (до версии 6 — просто очередь). Не разобрать — null */
function unpark(v: unknown): Parked | null {
  if (Array.isArray(v)) return { outbox: v as Op[], quarantine: [], trash: [], reminders: DEFAULT_REMINDERS };
  if (!isRecord(v)) return null;
  return {
    outbox: Array.isArray(v.outbox) ? (v.outbox as Op[]) : [],
    quarantine: Array.isArray(v.quarantine) ? (v.quarantine as Quarantined[]) : [],
    trash: Array.isArray(v.trash) ? (v.trash as TrashEntry[]) : [],
    reminders: isRecord(v.reminders) ? (v.reminders as ReminderSettings) : DEFAULT_REMINDERS,
  };
}

/** Значение — объект с полями (для разбора сохранённых данных) */
function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Лента по доступу (контракт сервера): scope — id текущей группы или 'u:'+id участника текущих групп, кроме себя;
 * свои 'self:'+meId и 'u:'+meId — только если actor — я (чужая отметка хотелки, например wish.done, владельцу не видна);
 * указан groupId — он тоже текущая группа. Ничего не убрано — та же ссылка (без лишних записей)
 */
export function allowedActivity(list: Activity[], groups: readonly Group[], meId: ID | undefined): Activity[] {
  const gids = new Set<string>(groups.map((g) => g.id));
  const scopes = new Set<string>(gids);
  for (const g of groups) for (const m of g.memberIds) if (m !== meId) scopes.add('u:' + m);
  const own = new Set<string>(meId ? ['self:' + meId, 'u:' + meId] : []);
  const out = list.filter(
    (a) => (own.has(a.scope) ? a.actor === meId : scopes.has(a.scope)) && (!a.groupId || gids.has(a.groupId)),
  );
  return out.length === list.length ? list : out;
}

/** id дел, у которых есть связи (любая сторона связи с type === 'task') */
export function taskIdsInLinks(links: readonly Link[]): ReadonlySet<ID> {
  const ids = new Set<ID>();
  for (const l of links) {
    if (l.a.type === 'task') ids.add(l.a.id);
    if (l.b.type === 'task') ids.add(l.b.id);
  }
  return ids;
}

/* Селекторы */
export const useCurrentGroup = () =>
  useStore((s) => s.groups.find((g) => g.id === s.currentGroupId) ?? null);

export function userName(users: User[], id: ID): string {
  return users.find((u) => u.id === id)?.name ?? '—';
}

/** Люди из всех моих групп, без меня, по алфавиту */
export function groupmates(s: Pick<State, 'me' | 'users' | 'groups'>): User[] {
  if (!s.me) return [];
  const ids = new Set<ID>();
  s.groups.forEach((g) => g.memberIds.forEach((m) => m !== s.me!.id && ids.add(m)));
  return s.users.filter((u) => ids.has(u.id)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
