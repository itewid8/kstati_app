/* «Кстати»: офлайн-оболочка веб-версии. Публикуется как /kstati-sw.js; чистый JS без импортов.
 * Кэшируем только публичный "/" (без cookies) и перечисленные в нём локальные JS/шрифты. API и личные данные — никогда. */
const PREFIX = 'kstati-shell-';
const CACHE = PREFIX + 'v1';
const SHELL = '/';
const REFRESH_MS = 5 * 60 * 1000;
const STATIC_RE = /^\/(?:_expo\/static\/js\/web\/[\w.-]+(?:\/[\w.-]+)*\.js|_expo\/static\/css\/EnrichedText-[0-9a-f]{32}\.css|fonts\/[\w.-]+(?:\/[\w.-]+)*\.woff2)$/;
// Динамические чанки редактора из текста основного скрипта: только строковые литералы, без query.
const DYN_RE = /["'`](\/_expo\/static\/js\/web\/(?:NoteContainer|index)-[0-9a-f]{32}\.js)(?=["'`])/g;
const MIME = { js: /^(?:text|application)\/(?:x-)?javascript\b/i, css: /^text\/css\b/i, woff2: /^(?:font\/woff2|application\/(?:font-woff2|octet-stream))\b/i };
const REFS_HEADER = 'X-Kstati-Refs';
const PRIVATE_RE = /^\/(?:api|auth|oauth|logout|ops|sync|me|admin|_expo|assets|fonts|\.well-known)(?:\/|$)/i;

let running = null;
let last = 0;

const isStatic = (p) => STATIC_RE.test(p) && !/\/\.\.?(?:\/|$)/.test(p);
const isAppRoute = (p) => !PRIVATE_RE.test(p) && !/\.[a-z0-9]+$/i.test(p);
const fromCache = (path) => caches.open(CACHE).then((c) => c.match(path)).then((r) => r || Response.error());

/** Обязательные ресурсы оболочки или null, если html не похож на сборку Expo. */
function refsOf(html) {
  if (!/\sid="root"/.test(html)) return null;
  const js = [...html.matchAll(/<script\b[^>]*?\ssrc="(\/_expo\/static\/js\/web\/[^"]*)"/g)].map((m) => m[1]);
  const fonts = [];
  const css = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
    const href = /\shref="(\/fonts\/[^"]*)"/.exec(tag);
    if (href && /\srel="preload"/.test(tag)) fonts.push(href[1]);
    const style = /\shref="(\/_expo\/static\/css\/EnrichedText-[^"]*)"/.exec(tag);
    if (style && /\srel="stylesheet"/.test(tag)) css.push(style[1]);
  }
  const refs = [...new Set([...js, ...css, ...fonts])];
  return js.length && refs.every(isStatic) ? refs : null;
}

async function get(url, cache) {
  const res = await fetch(url, { credentials: 'omit', cache, redirect: 'error' });
  if (res.status !== 200 || res.type !== 'basic' || res.redirected) throw new Error('kstati-sw: ' + url);
  return res;
}

/** Статика с проверкой MIME: 200 text/html вместо файла — ошибка. */
async function getStatic(url) {
  const res = await get(url, 'no-cache');
  const type = MIME[url.slice(url.lastIndexOf('.') + 1)];
  if (!type || !type.test(res.headers.get('content-type') || '')) throw new Error('kstati-sw: bad type ' + url);
  return res;
}

/** Обновляет кэш, только если сохранены все ресурсы; html пишется последним. */
async function update() {
  const res = await get(SHELL, 'reload');
  if (!/^text\/html\b/i.test(res.headers.get('content-type') || '')) throw new Error('kstati-sw: not html');
  const html = await res.text();
  const refs = refsOf(html);
  if (!refs || !refs.some((u) => u.endsWith('.css'))) throw new Error('kstati-sw: bad shell');
  const cache = await caches.open(CACHE);
  const old = await cache.match(SHELL);
  const oldHtml = old ? await old.text() : '';
  // Без заголовка — запись старого воркера без css/чанков: перезаполняем.
  if (old && oldHtml === html && old.headers.has(REFS_HEADER)) return;
  const save = async (u) => {
    const r = await getStatic(u);
    const text = u.endsWith('.js') ? await r.clone().text() : '';
    await cache.put(u, r);
    return text;
  };
  const texts = await Promise.all(refs.map(save));
  const dyn = [...new Set([...texts.join('\n').matchAll(DYN_RE)].map((m) => m[1]))].filter((u) => !refs.includes(u));
  await Promise.all(dyn.map(save));
  const all = [...refs, ...dyn];
  await cache.put(SHELL, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', [REFS_HEADER]: all.join(' ') } }));
  // Оставляем ресурсы текущей и предыдущей версии (вместе с её динамическими чанками): у открытых вкладок могут быть старые ссылки.
  const prev = old ? (old.headers.get(REFS_HEADER) || '').split(' ').filter(isStatic) : [];
  const keep = new Set([SHELL, ...all, ...prev, ...(refsOf(oldHtml) || [])]);
  for (const req of await cache.keys()) if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
}

function refresh() {
  if (!running) {
    running = update().finally(() => {
      running = null;
      last = Date.now();
    });
  }
  return running;
}

self.addEventListener('install', (e) => {
  e.waitUntil(refresh().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('authorization')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (!isAppRoute(url.pathname)) return;
    e.respondWith(
      fetch(req).then(
        (res) => {
          if (res.ok && !running && Date.now() - last > REFRESH_MS) e.waitUntil(refresh().catch(() => {}));
          return res;
        },
        () => fromCache(SHELL),
      ),
    );
    return;
  }
  if (url.search || !isStatic(url.pathname)) return;
  e.respondWith(fetch(req).catch(() => fromCache(url.pathname)));
});
