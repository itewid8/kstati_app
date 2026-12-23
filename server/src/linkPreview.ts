/**
 * Карточка ссылки в «Хочу»: заголовок, подпись и картинка страницы из Open Graph.
 * Адрес прислал человек, поэтому сервер ходит только на публичные адреса (рекомендации OWASP по SSRF):
 * имя узла разрешаем сами, проверяем каждый полученный IP и соединяемся ровно с проверенным, переходы
 * проверяем заново, время и объём ответа ограничены. Свои данные и куки сайту не передаём, разметку не выполняем.
 * Сам адрес в журнал и в ключ кэша не попадает (в ключе — его SHA-256). Нет данных — null, в приложении останется домен.
 */
import { createHash } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { Store } from './store/index.js';

export type LinkPreview = { title: string; description: string; image: string | null };
export type Address = { address: string; family: number };
export type Page = { status: number; location?: string; type: string; body: Buffer };
export type Net = { resolve: (host: string) => Promise<Address[]>; get: (url: URL, to: Address, timeoutMs: number) => Promise<Page> };

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;
const KEEP_SEC = 7 * 24 * 3600;
/** Сайт не ответил или запретил: повторим через час */
const RETRY_SEC = 3600;

const v4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) v4.addSubnet(net, bits, 'ipv4');
/** Из IPv6 публичны только 2000::/3, а внутри них закрыты туннели и адреса для примеров */
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const v6 = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) v6.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !v4.check(ip, 'ipv4');
  return family === 6 && global6.check(ip, 'ipv6') && !v6.check(ip, 'ipv6');
}

/** Адрес, по которому можно идти: http(s), обычный порт, без логина и не IP вместо имени */
export function publicUrl(raw: string, base?: URL): URL | null {
  if (raw.length > 2048 || !URL.canParse(raw, base)) return null;
  const url = new URL(raw, base);
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.port || url.username || url.password) return null;
  const host = url.hostname;
  if (host.startsWith('[') || isIP(host) || !host.includes('.') || /\.(?:local|localhost|internal|lan|home|test|invalid)\.?$/.test(host)) return null;
  url.hash = '';
  return url;
}

const live: Net = {
  resolve: (host) => dnsLookup(host, { all: true }),
  get: (url, to, timeoutMs) => new Promise((done, fail) => {
    const secure = url.protocol === 'https:';
    const req = (secure ? httpsRequest : httpRequest)(url, {
      // Соединяемся с уже проверенным адресом: второй раз имя не разрешаем, подменить ответ DNS нельзя
      lookup: (_host, options, cb) => (options.all ? cb(null, [to]) : cb(null, to.address, to.family)),
      agent: false,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)', accept: 'text/html', 'accept-encoding': 'identity', 'accept-language': 'ru' },
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () => done({ status: res.statusCode ?? 0, location: res.headers.location, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks).subarray(0, MAX_BYTES) });
      const page = (res.statusCode ?? 0) === 200 && /^text\/html|xhtml/i.test(String(res.headers['content-type'] ?? ''));
      if (!page) { finish(); req.destroy(); return; }
      res.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        // Описание страницы в её начале — остальное не читаем
        if (size >= MAX_BYTES) { finish(); req.destroy(); }
      });
      res.on('end', finish);
      res.on('error', fail);
    });
    const timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('error', fail);
    req.end();
  }),
};

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, code: string) => {
  if (!code.startsWith('#')) return NAMED[code.toLowerCase()] ?? all;
  const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
});
const clean = (s: string, max: number) => {
  // Управляющие знаки и знаки направления письма в карточке не нужны
  const text = decode(s).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-z:-]{1,40})\s{0,9}=\s{0,9}(?:"([^"]*)"|'([^']*)')/gi)) out[m[1]!.toLowerCase()] ??= m[2] ?? m[3] ?? '';
  return out;
}

/** Данные страницы из её HTML. Нет заголовка — null */
export function parsePreview(html: string, page: URL): LinkPreview | null {
  const meta: Record<string, string> = {};
  for (const m of html.matchAll(/<meta\s[^>]{1,4000}>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? '').toLowerCase();
    if (key && a.content) meta[key] ??= a.content;
  }
  const open = html.search(/<title[\s>]/i);
  const from = open < 0 ? -1 : html.indexOf('>', open) + 1;
  const to = from > 0 ? html.indexOf('<', from) : -1;
  const title = clean(meta['og:title'] ?? meta['twitter:title'] ?? (to > 0 ? html.slice(from, to) : ''), 140);
  if (!title) return null;
  const picture = meta['og:image:secure_url'] ?? meta['og:image'] ?? meta['twitter:image'];
  const image = picture ? publicUrl(decode(picture.trim()), page) : null;
  return { title, description: clean(meta['og:description'] ?? meta.description ?? '', 200), image: image?.protocol === 'https:' ? image.href : null };
}

function text(page: Page): string {
  const head = page.body.subarray(0, 2048).toString('latin1');
  const charset = /charset=["']?([\w-]{1,30})/i.exec(page.type)?.[1] ?? /charset=["']?([\w-]{1,30})/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(page.body);
  } catch {
    return page.body.toString('utf8');
  }
}

export async function loadPreview(raw: string, net: Net = live): Promise<LinkPreview | null> {
  const until = Date.now() + TIMEOUT_MS;
  let url = publicUrl(raw);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
    const found = await net.resolve(url.hostname);
    if (!found.length || !found.every((a) => isPublicAddress(a.address))) return null;
    const left = until - Date.now();
    if (left <= 0) return null;
    const page = await net.get(url, found[0]!, left);
    if (page.status >= 300 && page.status < 400 && page.location) {
      url = publicUrl(page.location, url);
      continue;
    }
    return page.status === 200 && /html/i.test(page.type) ? parsePreview(text(page), url) : null;
  }
  return null;
}

const cacheKey = (url: URL) => `link#${createHash('sha256').update(url.href).digest('hex')}`;

/** Карточка из кэша или с сайта. allow — можно ли сходить на сайт (дневной лимит), спрашиваем только при промахе кэша */
export async function linkPreview(store: Store, raw: string, allow: () => Promise<boolean>, net: Net = live): Promise<LinkPreview | null> {
  const url = publicUrl(raw);
  if (!url) return null;
  const key = cacheKey(url);
  const cached = await store.getTemp<{ preview: LinkPreview | null }>(key).catch(() => null);
  if (cached) return cached.preview;
  if (!(await allow())) return null;
  const preview = await loadPreview(url.href, net).catch(() => null);
  await store.putTemp(key, { preview }, preview ? KEEP_SEC : RETRY_SEC).catch(() => {});
  return preview;
}
