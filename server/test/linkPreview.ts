/** Карточки ссылок: разбор Open Graph и запрет ходить во внутреннюю сеть (сеть подменена) */
import assert from 'node:assert/strict';
import { isPublicAddress, linkPreview, loadPreview, parsePreview, publicUrl, type Net, type Page } from '../src/linkPreview.js';
import { MemoryStore } from '../src/store/memory.js';

for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', 'мусор']) assert.equal(isPublicAddress(ip), false, ip);
for (const ip of ['8.8.8.8', '77.88.55.88', '2a02:6b8::2:242']) assert.equal(isPublicAddress(ip), true, ip);

for (const u of ['ftp://shop.ru/a', 'file:///etc/passwd', 'https://user:pw@shop.ru/', 'https://shop.ru:8443/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://localhost/', 'http://db.internal/', 'https://shop.ru/' + 'a'.repeat(2100), 'не адрес']) assert.equal(publicUrl(u), null, u);
assert.equal(publicUrl('https://shop.ru/a?v=1#top')?.href, 'https://shop.ru/a?v=1');

const base = new URL('https://shop.ru/item');
assert.deepEqual(parsePreview(`<html><head><title>Запасной</title><meta property="og:title" content="Наушники &quot;XM5&quot; &#8212; купить"><meta content='Чёрные,\n с чехлом' property='og:description'><meta property="og:image" content="/i/1.jpg"></head>`, base),
  { title: 'Наушники "XM5" — купить', description: 'Чёрные, с чехлом', image: 'https://shop.ru/i/1.jpg' });
assert.deepEqual(parsePreview('<title>Плед</title>', base), { title: 'Плед', description: '', image: null });
assert.equal(parsePreview('<p>пусто</p>', base), null);
assert.equal(parsePreview('<title>А</title><meta property="og:image" content="http://10.0.0.1/x.png">', base)?.image, null, 'картинка из внутренней сети');
assert.equal(parsePreview('<title>А</title><meta property="og:image" content="javascript:alert(1)">', base)?.image, null);
assert.equal(parsePreview(`<title>${'я'.repeat(300)}</title>`, base)?.title.length, 140);

const html = (s: string): Page => ({ status: 200, type: 'text/html; charset=utf-8', body: Buffer.from(s) });
const to = (location: string): Page => ({ status: 302, location, type: '', body: Buffer.alloc(0) });
function net(pages: Record<string, Page>, dns: Record<string, string[]> = {}) {
  const seen: string[] = [];
  const n: Net = {
    resolve: async (host) => (dns[host] ?? ['77.88.55.88']).map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    get: async (url, addr) => { seen.push(`${url.href} ${addr.address}`); const p = pages[url.href]; if (!p) throw new Error('нет страницы'); return p; },
  };
  return { n, seen };
}
let t = net({ 'https://shop.ru/a': to('https://www.shop.ru/a'), 'https://www.shop.ru/a': html('<title>Плед</title>') });
assert.equal((await loadPreview('https://shop.ru/a', t.n))?.title, 'Плед', 'переход проверен и выполнен');
t = net({ 'https://shop.ru/a': to('http://169.254.169.254/latest/meta-data') });
assert.equal(await loadPreview('https://shop.ru/a', t.n), null, 'переход на внутренний адрес');
assert.equal(t.seen.length, 1);
t = net({ 'https://shop.ru/a': to('https://evil.ru/') }, { 'evil.ru': ['10.0.0.5'] });
assert.equal(await loadPreview('https://shop.ru/a', t.n), null, 'имя ведёт во внутреннюю сеть');
assert.equal(t.seen.length, 1);
t = net({}, { 'shop.ru': ['77.88.55.88', '127.0.0.1'] });
assert.equal(await loadPreview('https://shop.ru/a', t.n), null, 'хотя бы один закрытый адрес');
assert.equal(t.seen.length, 0);
t = net({ 'https://shop.ru/a': to('https://shop.ru/a') });
assert.equal(await loadPreview('https://shop.ru/a', t.n), null, 'переходы по кругу');
assert.equal(t.seen.length, 4);
t = net({ 'https://shop.ru/a': { status: 200, type: 'text/html; charset=windows-1251', body: Buffer.concat([Buffer.from('<title>'), Buffer.from([0xcf, 0xeb, 0xe5, 0xe4]), Buffer.from('</title>')]) } });
assert.equal((await loadPreview('https://shop.ru/a', t.n))?.title, 'Плед', 'кодировка windows-1251');

const store = new MemoryStore();
t = net({ 'https://shop.ru/a': html('<title>Плед</title>') });
let asked = 0;
const allow = async () => { asked++; return true; };
assert.equal((await linkPreview(store, 'https://shop.ru/a', allow, t.n))?.title, 'Плед');
assert.equal((await linkPreview(store, 'https://shop.ru/a#x', allow, t.n))?.title, 'Плед', 'повтор — из кэша');
assert.equal(await linkPreview(store, 'https://down.ru/', allow, t.n), null);
assert.equal(await linkPreview(store, 'https://down.ru/', allow, t.n), null, 'отказ тоже помним');
assert.equal(asked, 2);
assert.equal(await linkPreview(store, 'https://new.ru/', async () => false, t.n), null, 'лимит исчерпан');
assert.equal(t.seen.length, 2);
console.log('linkPreview: ok');
