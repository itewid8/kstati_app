import { readBytes, removeFile } from './fileBytes';
import { toHHMM, toISODate } from './dates';
import type { ParseResult } from './mockParser';
import { ApiError, NetError, request } from './net';
import { useStore } from './store';
import { transcribeTiny, useTinySpeech as tinyEnabled } from './tinySpeech';
import { PERSONAL, voiceGroup } from './visibility';

export type VoiceProblem = 'offline' | 'server' | 'limit';
type VoiceFail = { ok: false; problem: VoiceProblem; detail: string };

/**
 * Что знает сервер для разбора фразы: какая группа и тема идей открыты и который час у человека.
 * Остальное (люди, дела группы, хотелки) сервер берёт из базы сам.
 */
function meta() {
  const s = useStore.getState();
  const now = new Date();
  // Открытая тема идей: идея без названной темы ляжет в неё
  const parent = s.voiceParentId && s.tasks.find((t) => t.id === s.voiceParentId);
  const groupId = parent && parent.groupId === PERSONAL ? PERSONAL
    : parent ? voiceGroup({ ...s, currentGroupId: parent.groupId }) : voiceGroup(s);
  if (!groupId) throw new Error('Нет доступа к группе');
  return { groupId, today: toISODate(now), now: toHHMM(now), topicId: s.voiceTopicId, parentId: s.voiceParentId };
}

function fail(e: unknown): VoiceFail {
  if (e instanceof ApiError && e.code === 'daily_limit') return { ok: false, problem: 'limit', detail: e.message };
  if (e instanceof ApiError) return { ok: false, problem: 'server', detail: `${e.status} ${e.message}` };
  if (e instanceof NetError) return { ok: false, problem: 'offline', detail: e.message === 'timeout' ? 'нет ответа за 60 с' : e.message };
  return { ok: false, problem: 'server', detail: String((e as Error)?.message ?? e) };
}

/** POST /voice/text → ParseResult («Разобрать заново», текст без микрофона). left — сколько команд осталось на сегодня */
export async function parseOnServer(text: string, src?: 'device'): Promise<{ ok: true; result: ParseResult; left?: number; spend?: VoiceSpend; cmdId?: string } | VoiceFail> {
  try {
    const json = await request<{ result: ParseResult; left?: number; spend?: unknown; cmdId?: unknown }>('/voice/text', {
      token: useStore.getState().session?.token,
      body: { ...meta(), text, ...(src && { src, lang: useStore.getState().voiceLang }) },
      timeoutMs: 60_000,
    });
    return { ok: true, result: json.result, ...(typeof json.left === 'number' && { left: json.left }), ...spendOf(json.spend), ...cmdOf(json.cmdId) };
  } catch (e) {
    return fail(e);
  }
}

/** ArrayBuffer → base64 без зависимостей (btoa есть не везде) */
function toBase64(buf: ArrayBuffer): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const b = new Uint8Array(buf);
  let out = '';
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + abc[(n >> 6) & 63] + abc[n & 63];
  }
  if (i < b.length) {
    const n = (b[i] << 16) | ((i + 1 < b.length ? b[i + 1] : 0) << 8);
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + (i + 1 < b.length ? abc[(n >> 6) & 63] : '=') + '=';
  }
  return out;
}

/**
 * Удалить файл записи: после отправки, отмены или слишком короткой записи он не нужен.
 * expo-audio на каждую запись создаёт новый файл в кэше и сам их не удаляет — голос копился бы на телефоне
 */
export function deleteRecording(uri: string | null | undefined) {
  if (uri) removeFile(uri);
}

/**
 * POST /voice: запись → { transcript, result }.
 * Файл читаем сами и шлём JSON с base64 — без FormData, с которым у fetch в Expo проблемы на Android.
 */
export async function uploadVoice(uri: string): Promise<{ ok: true; transcript: string; result: ParseResult; left?: number; spend?: VoiceSpend; cmdId?: string } | VoiceFail> {
  let audio: string;
  try {
    audio = toBase64(await readBytes(uri));
  } catch (e) {
    return { ok: false, problem: 'server', detail: `чтение записи: ${(e as Error).message ?? e}` };
  }
  try {
    const s = useStore.getState();
    const json = await request<{ transcript: string; result: ParseResult; left?: number; spend?: unknown; cmdId?: unknown }>('/voice', {
      token: s.session?.token,
      body: { ...meta(), audio, lang: s.voiceLang },
      timeoutMs: 60_000,
    });
    return { ok: true, transcript: json.transcript, result: json.result, ...(typeof json.left === 'number' && { left: json.left }), ...spendOf(json.spend), ...cmdOf(json.cmdId) };
  } catch (e) {
    return fail(e);
  }
}

/** Номер разобранной команды на сервере — для оценки (POST /voice/rate) */
const cmdOf = (v: unknown): { cmdId?: string } => (typeof v === 'string' && v ? { cmdId: v } : {});

