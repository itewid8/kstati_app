/**
 * Данные макетов голосовых окон (design/mockups/C-Voice, C-AskDelete, C-AskMove, C-AskWeek, C-AskWeekend)
 * для стенда сверки и превью. Обе темы показывают одно и то же состояние.
 */
import type { PersonColor } from '@/lib/types';
import type {
  AgendaDay,
  AskAgendaSheetProps,
  AskDeleteSheetProps,
  AskMoveSheetProps,
  RecordingSheetProps,
  VoiceCreateSheetProps,
  VoicePerson,
  VoiceSheetHeader,
} from '../../voice';

/** Громкость по столбикам из макетов (40 штук) */
export const voiceLevels = [
  8, 12, 20, 34, 52, 44, 30, 60, 72, 56, 40, 64, 78, 66, 48, 30, 22, 38, 58, 70, 54, 36, 26, 44, 62, 50, 34, 20, 14, 26,
  40, 30, 18, 12, 8, 6, 6, 6, 6, 6,
] as const;

const sanya: VoicePerson = { id: 'sanya', name: 'Саня', color: 'blue' };
const karina: VoicePerson = { id: 'karina', name: 'Карина', color: 'pink' };

/** C-Voice: идёт запись 4 секунды, записано 34 столбика из 40 */
export const voiceCreateFixture: VoiceCreateSheetProps = {
  duration: '00:04',
  levels: voiceLevels.slice(0, 34),
  recording: true,
  phrase: 'В субботу в семь ужин у родителей',
  fields: [
    { key: 'type', label: 'Тип', kind: 'tag', value: 'Дело' },
    { key: 'title', label: 'Что', kind: 'title', value: 'Ужин у родителей' },
    { key: 'when', label: 'Когда', kind: 'text', value: 'Сб 10 окт · 19:00' },
    { key: 'who', label: 'Кто', kind: 'people', people: [sanya, karina] },
    { key: 'group', label: 'Группа', kind: 'text', value: 'Мы с Кариной' },
    { key: 'remind', label: 'Напомнить', kind: 'text', value: 'За 2 ч' },
  ],
};

const done = (badge: string): VoiceSheetHeader => ({ duration: '00:03', levels: voiceLevels, badge });

export const askDeleteFixture: AskDeleteSheetProps = {
  header: done('Удалить'),
  phrase: 'Удали йогу в субботу',
  task: { id: 'yoga', title: 'Йога', tag: 'Каждую неделю', meta: 'Сб 10 окт · 10:00–11:30 · Карина', colors: ['pink'] },
  onceLabel: 'Только 10 окт',
  scope: 'one',
};

export const askMoveFixture: AskMoveSheetProps = {
  header: done('Перенести'),
  phrase: 'Перенеси стоматолога на пятницу на два и добавь Карину',
  task: { id: 'dentist', title: 'Стоматолог', tag: 'Клиника на Мира', meta: 'Пн 05 окт · 09:30–10:30 · Саня', colors: ['blue'] },
  changes: [
    { key: 'when', label: 'Когда', was: 'Пн 05 окт · 09:30', now: 'Пт 09 окт · 14:00' },
    { key: 'who', label: 'Кто', was: 'Саня', now: 'Саня, Карина' },
  ],
  conflicts: [
    { key: 'sanya', who: 'Саня занят', what: 'Обед с Олегом · 14:00–16:30' },
    { key: 'karina', who: 'Карина занята', what: 'Поезд домой · 13:00–15:00' },
  ],
};

/* ---------- Ответы списком ---------- */

type Who = 's' | 'k' | 'sk';
type RowSpec = [time: string, title: string, who: Who, done?: boolean, multiDay?: boolean];
type DaySpec = [label: string, note: string, rows: RowSpec[], today?: boolean];

const COLORS: Record<Who, PersonColor[]> = { s: ['blue'], k: ['pink'], sk: ['blue', 'pink'] };
const NAMES: Record<Who, string> = { s: 'Саня', k: 'Карина', sk: 'Саня, Карина' };

