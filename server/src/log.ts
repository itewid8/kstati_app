/**
 * Журнал запросов: одна строка JSON на запрос, файл на месяц — logs/voice-2026-09.jsonl.
 * В разработке хранит фразу, ответ модели, итог разбора, время и расход токенов — для анализа (npm run stats).
 * В локальном журнале личные фразы пользователей: не коммитить и не пересылать.
 * В production и в stdout пишутся только обезличенные метрики — см. logMetrics.
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { config, priceOf } from './config.js';
import type { ParseResult } from './types.js';
import type { Usage } from './yandex.js';

export type LogEntry = {
  ts: string;
  /** Кто разобрал фразу: rules — правила, tuned — своя модель, fallback — облачная после своей, compact/full — облачная */
  path?: string;
  /** practice — карточка «Обучения» (src/practice.ts): разбор вхолостую */
  source: 'voice' | 'text' | 'device' | 'eval' | 'practice';
  model: string;
  /** Кто говорил (id аккаунта) */
  userId?: string;
  /** Версия приложения из заголовка x-kstati-app */
  app?: string;
  /** Язык распознавания, если не русский по умолчанию (S7) */
  lang?: string;
  /** Длительность записи, с; размер файла, байт */
  audioSec?: number | null;
  audioBytes?: number;
  transcript: string;
  result?: ParseResult['type'];
  /** Полный результат — чтобы разбирать ошибки */
  detail?: ParseResult;
  /** Сырой ответ модели */
  raw?: string;
  attempts?: number;
  tokens?: Usage;
  /** Оценка стоимости LLM, ₽ */
  costRub?: number;
  /** Размер контекста: сколько записей ушло в запрос */
  ctx?: { tasks: number; watch: number; wishes: number; people: number };
  sttMs?: number;
  llmMs?: number;
  error?: string;
  /** Для прогонов eval: прошла ли проверка */
  pass?: boolean;
};

export const costOf = (tokens: Usage, model: string) => {
  const p = priceOf(model);
  const cached = Math.min(tokens.cached ?? 0, tokens.input);
  const rub = ((tokens.input - cached) * p.input + cached * p.cached + tokens.output * p.output) / 1000;
  return Math.round(rub * 10000) / 10000;
};

/** Только конечные числа: всё остальное в метрики не попадает */
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/**
 * Безопасные метрики для production: явный белый список.
 * Не разворачивать здесь entry через spread — новые поля LogEntry не должны попадать в журнал сами.
 */
export function logMetrics(entry: LogEntry) {
  return {
    ts: entry.ts,
    source: entry.source,
    result: entry.result,
    tokens: entry.tokens && {
      input: num(entry.tokens.input),
      output: num(entry.tokens.output),
      cached: num(entry.tokens.cached),
    },
    costRub: num(entry.costRub),
    audioSec: num(entry.audioSec),
    audioBytes: num(entry.audioBytes),
    sttMs: num(entry.sttMs),
    llmMs: num(entry.llmMs),
    /** Только признак: текст ошибки может содержать личные данные */
    hasError: entry.error != null,
  };
}

let ready: Promise<unknown> | null = null;

export async function writeLog(e: Omit<LogEntry, 'ts' | 'model' | 'costRub'> & { model?: string }) {
  const model = e.model ?? config.model;
  const entry: LogEntry = { ts: new Date().toISOString(), ...e, model, ...(e.tokens && { costRub: costOf(e.tokens, model) }) };
  const metricsOnly = config.isProd || config.logDir === 'stdout';
  try {
    const record = metricsOnly ? logMetrics(entry) : entry;
    // В облаке файлы контейнера живут недолго — пишем в stdout, оттуда журнал забирает Cloud Logging
    if (config.logDir === 'stdout') {
      console.log(JSON.stringify({ kind: 'voice-log', ...record }));
      return;
    }
    ready ??= mkdir(config.logDir, { recursive: true });
    await ready;
    await appendFile(join(config.logDir, `voice-${entry.ts.slice(0, 7)}.jsonl`), JSON.stringify(record) + '\n');
  } catch (err) {
    // Журнал не должен ронять запрос
    if (metricsOnly) console.error('Журнал не записан');
    else console.error('Журнал не записан:', (err as Error).message);
  }
}