/** Оценка разбора команды (тест): good — верно; иначе wish — что человек хотел. Нет связи или команда устарела — false */
export async function rateCommand(id: string, good: boolean, wish?: string): Promise<boolean> {
  try {
    await request('/voice/rate', { token: useStore.getState().session?.token, body: { id, good, ...(wish && { wish }) }, timeoutMs: 15_000 });
    return true;
  } catch {
    return false;
  }
}

export type VoiceQuota = { limit: number; used: number; left: number };

/** Расход команды с сервера: токены модели и рубли (модель + распознавание сервером) */
export type VoiceSpend = { tokens: number; rub: number; charged?: boolean; left?: number; limit?: number };
function spendOf(v: unknown): { spend?: VoiceSpend } {
  if (!v || typeof v !== 'object') return {};
  const { tokens, rub, charged, left, limit } = v as Record<string, unknown>;
  if (typeof tokens !== 'number' || typeof rub !== 'number') return {};
  const quota = typeof charged === 'boolean' && typeof left === 'number' && typeof limit === 'number'
    ? { charged, left, limit }
    : {};
  return { spend: { tokens, rub, ...quota } };
}

/** GET /voice/quota — голосовые команды за сегодня (лимит не тратит). Нет связи — null */
export async function fetchVoiceQuota(): Promise<VoiceQuota | null> {
  const token = useStore.getState().session?.token;
  if (!token) return null;
  try {
    const q = await request<Partial<VoiceQuota> | null>('/voice/quota', { token, timeoutMs: 10_000 });
    if (!q || typeof q.limit !== 'number' || typeof q.used !== 'number' || typeof q.left !== 'number') return null;
    return { limit: q.limit, used: q.used, left: q.left };
  } catch {
    return null;
  }
}

/** Расход за день (сервер, src/spend.ts): команды, токены, копейки; kop — целые копейки */
export type SpendPart = { n: number; tokens: number; kop: number };
export type SpendDay = SpendPart & { charged?: number; missed?: number; day: string; sttSec: number; rules: number; src: Partial<Record<'voice' | 'device' | 'text', SpendPart>> };

/** Одна команда (сервер, последние 30): путь разбора — rules | compact | fallback | full; нет — речь не распознана */
export type SpendCommand = {
  charged?: boolean;
  ts: string;
  src: 'voice' | 'device' | 'text';
  path?: string;
  calls: number;
  tokens: number;
  kop: number;
  sttSec: number;
  text: string;
  result: string;
  /** Для оценки; нет — команда старше оценок */
  id?: string;
  rating?: 'up' | 'down';
};
export type SpendData = { days: SpendDay[]; recent: SpendCommand[] };

/** GET /stats/spend — мои расходы по дням (старые первыми) и последние команды. Нет связи — null */
export async function fetchSpend(days: number): Promise<SpendData | null> {
  const token = useStore.getState().session?.token;
  if (!token) return null;
  try {
    const r = await request<{ days?: SpendDay[]; recent?: SpendCommand[] } | null>(`/stats/spend?days=${days}`, { token, timeoutMs: 15_000 });
    return Array.isArray(r?.days) ? { days: r.days, recent: Array.isArray(r.recent) ? r.recent : [] } : null;
  } catch {
    return null;
  }
}

export type FeedbackKind = 'bug' | 'idea';

/** POST /feedback — ошибка или предложение. Возвращает текст проблемы или null, если отправлено */
export async function sendFeedback(
  kind: FeedbackKind,
  text: string,
  device: string,
  extra: { screenshot?: string | null; context?: Record<string, unknown> } = {},
): Promise<string | null> {
  try {
    const body = { kind, text, device, ...(extra.screenshot && { screenshot: extra.screenshot }), ...(extra.context && { context: extra.context }) };
    await request('/feedback', { token: useStore.getState().session?.token, body, timeoutMs: extra.screenshot ? 60_000 : 20_000 });
    return null;
  } catch (e) {
    if (e instanceof ApiError) return e.message;
    if (e instanceof NetError) return 'Нет связи с сервером';
    return String((e as Error)?.message ?? e);
  }
}

/** POST /feedback/voice — отзыв голосом: запись → текст (без разбора). Ошибка — { problem } */
export async function transcribeFeedback(uri: string): Promise<{ text: string } | { problem: string }> {
  const lang = useStore.getState().voiceLang;
  if (tinyEnabled(lang)) {
    // Распознаём в браузере: запись на сервер не уходит даже при сбое
    try {
      const text = (await transcribeTiny(uri, lang)).trim();
      return text ? { text } : { problem: 'Речь не распознана. Попробуйте ещё раз.' };
    } catch {
      return { problem: 'Не удалось распознать речь в браузере. Запись не отправлена. Попробуйте ещё раз.' };
    } finally {
      deleteRecording(uri);
    }
  }
  let audio: string;
  try {
    audio = toBase64(await readBytes(uri));
  } catch (e) {
    return { problem: `Не прочиталась запись: ${(e as Error).message ?? e}` };
  } finally {
    deleteRecording(uri);
  }
  try {
    const s = useStore.getState();
    const r = await request<{ text?: unknown }>('/feedback/voice', { token: s.session?.token, body: { audio, lang: s.voiceLang }, timeoutMs: 60_000 });
    return { text: typeof r.text === 'string' ? r.text : '' };
  } catch (e) {
    if (e instanceof ApiError) return { problem: e.message };
    if (e instanceof NetError) return { problem: 'Нет связи с сервером' };
    return { problem: String((e as Error)?.message ?? e) };
  }
}

