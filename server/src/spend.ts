/**
 * Статистика расходов на распознавание и модель: по дням (Москва), на человека и по всем.
 * Последние 30 команд с текстом фразы — spendlog#<id>, 90 дней (как журнал голосовых команд).
 * Запись spend#<id>#<день> — человек, spend#all#<день> — все вместе и по людям (для /admin). Хранится 12 месяцев
 * (политика конфиденциальности, цель «защита сервиса и учёт расходов»).
 * Пишется на каждый разбор, удачный или нет: деньги тратятся в любом случае. Копейки — целыми, чтобы не копить ошибку.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from './auth.js';
import type { Store } from './store/types.js';

/** Откуда команда: голос на сервере (SpeechKit + модель), речь распознал телефон, текст («разобрать заново») */
export type SpendSource = 'voice' | 'device' | 'text';
type Part = { n: number; tokens: number; kop: number };
export type DayStat = Part & { charged?: number; missed?: number; sttSec: number; rules: number; src: Partial<Record<SpendSource, Part>> };
type AllDay = DayStat & { users: Record<string, Part> };

const KEEP_SEC = 365 * 24 * 3600;
const empty = (): DayStat => ({ n: 0, tokens: 0, kop: 0, sttSec: 0, rules: 0, src: {} });
const add = (p: Part | undefined, tokens: number, kop: number): Part => ({ n: (p?.n ?? 0) + 1, tokens: (p?.tokens ?? 0) + tokens, kop: (p?.kop ?? 0) + kop });

export const mskDayOf = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

/** Учесть одну команду. Ошибки хранилища не мешают ответу: статистика — не главное */
/** Одна команда для экрана «Расходы»: что сказали, как разобрали, сколько стоило. Последние 30, хранятся 90 дней */
export type SpendCommand = {
  /** Для старых команд факт списания не сохранялся. */
  charged?: boolean;
  ts: string;
  src: SpendSource;
  /** rules | compact | fallback | full; нет — речь не распознана */
  path?: string;
  /** Обращений к модели: 2 и больше — был повтор */
  calls: number;
  tokens: number;
  kop: number;
  sttSec: number;
  text: string;
  result: string;
  /** Для оценки команды (POST /voice/rate) */
  id?: string;
  /** Оценка человека: верно разобрана или нет */
  rating?: 'up' | 'down';
};
const RECENT = 30;
const RECENT_KEEP_SEC = 90 * 24 * 3600;

export type SpendInfo = { charged?: boolean; path?: string; calls?: number; text?: string; result?: string; id?: string };

/** Учесть одну команду (по дням и в списке последних) */
export async function recordSpend(store: Store, userId: string, src: SpendSource, spend: { tokens: number; rub: number }, sttSec: number, info: SpendInfo = {}, now = Date.now()) {
  const day = mskDayOf(now);
  const kop = Math.round(spend.rub * 100);
  const rules = info.path === 'rules' ? 1 : 0;
  const bump = <T extends DayStat>(d: T): T => ({
    ...d,
    ...add(d, spend.tokens, kop),
    // Не выдаём неполный день старой версии за целый. Отсутствующие данные показываем отдельно.
    charged: info.charged == null || (d.n && d.charged == null) ? undefined : (d.charged ?? 0) + Number(info.charged),
    missed: !info.result || (d.n && d.missed == null) ? undefined : (d.missed ?? 0) + Number(info.result === 'unknown'),
    sttSec: Math.round((d.sttSec + sttSec) * 10) / 10,
    rules: d.rules + rules,
    src: { ...d.src, [src]: add(d.src[src], spend.tokens, kop) },
  });
  try {
    const mine = (await store.getTemp<DayStat>(`spend#${userId}#${day}`)) ?? empty();
    await store.putTemp(`spend#${userId}#${day}`, bump(mine), KEEP_SEC);
    const all = (await store.getTemp<AllDay>(`spend#all#${day}`)) ?? { ...empty(), users: {} };
    const next = bump(all);
    await store.putTemp(`spend#all#${day}`, { ...next, users: { ...all.users, [userId]: add(all.users[userId], spend.tokens, kop) } }, KEEP_SEC);
    const cmd: SpendCommand = {
      ts: new Date(now).toISOString(),
      ...(info.charged != null && { charged: info.charged }),
      src,
      ...(info.path && { path: info.path }),
      calls: info.calls ?? 0,
      tokens: spend.tokens,
      kop,
      sttSec: Math.round(sttSec * 10) / 10,
      text: (info.text ?? '').slice(0, 200),
      result: info.result ?? '',
      ...(info.id && { id: info.id }),
    };
    const recent = (await store.getTemp<SpendCommand[]>(`spendlog#${userId}`)) ?? [];
    await store.putTemp(`spendlog#${userId}`, [cmd, ...recent].slice(0, RECENT), RECENT_KEEP_SEC);
  } catch {
    console.warn('Расход не записан');
  }
}

const daysBack = (n: number, now = Date.now()) => Array.from({ length: n }, (_, i) => mskDayOf(now - (n - 1 - i) * 86400_000));

/** Дни подряд (старые первыми), пустые — нулями */
export async function readDays<T extends DayStat>(store: Store, who: string, days: number): Promise<Array<{ day: string } & T>> {
  const list = daysBack(days);
  const rows = await Promise.all(list.map((d) => store.getTemp<T>(`spend#${who}#${d}`)));
  return list.map((day, i) => ({ day, ...((rows[i] ?? empty()) as T) }));
}

const Days = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });

export function registerSpend(app: FastifyInstance, store: Store) {
  /** Мои расходы по дням: команды, токены, копейки, секунды распознавания на сервере, по источникам */
  app.get('/stats/spend', async (req) => {
    const user = await requireUser(req, store);
    const { days } = Days.parse(req.query);
    const recent = (await store.getTemp<SpendCommand[]>(`spendlog#${user.id}`)) ?? [];
    return { days: await readDays(store, user.id, days), recent };
  });
}

/** Отметить оценку команды в списке последних (экран «Расходы» показывает её у строки) */
export async function rateRecent(store: Store, userId: string, id: string, rating: 'up' | 'down') {
  const recent = (await store.getTemp<SpendCommand[]>(`spendlog#${userId}`)) ?? [];
  if (!recent.some((c) => c.id === id)) return;
  await store.putTemp(`spendlog#${userId}`, recent.map((c) => (c.id === id ? { ...c, rating } : c)), RECENT_KEEP_SEC);
}
