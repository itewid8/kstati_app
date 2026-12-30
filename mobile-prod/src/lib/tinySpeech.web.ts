// TinyASR: browser. Звук и текст не логируются и не сохраняются (ORG-003).
import { useSyncExternalStore } from 'react';

import { captureTiny } from './tinyStream.web';

const WORKER_URL = '/tinyasr/c2e03f2/worker.js';
const STORAGE_KEY = 'kstati.tinyasr';
const SAMPLE_RATE = 16000;
// Пока модель качается, отсчёт идёт заново с каждым сообщением о прогрессе.
const INIT_TIMEOUT_MS = 120_000;
const DECODE_TIMEOUT_MS = 30_000;
const RUN_TIMEOUT_MS = 60_000;
// Больше обычной записи, чтобы прогретый worker дождался её окончания.
const IDLE_MS = 300_000;
// Сколько звука превью храним, пока движок не готов.
const PREVIEW_QUEUE_SAMPLES = SAMPLE_RATE * 30;
const REQUIRED_APIS = [
  'MediaRecorder',
  'Worker',
  'WebAssembly',
  'OfflineAudioContext',
  'DecompressionStream',
];

type Lang = 'ru' | 'en';
type Timer = ReturnType<typeof setTimeout>;
type Reply =
  | { type: 'ready' }
  | { type: 'progress'; percent: number }
  | { type: 'text'; id: number; text: string }
  | { type: 'partial'; id: number; text: string }
  | { type: 'error' };

interface Job {
  resolve: (text: string) => void;
  reject: (error: Error) => void;
  timer: Timer;
}

interface Engine {
  worker: Worker;
  ready: Promise<void>;
  jobs: Map<number, Job>;
  busyUntil: number;
  close: (error: Error) => void;
}

interface Preview {
  id: number;
  engine: Engine | null;
  begun: boolean;
  stopped: boolean;
  queue: Float32Array[];
  queuedSamples: number;
  release: () => void;
}

function readFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // Включено по умолчанию, отключается только ранее установленным "0" (для тестов).
    return window.localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    // Хранилище недоступно: включено.
    return true;
  }
}

// Читаем один раз при загрузке модуля. URL намеренно не учитывается:
// переход по чужой ссылке не должен менять обработку аудио.
const available = readFlag() && REQUIRED_APIS.every((name) => name in window);

let engine: Engine | null = null;
let idleTimer: Timer | undefined;
let activeCalls = 0;
let nextId = 1;
let activePreview: Preview | null = null;
let previewText = '';
let loadProgress: number | null = null;
const previewListeners = new Set<() => void>();

function setLoadProgress(percent: number | null): void {
  if (loadProgress === percent) return;
  loadProgress = percent;
  previewListeners.forEach((listener) => listener());
}

function toLang(lang: string): Lang | null {
  if (lang === 'ru-RU') return 'ru';
  if (lang === 'en-US') return 'en';
  return null;
}

function getEngine(): Engine {
  if (engine) return engine;

  const worker = new Worker(WORKER_URL);
  const jobs = new Map<number, Job>();
  let markReady: () => void = () => undefined;
  let failReady: (error: Error) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    markReady = resolve;
    failReady = reject;
  });
  // Прогрев никто не ждёт, поэтому гасим unhandled rejection.
  ready.catch(() => undefined);

  const close = (error: Error) => {
    if (engine === created) {
      engine = null;
      setLoadProgress(null);
    }
    clearTimeout(initTimer);
    worker.terminate();
    failReady(error);
    jobs.forEach((job) => {
      clearTimeout(job.timer);
      job.reject(error);
    });
    jobs.clear();
    if (activePreview?.engine === created) stopPreview(activePreview);
  };
  const created: Engine = { worker, ready, jobs, busyUntil: 0, close };
  const startInitTimer = (): Timer =>
    setTimeout(() => close(new Error('TinyASR: init timeout')), INIT_TIMEOUT_MS);
  let initTimer = startInitTimer();

  worker.onmessage = (event: MessageEvent<Reply>) => {
    const reply = event.data;
    if (reply.type === 'ready') {
      clearTimeout(initTimer);
      if (engine === created) setLoadProgress(null);
      markReady();
    } else if (reply.type === 'progress') {
      if (engine !== created) return;
      clearTimeout(initTimer);
      initTimer = startInitTimer();
      setLoadProgress(reply.percent);
    } else if (reply.type === 'text') {
      const job = jobs.get(reply.id);
      if (!job) return;
      jobs.delete(reply.id);
      clearTimeout(job.timer);
      job.resolve(reply.text.trim());
    } else if (reply.type === 'partial') {
      if (activePreview?.id !== reply.id) return;
      // До первого слова (пробелы, пунктуация) превью остаётся пустым.
      const text = reply.text.trim();
      setPreviewText(/[0-9a-zа-яё]/i.test(text) ? text : '');
    } else if (reply.type === 'error') {
      close(new Error('TinyASR: worker error'));
    }
  };
  worker.onerror = (event) => {
    event.preventDefault();
    close(new Error('TinyASR: worker failed'));
  };
  worker.onmessageerror = () => close(new Error('TinyASR: bad worker message'));

  engine = created;
  worker.postMessage({ type: 'init' });
  return created;
}

