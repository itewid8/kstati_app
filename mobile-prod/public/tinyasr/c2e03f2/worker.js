// TinyASR: classic worker
// Всё распознавание локальное: голос и текст не логируются, не сохраняются и не отправляются.
'use strict';

const CACHE = 'kstati-tinyasr-c2e03f2-v1';
const CHUNK = 80000;
const decoder = new TextDecoder();

let x = null;
let model = 0;
let initPromise = null;

// Память может вырасти при любом вызове wasm, поэтому view всегда берём заново.
const heap = () => new Uint8Array(x.memory.buffer);

function alloc(size) {
  const ptr = x.tinyasr_alloc(size) >>> 0;
  if (!ptr) throw new Error('alloc');
  return ptr;
}

// Выделяет буферы, передаёт указатели в fn и освобождает их в любом случае.
function withBuffers(sizes, fn) {
  const ptrs = [];
  try {
    for (const size of sizes) ptrs.push(alloc(size));
    return fn(...ptrs);
  } finally {
    ptrs.forEach((ptr, i) => x.tinyasr_dealloc(ptr, sizes[i]));
  }
}

const MODEL_FILE = 'en-ru-uk.tzf.gz';
const MODEL_BYTES = 33400935;
const PROGRESS_INTERVAL_MS = 5000;

async function readWithProgress(body) {
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  let percent = 0;
  let sentAt = Date.now();
  self.postMessage({ type: 'progress', percent });
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    // Если сервер уже распаковал файл, байтов будет больше — держим 100.
    const next = Math.min(100, Math.floor((size * 100) / MODEL_BYTES));
    const now = Date.now();
    if (next !== percent || now - sentAt >= PROGRESS_INTERVAL_MS) {
      percent = next;
      sentAt = now;
      self.postMessage({ type: 'progress', percent });
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function loadAsset(name, cacheOnly) {
  const url = new URL(name, self.location.href).href;
  try {
    const cache = await self.caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) {
      const cached = new Uint8Array(await hit.arrayBuffer());
      if (cached.length) return { url, bytes: cached, fresh: false };
    }
  } catch (_) {
    // Кэш необязателен.
  }

  // Без явного согласия в сеть не ходим.
  if (cacheOnly) throw new Error('consent');

  const res = await fetch(url, { credentials: 'omit', mode: 'same-origin' });
  if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
    throw new Error('asset');
  }
  const streamed = name.endsWith(MODEL_FILE) && res.body && typeof res.body.getReader === 'function';
  let bytes = streamed ? await readWithProgress(res.body) : new Uint8Array(await res.arrayBuffer());
  // Сервер мог уже распаковать файл, поэтому смотрим на magic, а не на расширение.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  // 0x3c — символ '<': вместо ассета пришла HTML-страница.
  if (!bytes.length || bytes[0] === 0x3c) throw new Error('asset');
  return { url, bytes, fresh: true };
}

async function saveAssets(assets) {
  try {
    const fresh = assets.filter((a) => a.fresh);
    if (!fresh.length) return;
    const cache = await self.caches.open(CACHE);
    for (const a of fresh) {
      await cache.put(a.url, new Response(a.bytes, {
        headers: { 'content-type': 'application/octet-stream' },
      }));
    }
  } catch (_) {
    // Нет места или доступа к кэшу: работаем без него.
  }
}

async function init(cacheOnly) {
  try {
    const assets = await Promise.all(
      ['tinyasr.wasm', 'en-ru-uk.tzf.gz', 'silero_vad.onnx.gz'].map((name) =>
        loadAsset(name, cacheOnly),
      ),
    );
    const [wasm, weights, vad] = assets.map((a) => a.bytes);
    const { instance } = await WebAssembly.instantiate(wasm.buffer, {
      env: { now: () => performance.now() / 1000 },
    });
    x = instance.exports;
    model = withBuffers([weights.length, vad.length, 256], (weightsPtr, vadPtr, errPtr) => {
      const mem = heap();
      mem.set(weights, weightsPtr);
      mem.set(vad, vadPtr);
      mem.fill(0, errPtr, errPtr + 256);
      return x.tinyasr_load(weightsPtr, weights.length, vadPtr, vad.length, errPtr, 256);
    });
    if (!model) throw new Error('load');
    await saveAssets(assets);
  } catch (e) {
    if (e && e.message === 'consent') {
      // Файла нет в кэше: клиент должен спросить. Остальные файлы не удаляем.
      self.postMessage({ type: 'consent' });
      throw e;
    }
    // Повреждённый кэш не должен ломать следующие запуски.
    try {
      await self.caches.delete(CACHE);
    } catch (_) {
      // Кэш необязателен.
    }
    throw e;
  }
}

function drain(file, parts) {
  let ptr;
  while ((ptr = x.tinyasr_file_next(file) >>> 0)) {
    const mem = heap();
    const end = mem.indexOf(0, ptr);
    if (end < 0) throw new Error('result');
    for (const w of JSON.parse(decoder.decode(mem.subarray(ptr, end)))) {
      const text = typeof w.text === 'string' ? w.text : '';
      if (!text) continue;
      const prev = parts.length ? parts[parts.length - 1] : '';
      if (prev && !w.join && !/\s$/.test(prev) && !/^\s/.test(text)) parts.push(' ');
      parts.push(text);
    }
  }
}