/** POST /watch/enrich — дополнить старые фильмы группы рейтингом и описанием (ПоискКино). Нет связи — null */
export async function enrichWatch(groupId: string): Promise<{ updated: number; left: number } | null> {
  const token = useStore.getState().session?.token;
  if (!token) return null;
  try {
    const r = await request<{ updated?: unknown; left?: unknown }>('/watch/enrich', { token, body: { groupId }, timeoutMs: 60_000 });
    return { updated: typeof r.updated === 'number' ? r.updated : 0, left: typeof r.left === 'number' ? r.left : 0 };
  } catch {
    return null;
  }
}

/* ---------- «Обучение»: карточки (сервер — src/practice.ts) ---------- */

/** Карточка: фраза (say) или задание своими словами (do); today — день учебного набора, от него считаются «завтра», «в субботу» */
export type PracticeCard = { id: string; mode: 'say' | 'do'; text: string | null; brief: string[] | null; today: string };
export type PracticeProgress = { today: number; total: number };
export type PracticeNext = { consent: boolean; card?: PracticeCard; progress: PracticeProgress };
/**
 * Итог попытки: sttOk — услышано слово в слово (null — не сверяется: задание или «сказал иначе»), parseOk — разбор совпал
 * с образцом; did и want — что получилось и что нужно, словами (по строке на запись)
 */
export type PracticeVerdict = {
  id: string;
  heard: string;
  sttOk: boolean | null;
  parseOk: boolean;
  did: string;
  want: string;
  /** «Сбор фраз»: голосом это действие пока не делается — сверки нет, фраза сохранена */
  collect?: boolean;
  progress: PracticeProgress;
};
/** Отметки попытки по желанию: said — сказал иначе, чем на карточке; card — замечание к карточке или результату (note — текст) */
export type PracticeMark = { said?: boolean; card?: boolean; note?: string };

const problemOf = (e: unknown): string =>
  e instanceof ApiError ? e.message : e instanceof NetError ? 'Нет связи с сервером' : String((e as Error)?.message ?? e);

/** GET /practice/next — следующая карточка; consent: false — сначала согласие */
export async function practiceNext(): Promise<PracticeNext | { problem: string }> {
  try {
    const r = await request<PracticeNext>('/practice/next', { token: useStore.getState().session?.token, timeoutMs: 15_000 });
    return r && typeof r.consent === 'boolean' && r.progress ? r : { problem: 'Сервер ответил непонятно' };
  } catch (e) {
    return { problem: problemOf(e) };
  }
}

/** POST /practice/consent — согласие на хранение попыток и записей голоса. Текст проблемы или null */
export async function practiceConsent(): Promise<string | null> {
  try {
    await request('/practice/consent', { token: useStore.getState().session?.token, body: {}, timeoutMs: 15_000 });
    return null;
  } catch (e) {
    return problemOf(e);
  }
}

/** Запись длиннее не отправляем: предел тела запроса на сервере */
const PRACTICE_AUDIO_MAX = 1_000_000;

/** POST /practice/attempt — услышанный текст (и запись голоса, если есть) → итог сверки. Файл записи удаляется */
export async function practiceAttempt(a: {
  cardId: string;
  mode: PracticeCard['mode'];
  text: string;
  alts: string[];
  audioUri: string | null;
  device: string;
}): Promise<PracticeVerdict | { problem: string }> {
  let audio: string | undefined;
  if (a.audioUri) {
    try {
      const bytes = await readBytes(a.audioUri);
      if (bytes.byteLength <= PRACTICE_AUDIO_MAX) audio = toBase64(bytes);
    } catch {
      /* запись не прочиталась — попытка уходит без неё */
    } finally {
      deleteRecording(a.audioUri);
    }
  }
  try {
    const s = useStore.getState();
    const body = { cardId: a.cardId, mode: a.mode, text: a.text, alts: a.alts.slice(0, 5), device: a.device, lang: s.voiceLang, ...(audio && { audio }) };
    return await request<PracticeVerdict>('/practice/attempt', { token: s.session?.token, body, timeoutMs: 60_000 });
  } catch (e) {
    return { problem: problemOf(e) };
  }
}

/** POST /practice/flag — оценка или отметка попытки; ответ — вердикт заново («сказал иначе» меняет сверку). null — не дошло */
export async function practiceMark(id: string, mark: PracticeMark): Promise<Pick<PracticeVerdict, 'sttOk' | 'parseOk'> | null> {
  try {
    const r = await request<{ sttOk?: boolean | null; parseOk?: boolean }>('/practice/flag', { token: useStore.getState().session?.token, body: { id, ...mark }, timeoutMs: 15_000 });
    return typeof r?.parseOk === 'boolean' ? { sttOk: r.sttOk ?? null, parseOk: r.parseOk } : null;
  } catch {
    return null;
  }
}