function scheduleIdle(): void {
  clearTimeout(idleTimer);
  if (activeCalls > 0) return;
  idleTimer = setTimeout(() => engine?.close(new Error('TinyASR: idle')), IDLE_MS);
}

async function decode(uri: string): Promise<ArrayBuffer> {
  if (!/^(blob|data):/i.test(uri)) throw new Error('TinyASR: local audio expected');
  const response = await fetch(uri);
  if (!response.ok) throw new Error('TinyASR: audio unavailable');
  // decodeAudioData сам приводит звук к частоте контекста.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await response.arrayBuffer());
  const buffer = new ArrayBuffer(audio.length * Float32Array.BYTES_PER_ELEMENT);
  const pcm = new Float32Array(buffer);
  for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < pcm.length; i += 1) pcm[i] += samples[i] / audio.numberOfChannels;
  }
  for (let i = 0; i < pcm.length; i += 1) pcm[i] = Math.max(-1, Math.min(1, pcm[i]));
  return buffer;
}

function decodeWithTimeout(uri: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('TinyASR: decode timeout')),
      DECODE_TIMEOUT_MS,
    );
    decode(uri)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

function run(target: Engine, buffer: ArrayBuffer, lang: Lang): Promise<string> {
  return new Promise((resolve, reject) => {
    if (engine !== target) {
      reject(new Error('TinyASR: worker closed'));
      return;
    }
    const pcm = new Float32Array(buffer);
    const id = nextId;
    nextId += 1;
    // Срок учитывает длину записи и уже стоящие в очереди задания.
    const now = Date.now();
    const audioMs = (pcm.length / SAMPLE_RATE) * 1000;
    target.busyUntil = Math.max(now, target.busyUntil) + RUN_TIMEOUT_MS + audioMs * 4;
    const timer = setTimeout(
      () => target.close(new Error('TinyASR: run timeout')),
      target.busyUntil - now,
    );
    target.jobs.set(id, {
      resolve: (text) => {
        if (target.jobs.size === 0) target.busyUntil = 0;
        resolve(text);
      },
      reject,
      timer,
    });
    try {
      target.worker.postMessage({ type: 'run', id, pcm, lang }, [buffer]);
    } catch {
      target.close(new Error('TinyASR: worker unavailable'));
    }
  });
}

function setPreviewText(text: string): void {
  if (previewText === text) return;
  previewText = text;
  previewListeners.forEach((listener) => listener());
}

function subscribePreview(listener: () => void): () => void {
  previewListeners.add(listener);
  return () => {
    previewListeners.delete(listener);
  };
}

function getPreviewText(): string {
  return previewText;
}

function stopPreview(preview: Preview): void {
  if (preview.stopped) return;
  preview.stopped = true;
  const wasActive = activePreview === preview;
  if (wasActive) activePreview = null;
  preview.queue = [];
  preview.queuedSamples = 0;
  try {
    preview.release();
  } catch {
    // Ошибка очистки захвата не должна мешать записи.
  }
  // Закрытому worker ничего не отправляем.
  if (preview.begun && preview.engine && preview.engine === engine) {
    try {
      preview.engine.worker.postMessage({ type: 'end', id: preview.id });
    } catch {
      // Финальное распознавание само обработает недоступный worker.
    }
  }
  preview.engine = null;
  activeCalls -= 1;
  scheduleIdle();
  if (wasActive) setPreviewText('');
}