function recognize(pcm, lang) {
  if (!model || !(pcm instanceof Float32Array) || (lang !== 'ru' && lang !== 'en')) {
    throw new Error('input');
  }
  if (!pcm.length) return '';

  const pcmBytes = Math.min(pcm.length, CHUNK) * 4;
  return withBuffers([3, 512, pcmBytes], (langPtr, errPtr, pcmPtr) => {
    const mem = heap();
    mem.set([lang.charCodeAt(0), lang.charCodeAt(1), 0], langPtr);
    mem.fill(0, errPtr, errPtr + 512);
    const file = x.tinyasr_file_new(model, langPtr, 4, errPtr, 512);
    if (!file) throw new Error('file');
    try {
      const parts = [];
      for (let i = 0; i < pcm.length; i += CHUNK) {
        const chunk = pcm.subarray(i, i + CHUNK);
        // Копируем байтами: не зависим от выравнивания указателя.
        heap().set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), pcmPtr);
        x.tinyasr_file_push(file, pcmPtr, chunk.length);
        drain(file, parts);
      }
      x.tinyasr_file_finish(file);
      drain(file, parts);
      return parts.join('').trim();
    } finally {
      x.tinyasr_file_free(file);
    }
  });
}

// Живой предпросмотр: отдельная потоковая сессия, финальный run от неё не зависит.
let live = null;

function freeLive() {
  const s = live;
  live = null;
  if (!s) return;
  try {
    if (s.session) x.tinyasr_session_free(s.session);
  } catch (_) {
    // Сессия уже непригодна.
  }
  try {
    x.tinyasr_dealloc(s.langPtr, 3);
  } catch (_) {
    // Предпросмотр не должен ломать воркер.
  }
}

function beginLive(id, lang) {
  freeLive();
  if (!model || (lang !== 'ru' && lang !== 'en')) throw new Error('input');
  // Строка языка живёт столько же, сколько сессия.
  const langPtr = alloc(3);
  live = { id, session: 0, langPtr, committed: [], interim: [], text: '' };
  heap().set([lang.charCodeAt(0), lang.charCodeAt(1), 0], langPtr);
  live.session = withBuffers([512], (errPtr) => {
    heap().fill(0, errPtr, errPtr + 512);
    return x.tinyasr_session_new(model, langPtr, x.tinyasr_clock(), 1, 0, errPtr, 512);
  });
  if (!live.session) throw new Error('session');
}

function applyLiveEvents(s, events) {
  const list = (words) => (Array.isArray(words) ? words : []);
  for (const e of events) {
    const kind = e && e.type;
    if (kind === 'commit') {
      s.committed = s.committed.concat(list(e.words));
      s.interim = [];
    } else if (kind === 'replace') {
      s.committed = list(e.words);
      s.interim = [];
    } else if (kind === 'partial') {
      s.interim = [...list(e.open), ...list(e.tail)];
    }
  }
}

// Пробелы расставляются так же, как в drain.
function liveText(s) {
  let out = '';
  for (const w of [...s.committed, ...s.interim]) {
    const text = w && typeof w.text === 'string' ? w.text : '';
    if (!text) continue;
    if (out && !w.join && !/\s$/.test(out) && !/^\s/.test(text)) out += ' ';
    out += text;
  }
  return out.trim();
}

function pushLive(s, pcm) {
  if (!(pcm instanceof Float32Array)) throw new Error('input');
  if (!pcm.length) return;
  withBuffers([Math.min(pcm.length, CHUNK) * 4], (pcmPtr) => {
    for (let i = 0; i < pcm.length; i += CHUNK) {
      const chunk = pcm.subarray(i, i + CHUNK);
      heap().set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), pcmPtr);
      const ptr = x.tinyasr_session_push(s.session, pcmPtr, chunk.length) >>> 0;
      if (!ptr) continue;
      const mem = heap();
      const end = mem.indexOf(0, ptr);
      if (end < 0) throw new Error('result');
      if (end > ptr) applyLiveEvents(s, JSON.parse(decoder.decode(mem.subarray(ptr, end))));
    }
  });
  const text = liveText(s);
  if (text !== s.text) {
    s.text = text;
    self.postMessage({ type: 'partial', id: s.id, text });
  }
}

// Возвращает true, если сообщение относится к предпросмотру. Никогда не бросает.
function handleLive(data) {
  const type = data && data.type;
  if (type !== 'begin' && type !== 'chunk' && type !== 'end') return false;
  try {
    if (type === 'begin') beginLive(data.id, data.lang);
    else if (live && live.id === data.id) {
      if (type === 'chunk') pushLive(live, data.pcm);
      else freeLive();
    }
  } catch (_) {
    // Без предпросмотра финальное распознавание работает как обычно.
    freeLive();
  }
  return true;
}

self.onmessage = async ({ data }) => {
  if (handleLive(data)) return;
  const id = data && data.id;
  try {
    if (data.type === 'init') {
      if (!initPromise) initPromise = init(data.cacheOnly === true);
      await initPromise;
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'run') {
      self.postMessage({ type: 'text', id, text: recognize(data.pcm, data.lang) });
    } else {
      throw new Error('type');
    }
  } catch (_) {
    self.postMessage({ type: 'error', id });
  }
};