const days = (specs: DaySpec[]): AgendaDay[] =>
  specs.map(([label, note, rows, today], d) => ({
    key: label,
    label,
    note: note || undefined,
    today,
    items: rows.map(([time, title, who, isDone, multiDay], i) => ({
      id: `${d}-${i}`,
      time,
      title,
      who: NAMES[who],
      colors: COLORS[who],
      done: isDone,
      multiDay,
    })),
  }));

export const askWeekFixture: AskAgendaSheetProps = {
  header: done('ПОКАЗАТЬ'),
  phrase: 'Что у нас на этой неделе?',
  title: '05—11 окт · Мы с Кариной',
  count: '16 дел',
  openLabel: 'ОТКРЫТЬ НЕДЕЛЮ',
  days: days([
    ['Пн 05 · сегодня', '', [['09:30', 'Стоматолог', 's'], ['19:00', 'Йога', 'k']], true],
    ['Вт 06', '', [['16:00', 'МФЦ', 's'], ['19:00', 'Ужин с Леной', 'sk']]],
    ['Ср 07', 'Командировка → Пт', [['07:00', 'Поезд в Казань', 'k'], ['18:00', 'Футбол', 's', true]]],
    ['Чт 08', 'Мама в гостях → Сб', [['09:00', 'Встреча с заказчиком', 'k'], ['10:15', 'Тренировка', 's']]],
    ['Пт 09', '', [['13:00', 'Поезд домой', 'k'], ['14:00', 'Обед с Олегом', 's'], ['19:30', 'Кино', 'sk']]],
    ['Сб 10', 'Дача', [['09:00', 'Полить грядки', 's'], ['13:00', 'Шашлыки', 'k'], ['17:00', 'Звонок маме', 's']]],
    ['Вс 11', '', [['11:00', 'Бранч у Ани', 'sk']]],
  ]),
};

export const askWeekendFixture: AskAgendaSheetProps = {
  header: done('ПОКАЗАТЬ'),
  phrase: 'Что я делаю на выходных?',
  title: 'Сб 10 — Вс 11 окт · Саня',
  count: '5 дел',
  openLabel: 'ОТКРЫТЬ ДЕНЬ',
  free: 'СБ 18:30 → · ВС ДО 11:00 · ВС 13:00 →',
  days: days([
    [
      'Сб 10',
      '',
      [
        ['Весь', 'Дача', 'sk', false, true],
        ['Весь', 'Мама в гостях', 'sk', false, true],
        ['09:00', 'Полить грядки', 's'],
        ['17:00', 'Звонок маме', 's'],
      ],
    ],
    ['Вс 11', '', [['11:00', 'Бранч у Ани', 'sk']]],
  ]),
};

/* ---------- Окно записи (без макетов: X-RecordHold, X-RecordTap, X-RecordWait) ---------- */

/** Палец на REC 3 секунды: шапка без кнопок, «‹ ОТМЕНА» на месте разделов */
export const recordHoldFixture: RecordingSheetProps = {
  header: { duration: '00:03', levels: voiceLevels.slice(0, 26), live: true },
  mode: 'hold',
  actions: [],
};

/** Запись нажатием: ОТМЕНА и ГОТОВО */
export const recordTapFixture: RecordingSheetProps = {
  header: { duration: '00:04', levels: voiceLevels.slice(0, 34), live: true },
  mode: 'tap',
  actions: [
    { key: 'cancel', label: 'ОТМЕНА' },
    { key: 'done', label: 'Готово', tone: 'primary' },
  ],
};

/** Разбор: записанная волна, только ОТМЕНА */
export const recordWaitFixture: RecordingSheetProps = {
  header: { duration: '00:04', levels: voiceLevels.slice(0, 34) },
  mode: 'tap',
  actions: [{ key: 'cancel', label: 'ОТМЕНА' }],
};