function sendPreviewChunk(preview: Preview, chunk: Float32Array): void {
  if (preview.stopped || !preview.engine) return;
  try {
    // Копия гарантирует отдельный ArrayBuffer ровно с этим фрагментом.
    const buffer = new ArrayBuffer(chunk.length * Float32Array.BYTES_PER_ELEMENT);
    const pcm = new Float32Array(buffer);
    pcm.set(chunk);
    preview.engine.worker.postMessage({ type: 'chunk', id: preview.id, pcm }, [buffer]);
  } catch {
    stopPreview(preview);
  }
}

function pushPreviewChunk(preview: Preview, chunk: Float32Array): void {
  if (preview.stopped || chunk.length === 0) return;
  if (preview.begun) {
    sendPreviewChunk(preview, chunk);
    return;
  }
  preview.queue.push(chunk);
  preview.queuedSamples += chunk.length;
  // При переполнении оставляем самый свежий непрерывный звук.
  while (preview.queuedSamples > PREVIEW_QUEUE_SAMPLES) {
    const dropped = preview.queue.shift();
    if (!dropped) break;
    preview.queuedSamples -= dropped.length;
  }
}

function beginPreview(preview: Preview, lang: Lang): void {
  if (preview.stopped || !preview.engine) return;
  try {
    preview.engine.worker.postMessage({ type: 'begin', id: preview.id, lang });
  } catch {
    stopPreview(preview);
    return;
  }
  preview.begun = true;
  const pending = preview.queue;
  preview.queue = [];
  preview.queuedSamples = 0;
  pending.forEach((chunk) => sendPreviewChunk(preview, chunk));
}

// Живой предпросмотр. Его ошибки не влияют на запись и финальный текст.
export function startTinyPreview(recorder: unknown, lang: string): () => void {
  if (activePreview) stopPreview(activePreview);
  const target = toLang(lang);
  if (!available || !target) return () => undefined;

  const preview: Preview = {
    id: nextId,
    engine: null,
    begun: false,
    stopped: false,
    queue: [],
    queuedSamples: 0,
    release: () => undefined,
  };
  nextId += 1;
  activePreview = preview;
  // Пока превью активно, движок не выключается по простою.
  activeCalls += 1;
  clearTimeout(idleTimer);
  try {
    // Сначала захват, чтобы не потерять начало речи.
    preview.release = captureTiny(recorder, (pcm) => pushPreviewChunk(preview, pcm));
    const current = getEngine();
    preview.engine = current;
    current.ready.then(
      () => beginPreview(preview, target),
      () => stopPreview(preview),
    );
  } catch {
    stopPreview(preview);
  }
  return () => stopPreview(preview);
}

export function useTinyPreview(): string {
  return useSyncExternalStore(subscribePreview, getPreviewText, getPreviewText);
}

function getLoadProgress(): number | null {
  return loadProgress;
}

/** Процент загрузки модели; null, если загрузка не идёт */
export function useTinyProgress(): number | null {
  return useSyncExternalStore(subscribePreview, getLoadProgress, getLoadProgress);
}

// Обычный синхронный предикат, не хук React.
export function useTinySpeech(lang: string): boolean {
  return available && toLang(lang) !== null;
}

export function warmTinySpeech(): void {
  if (!available) return;
  try {
    getEngine();
    scheduleIdle();
  } catch {
    // transcribeTiny повторит запуск и вернёт ошибку вызывающему коду.
  }
}

export async function transcribeTiny(uri: string, lang: string): Promise<string> {
  const target = toLang(lang);
  if (!available || !target) throw new Error('TinyASR: unsupported');
  activeCalls += 1;
  clearTimeout(idleTimer);
  try {
    const current = getEngine();
    const [buffer] = await Promise.all([decodeWithTimeout(uri), current.ready]);
    if (buffer.byteLength === 0) return '';
    return await run(current, buffer, target);
  } finally {
    activeCalls -= 1;
    scheduleIdle();
  }
}
