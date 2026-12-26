/**
 * Сквозные тесты сервера без сети и без Яндекса: регистрация, вход, сброс пароля, группы и права,
 * синхронизация, хотелки, голос (распознавание и ИИ подменены), суточный лимит, удаление аккаунта.
 * Один сценарий гоняется дважды: на хранилище в памяти и на YdbStore против поддельного Document API.
 *   npm test
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { logMetrics } from '../src/log.js';
import { buildApp } from '../src/app.js';
import { config } from '../src/config.js';
import { normalize } from '../src/parse.js';
import { MemoryStore } from '../src/store/memory.js';
import type { Store } from '../src/store/types.js';
import { YdbStore } from '../src/store/ydb.js';
import { startFakeDocApi } from './fake-docapi.js';
import type { Context } from '../src/types.js';

config.voiceDailyLimit = 3;
// Сценарий много раз входит с одного адреса — лимит входа проверяется отдельно (test/pages.ts)
config.authPerMinute = 10_000;

// VK ID подменён: обмен кода и данные человека отвечают без сети, остальные запросы (Document API) идут как есть
config.vkClientId = 'test-vk';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url === 'https://id.vk.com/oauth2/auth') return Response.json({ access_token: 'vk-token', user_id: 777 });
  if (url === 'https://id.vk.com/oauth2/user_info') return Response.json({ user: { user_id: 777, first_name: 'Вика', sex: 1 } });
  return realFetch(input, init);
}) as typeof fetch;

/** Ответы «модели» для фраз: через настоящий normalize */
const CANNED: Record<string, Record<string, unknown>[]> = {
  'что я делаю на выходных': [{ intent: 'query_plans', scope: 'me', from: '2026-10-10', to: '2026-10-11', query: '' }],
  'удали баню в субботу': [{ intent: 'delete', target: ['t5'], query: 'баня' }],
  // Лимит тратят только удачные команды: эти три — дела, остальные фразы без ответа «модели» — «не понял»
  'купить хлеб': [{ intent: 'add', type: 'task', title: 'купить хлеб' }],
  'купить молоко': [{ intent: 'add', type: 'task', title: 'купить молоко' }],
  'купить сыр': [{ intent: 'add', type: 'task', title: 'купить сыр' }],
};

async function scenario(name: string, store: Store) {
  // Одна проверка для памяти и Document API. Параллельные операции основаны на одной версии.
  const stamp = '2026-12-21T12:00:00.000Z';
  const original = {
    type: 'task' as const, groupId: 'cas', id: 'cas1', title: 'Original', createdBy: 'qa', date: null,
    time: null, doneAt: null, createdAt: stamp, updatedAt: stamp,
  };
  const changed = { ...original, title: 'Changed' };
  assert.equal(await store.comparePutItem(original, null), true);
  assert.equal(await store.comparePutItem(original, null), false);
  assert.equal(await store.comparePutItem(changed, original), true);
  assert.equal(await store.comparePutItem(original, original), false);
  assert.equal(await store.compareDeleteItem(original), false);
  assert.equal((await store.getItem('cas', 'cas1'))?.title, 'Changed');
  assert.equal(await store.compareDeleteItem(changed), true);
  assert.equal(await store.getItem('cas', 'cas1'), null);

  const parsed: string[] = [];
  const sttLangs: (string | undefined)[] = [];
  let lastCtx: Context | null = null;
  const app = await buildApp({
    store,
    recognize: async (_ogg, lang) => {
      sttLangs.push(lang);
      return 'хочу наушники';
    },
    toOgg: async () => ({ ogg: Buffer.from('ogg'), seconds: 1.2 }),
    parse: async (text, ctx) => {
      lastCtx = ctx;
      parsed.push(
        `${text} | people=${ctx.people.map((p) => p.name).join(',')} | tasks=${ctx.existing.tasks.length} | wishes=${ctx.existing.wishes.length} | ideas=${ctx.existing.ideas?.length ?? 0} | topics=${(ctx.topics ?? []).map((t) => t.title).join(',')} | current=${ctx.currentTopicId ?? ''}`,
      );
      const canned = CANNED[text];
      return { result: canned ? normalize(canned as any, ctx, text) : { type: 'unknown' }, raw: '{}', usage: { input: 1, output: 1, total: 2 }, attempts: 1 };
    },
  });

  // Адрес клиента: блок v2 идёт со своего, чтобы не упереться в защиту от перебора (120 запросов в минуту)
  let ip = '127.0.0.1';
  const metrics = logMetrics({
    ts: stamp, source: 'voice', model: 'private-model', userId: 'private-id',
    transcript: 'private-text', raw: 'private-raw', error: 'private-error', app: 'private-app',
    tokens: { input: 2, output: 1, total: 3 }, costRub: 0.5,
  });
  assert.equal(JSON.stringify(metrics).includes('private-'), false);
  assert.equal(metrics.tokens?.input, 2);
  assert.equal(metrics.hasError, true);
  const health = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(health.json().notePhotos, true);
  assert.equal(health.headers['referrer-policy'], 'no-referrer');
  const noAuth = await app.inject({ method: 'GET', url: '/stats/spend' });
  assert.equal(noAuth.statusCode, 401);
  assert.equal(noAuth.headers['cache-control'], 'no-store');
  const invalid = await app.inject({ method: 'POST', url: '/sync', headers: { 'content-type': 'application/json' }, payload: '{' });
  assert.equal(invalid.statusCode, 400);

  const call = async (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
    const r = await app.inject({ method: method as any, url, payload: body as any, remoteAddress: ip, headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }) } });
    return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, headers: r.headers };
  };
  const ok = async (method: string, url: string, body?: unknown, token?: string, headers?: Record<string, string>) => {
    const r = await call(method, url, body, token, headers);
    assert.equal(r.status, 200, `${method} ${url} → ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  };
  const ops = async (token: string, ...list: unknown[]) => (await ok('POST', '/ops', { ops: list }, token)).results as any[];

  /* ---------- регистрация и вход ---------- */
  const reg = async (email: string, name: string, checkVerify = false) => {
    const { devCode } = await ok('POST', '/auth/email/code', { email, purpose: 'register' });
    assert.match(devCode, /^\d{6}$/);
    // Проверка кода на отдельном экране: неверный отклоняется, верный не гасится и годится для регистрации
    if (checkVerify) {
      const wrong = devCode === '000000' ? '000001' : '000000';
      assert.equal((await call('POST', '/auth/email/verify', { email, purpose: 'register', code: wrong })).json.error, 'code_wrong');
      await ok('POST', '/auth/email/verify', { email, purpose: 'register', code: devCode });
    }
    return ok('POST', '/auth/register', { email, code: devCode, name, password: 'secret-123' });
  };
  const sasha = await reg('Sasha@Example.ru', 'Саша', true);
  assert.equal(sasha.me.email, 'sasha@example.ru');
  assert.equal((await call('POST', '/auth/email/code', { email: 'sasha@example.ru', purpose: 'register' })).status, 409, 'почта уже занята');
  assert.equal((await call('POST', '/auth/login', { email: 'sasha@example.ru', password: 'wrong-pass' })).status, 401);
  const login = await ok('POST', '/auth/login', { email: 'sasha@example.ru', password: 'secret-123' });
  const T1 = login.token as string;
  assert.equal((await call('GET', '/me', undefined, 'garbage')).status, 401);
  assert.equal((await ok('GET', '/me', undefined, T1)).name, 'Саша');

  // Неверный код регистрации
  await ok('POST', '/auth/email/code', { email: 'masha@example.ru', purpose: 'register' });
  assert.equal((await call('POST', '/auth/register', { email: 'masha@example.ru', code: '000000', name: 'Маша', password: 'secret-123' })).status, 400);
  // Повторный код раньше минуты — нельзя
  assert.equal((await call('POST', '/auth/email/code', { email: 'masha@example.ru', purpose: 'register' })).status, 429);
  await store.deleteTemp('cooldown#register#masha@example.ru');
  const masha = await reg('masha@example.ru', 'Маша');
  let T2 = masha.token as string;

  // Сброс пароля
  const { devCode: resetCode } = await ok('POST', '/auth/email/code', { email: 'masha@example.ru', purpose: 'reset' });
  await ok('POST', '/auth/reset', { email: 'masha@example.ru', code: resetCode, password: 'new-secret-456' });
  assert.equal((await call('POST', '/auth/login', { email: 'masha@example.ru', password: 'secret-123' })).status, 401, 'старый пароль больше не подходит');
  // Сброс пароля гасит прежние входы — дальше работаем с новым токеном (со старым тест падал, если сброс попадал на следующую секунду)
  T2 = (await ok('POST', '/auth/login', { email: 'masha@example.ru', password: 'new-secret-456' })).token as string;
  // Сброс для несуществующего адреса отвечает так же, но без кода
  const ghost = await ok('POST', '/auth/email/code', { email: 'nobody@example.ru', purpose: 'reset' });
  assert.equal(ghost.devCode, undefined);

  /* ---------- VK ID: билет меняется на токен только с code_verifier приложения, начавшего вход ---------- */
  const vkStart = (q: Record<string, string>) => app.inject({ method: 'GET', url: `/auth/vk/start?${new URLSearchParams(q)}` });
  const vkFlow = async (verifier: string, appState: string) => {
    const code_challenge = createHash('sha256').update(verifier).digest('base64url');
    const start = await vkStart({ redirect: 'kstati://auth', code_challenge, code_challenge_method: 'S256', state: appState });
    assert.equal(start.statusCode, 302, start.body);
    const vkState = new URL(String(start.headers.location)).searchParams.get('state')!;
    const cb = await app.inject({ method: 'GET', url: `/auth/vk/callback?${new URLSearchParams({ state: vkState, code: 'c', device_id: 'd' })}` });
    assert.equal(cb.statusCode, 302);
    const back = new URL(String(cb.headers.location).replace(/^kstati:\/\//, 'https://x/')).searchParams;
    assert.equal(back.get('state'), appState, 'приложение получает свой state обратно');
    assert.ok(back.get('ticket'));
    return back.get('ticket')!;
  };
  assert.equal((await vkStart({ redirect: 'kstati://auth' })).statusCode, 400, 'без code_challenge вход не начинается');
  const vkVerifier = randomBytes(32).toString('base64url');
  const vkAppState = randomBytes(16).toString('base64url');
  // Перехваченный билет без verifier или с чужим verifier токен не даёт — и сгорает
  const stolen = await vkFlow(vkVerifier, vkAppState);
  assert.equal((await call('POST', '/auth/vk/finish', { ticket: stolen })).status, 400, 'без code_verifier');
  assert.equal((await call('POST', '/auth/vk/finish', { ticket: stolen, code_verifier: randomBytes(32).toString('base64url') })).status, 400, 'чужой code_verifier');
  assert.equal((await call('POST', '/auth/vk/finish', { ticket: stolen, code_verifier: vkVerifier })).status, 400, 'билет одноразовый');
  const vk = await ok('POST', '/auth/vk/finish', { ticket: await vkFlow(vkVerifier, vkAppState), code_verifier: vkVerifier });
  assert.equal(vk.me.vk, true);
  assert.equal((await ok('GET', '/me', undefined, vk.token)).name, 'Вика');

  /* ---------- группа, приглашение, права ---------- */
  const [created] = await ops(T1, { op: 'group.create', group: { id: 'g1', name: 'Семья', category: 'couple' } });
  assert.equal(created.ok, true);
  const code = created.group.inviteCode as string;
  assert.match(code, /^[A-Z0-9]{6}$/);
  assert.equal((await ops(T2, { op: 'task.put', task: { id: 't0', groupId: 'g1', title: 'x', date: null, time: null, doneAt: null } }))[0].error, 'not_member');
  const [joined] = await ops(T2, { op: 'group.join', code: code.toLowerCase() });
  assert.equal(joined.ok, true);
  assert.deepEqual(joined.group.memberIds.sort(), [sasha.me.id, masha.me.id].sort());
  // Код приглашения видят только создатель и админы
  assert.equal(joined.group.inviteCode, '', 'обычному участнику код не отдаётся при вступлении');
  assert.equal((await ok('POST', '/sync', {}, T2)).groups[0].inviteCode, '', 'и в синхронизации');
  assert.equal((await ops(T2, { op: 'group.create', group: { id: 'g1', name: 'Семья', category: 'couple' } }))[0].group.inviteCode, '', 'и при повторном создании');
  assert.equal((await ok('POST', '/sync', {}, T1)).groups[0].inviteCode, code, 'создатель код видит');
  assert.equal((await ops(T2, { op: 'group.join', code: 'ZZZZZZ' }))[0].error, 'bad_code');

  // Маша не админ — переименовать нельзя; Саша делает её админом — можно
  assert.equal((await ops(T2, { op: 'group.update', id: 'g1', name: 'Наше' }))[0].error, 'forbidden');
  assert.equal((await ops(T2, { op: 'group.admin', id: 'g1', userId: masha.me.id, admin: true }))[0].error, 'forbidden');
  assert.equal((await ops(T1, { op: 'group.admin', id: 'g1', userId: masha.me.id, admin: true }))[0].ok, true);
  assert.equal((await ops(T2, { op: 'group.update', id: 'g1', name: 'Наше' }))[0].ok, true);
  // Админ не может исключить создателя
  assert.equal((await ops(T2, { op: 'group.remove', id: 'g1', userId: sasha.me.id }))[0].error, 'forbidden');

  /* ---------- записи и синхронизация ---------- */
  const r = await ops(
    T1,
    { op: 'task.put', task: { id: 't1', groupId: 'g1', title: 'Ужин у родителей', date: '2026-09-26', time: '19:00', doneAt: null } },
    { op: 'watch.put', watch: { id: 'm1', groupId: 'g1', title: 'Дюна', kind: 'movie', genres: ['scifi'], origin: 'foreign', year: 2021, watchedAt: null } },
    { op: 'wish.put', wish: { id: 'w1', title: 'Наушники', note: '', link: '', receivedAt: null } },
    { op: 'task.put', task: { id: 't2', groupId: 'g1', title: '', date: null, time: null, doneAt: null } },
  );
  assert.deepEqual(r.map((x) => x.ok), [true, true, true, false], 'пустое название — ошибка только этой операции');
  await ops(T2, { op: 'task.put', task: { id: 't3', groupId: 'g1', title: 'Забрать посылку', date: null, time: null, doneAt: null } });

  // Записи группы («Смотреть») и все видимые дела — одним списком
  const g1 = (r: any) => [...(r.items.g1 ?? []), ...(r.tasks ?? [])];
  const s1 = await ok('POST', '/sync', {}, T2);
  assert.equal(s1.groups.length, 1);
  assert.equal(s1.groups[0].name, 'Наше');
  assert.equal(s1.groups[0].inviteCode, code, 'админ код видит');
  assert.deepEqual(g1(s1).map((i: any) => i.id).sort(), ['m1', 't1', 't3']);
  assert.equal(g1(s1).find((i: any) => i.id === 't1').createdBy, sasha.me.id);
  assert.deepEqual(s1.wishes[sasha.me.id].map((w: any) => w.title), ['Наушники'], 'хотелки Саши видны Маше');
  assert.equal(s1.users.length, 2);
  assert.equal(s1.users[0].passHash, undefined, 'хеш пароля наружу не уходит');

  // Повторная синхронизация с теми же ревизиями — без содержимого
  const s2 = await ok('POST', '/sync', { groups: s1.revs.groups, owners: s1.revs.owners }, T2);
  assert.deepEqual(s2.items, {});
  assert.equal(s2.tasks, undefined);
  assert.deepEqual(s2.wishes, {});
  // Изменение в группе — приходит только она
  await ops(T1, { op: 'task.put', task: { id: 't1', groupId: 'g1', title: 'Ужин у родителей', date: '2026-09-26', time: '20:00', doneAt: null } });
  const s3 = await ok('POST', '/sync', { groups: s1.revs.groups, owners: s1.revs.owners }, T2);
  assert.equal(g1(s3).find((i: any) => i.id === 't1').time, '20:00');
  assert.equal(g1(s3).find((i: any) => i.id === 't1').createdBy, sasha.me.id, 'автор не меняется при правке');
  assert.deepEqual(s3.wishes, {});

  /* ---------- повторы и общие напоминания ---------- */
  const rep = { freq: 'week', every: 1, weekdays: [6] };
  const tr = await ops(T1, { op: 'task.put', task: { id: 't5', groupId: 'g1', title: 'Баня', date: '2026-10-03', time: '15:00', doneAt: null, repeat: rep, doneDates: [], skipDates: [], reminders: ['d1@20:00', 'm60'] } });
  assert.equal(tr[0].ok, true);
  assert.equal((await ops(T1, { op: 'task.put', task: { id: 't6', groupId: 'g1', title: 'x', date: null, time: null, doneAt: null, reminders: ['за час'] } }))[0].ok, false, 'кривое напоминание отклоняется');
  await ops(T1, { op: 'task.put', task: { id: 't5', groupId: 'g1', title: 'Баня', date: '2026-10-03', time: '15:00', doneAt: null, repeat: rep, doneDates: ['2026-10-03'], skipDates: ['2026-10-10'], reminders: ['d1@20:00', 'm60'] } });
  const t5 = g1(await ok('POST', '/sync', {}, T2)).find((i: any) => i.id === 't5');
  assert.deepEqual(t5.repeat, rep);
  assert.deepEqual(t5.doneDates, ['2026-10-03']);
  assert.deepEqual(t5.skipDates, ['2026-10-10']);
  assert.deepEqual(t5.reminders, ['d1@20:00', 'm60']);

  /* ---------- длительность, «Кто» и подзадачи ---------- */
  await ops(
    T1,
    { op: 'task.put', task: { id: 'p1', groupId: 'g1', title: 'Поездка', date: '2026-10-07', time: null, endDate: '2026-10-09', doneAt: null, people: [sasha.me.id, masha.me.id, 'чужой'] } },
    { op: 'task.put', task: { id: 'p2', groupId: 'g1', title: 'Эрмитаж', date: '2026-10-08', time: '10:00', endTime: '12:00', doneAt: null, parentId: 'p1' } },
    { op: 'task.put', task: { id: 'p3', groupId: 'g1', title: 'Вложенная', date: null, time: null, doneAt: null, parentId: 'p2' } },
    { op: 'task.put', task: { id: 'p4', groupId: 'g1', title: 'Кривой конец', date: '2026-10-08', time: '10:00', endTime: '09:00', endDate: '2026-10-01', doneAt: null } },
  );
  const items = g1(await ok('POST', '/sync', {}, T2));
  const byId = (id: string) => items.find((i: any) => i.id === id);
  assert.deepEqual(byId('p1').people.sort(), [sasha.me.id, masha.me.id].sort(), 'чужие люди в «Кто» отбрасываются');
  assert.equal(byId('p1').endDate, '2026-10-09');
  assert.deepEqual([byId('p2').parentId, byId('p2').endTime], ['p1', '12:00']);
  assert.equal(byId('p3').parentId, null, 'подзадача подзадачи не бывает');
  assert.deepEqual([byId('p4').endTime, byId('p4').endDate], [null, null], 'конец раньше начала отбрасывается');
  await ops(T1, { op: 'task.put', task: { id: 'p2', groupId: 'g1', title: 'Эрмитаж', date: '2026-10-08', time: '10:00', endTime: '13:00', doneAt: null, parentId: 'p1', people: [masha.me.id] } });
  const feedD = (await ok('GET', '/activity', undefined, T2)).events as any[];
  assert.ok(feedD.some((e) => e.kind === 'task.edit' && e.title === 'Эрмитаж' && e.fields.includes('end') && e.fields.includes('people')));
  for (const id of ['p1', 'p2', 'p3', 'p4']) await ops(T1, { op: 'item.delete', groupId: 'g1', id });

  /* ---------- личные напоминания: хранятся у человека, видны только ему ---------- */
  assert.equal((await ok('POST', '/sync', {}, T1)).prefs, null, 'пока не присылали — null');
  await ops(T1, { op: 'prefs', reminders: { enabled: true, timed: ['m60'], allDay: ['d1@20:00'] }, overrides: { t1: ['m15'], t5: [] } });
  await ops(T1, { op: 'prefs', overrides: { t1: null, t3: ['d0@09:00'] } });
  const pr = (await ok('POST', '/sync', {}, T1)).prefs;
  assert.deepEqual(pr.reminders, { enabled: true, timed: ['m60'], allDay: ['d1@20:00'] });
  assert.deepEqual(pr.overrides, { t5: [], t3: ['d0@09:00'] }, 'null убирает личные, [] — «не напоминать»');
  assert.equal((await ok('POST', '/sync', {}, T2)).prefs, null, 'у Маши свои настройки');
  assert.equal((await ops(T1, { op: 'prefs', overrides: { t1: ['за час'] } }))[0].ok, false);

  /* ---------- лента активности ---------- */
  const feed2 = (await ok('GET', '/activity', undefined, T2)).events as any[];
  const kinds2 = feed2.map((e) => `${e.kind}:${e.title ?? ''}${e.date && e.kind !== 'task.add' ? '@' + e.date : ''}`);
  assert.ok(kinds2.includes('task.add:Ужин у родителей'), 'Маша видит, что Саша добавил дело');
  assert.ok(kinds2.includes('watch.add:Дюна'));
  assert.ok(kinds2.includes('wish.add:Наушники'), 'и хотелку Саши');
  assert.ok(kinds2.includes('task.done:Баня@2026-10-03'), 'отметка одного повтора');
  assert.ok(kinds2.includes('task.delete:Баня@2026-10-10'), 'удалён один раз');
  assert.ok(feed2.some((e) => e.kind === 'task.edit' && e.fields.includes('time') &&
    e.previousTime === '19:00' && e.time === '20:00' && e.previousDate === '2026-09-26'), 'правка времени');
  assert.ok(!feed2.some((e) => e.actor === masha.me.id), 'свои действия в ленте не показываются');
  assert.ok(feed2[0].id >= feed2[feed2.length - 1].id, 'свежие сверху');
  const feed1 = (await ok('GET', '/activity', undefined, T1)).events as any[];
  assert.ok(feed1.some((e) => e.kind === 'member.join' && e.actor === masha.me.id), 'Саша видит, что Маша вступила');
  assert.ok(feed1.some((e) => e.kind === 'group.rename' && e.title === 'Наше'));
  assert.ok(feed1.some((e) => e.kind === 'task.add' && e.title === 'Забрать посылку'));
  // Домой добавляет мои действия к общей ленте по запросу. Для старых версий лента не меняется.
  const SA = sasha.me.id as string;
  const MA = masha.me.id as string;
  const ownFeed = async (token: string) => (await ok('GET', '/activity?own=1', undefined, token)).events as any[];
  const combined = await ownFeed(T1);
  assert.equal(combined.filter((e) => e.kind === 'task.add' && e.actor === SA && e.title === 'Ужин у родителей').length, 1);
  assert.equal(new Set(combined.map((e) => e.id)).size, combined.length);
  assert.ok(combined.some((e) => e.kind === 'member.join' && e.actor === MA));
  assert.deepEqual((await ok('GET', '/activity?own=1&since=' + encodeURIComponent(combined[0].id), undefined, T1)).events, []);
  const later = (await ok('GET', '/activity?since=' + encodeURIComponent(feed2[0].id), undefined, T2)).events;
  assert.equal(later.length, 0, 'since отсекает уже виденное');

  /* ---------- идеи: личные темы, открытие группе только на чтение ---------- */
  // Тестовый JPEG 1×1. Не используются файлы устройства или внешние сервисы.
  const photo = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAAPwA//9k=';
  const ir = await ops(
    T1,
    { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи для приложения', groupIds: [] } },
    { op: 'topic.put', topic: { id: 'tp2', title: 'Подарки Маше', groupIds: [] } },
    { op: 'idea.put', idea: { id: 'i1', topicId: 'tp1', text: 'Погода в виджете', photos: [photo] } },
    { op: 'idea.put', idea: { id: 'i2', topicId: 'tp2', text: 'Кофемолка' } },
    { op: 'idea.put', idea: { id: 'i3', topicId: null, text: 'Просто мысль' } },
    { op: 'idea.put', idea: { id: 'i4', topicId: null, text: '   ' } },
  );
  assert.deepEqual(ir.map((x) => x.ok), [true, true, true, true, true, false], 'пустая идея отклоняется');
  for (const photos of [['/9j/AAAA'], [photo.repeat(400)], [photo, photo, photo, photo]]) {
    assert.equal((await ops(T1, { op: 'idea.put', idea: { id: 'i1', topicId: 'tp1', text: 'Ошибка', photos } }))[0].ok, false);
  }
  const update = { id: 'i1', topicId: 'tp1', text: 'Погода в виджете' };
  await ops(T1, { op: 'idea.put', idea: update });
  const n1 = await ok('POST', '/sync', { ideas: {} }, T1);
  assert.deepEqual(n1.notes[sasha.me.id].ideas.find((i: any) => i.id === 'i1').photos, [photo], 'старый клиент не удаляет фото');
  assert.deepEqual(n1.notes[sasha.me.id].topics.map((t: any) => t.id).sort(), ['tp1', 'tp2']);
  assert.deepEqual(n1.notes[sasha.me.id].ideas.map((i: any) => i.id).sort(), ['i1', 'i2', 'i3']);
  const n2 = await ok('POST', '/sync', { ideas: {} }, T2);
  assert.deepEqual(n2.notes[sasha.me.id], { topics: [], ideas: [], links: [] }, 'личные идеи Саши Маше не видны');
  // Саша открывает тему группе (чужую группу добавить нельзя — молча отбрасывается)
  await ops(T1, { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи для приложения', groupIds: ['g1', 'чужая'] } });
  // Клиент со старым форматом не стирает новую структуру и текст. Вложение не открывает доступ.
  const sub = { id: 'tp1', title: 'Идеи для приложения', groupIds: ['g1'] };
  const container = { id: 'tp2', title: 'Подарки Маше', groupIds: [] };
  const place = await ops(T1,
    { op: 'topic.put', topic: { ...sub, parentId: 'tp2', body: '# Список', sortOrder: 3 } },
    { op: 'idea.put', idea: { ...update, sortOrder: 4 } },
    { op: 'topic.put', topic: sub }, { op: 'idea.put', idea: update });
  assert.ok(place.every((r: {ok: boolean}) => r.ok));
  const snapshot = async () => (await ok('POST', '/sync', { ideas: {} }, T1)).notes[SA];
  const ownerNotes = await snapshot();
  const folder = ownerNotes.topics.find((t: any) => t.id === sub.id);
  const child = ownerNotes.ideas.find((i: any) => i.id === 'i1');
  assert.deepEqual([folder.parentId, folder.body, folder.sortOrder], ['tp2', '# Список', 3]);
  assert.deepEqual([child.topicId, child.photos, child.sortOrder], ['tp1', [photo], 4]);
  for (const topic of [sub, container]) {
    assert.equal((await ops(T1, { op: 'topic.put', topic: { ...topic, parentId: 'tp1' } }))[0].ok, false);
  }
  const n3 = await ok('POST', '/sync', { ideas: n2.ideaRevs }, T2);
  assert.equal(n3.notes[SA].topics[0].parentId, null, 'id закрытого родителя скрыт');
  assert.deepEqual(n3.notes[sasha.me.id].topics.map((t: any) => [t.id, t.groupIds]), [['tp1', ['g1']]]);
  assert.deepEqual(n3.notes[sasha.me.id].ideas.map((i: any) => i.id), ['i1'], 'видны только идеи открытой темы');
  assert.deepEqual((await ok('POST', '/sync', { ideas: n3.ideaRevs }, T2)).notes, {}, 'без изменений — без содержимого');
  assert.deepEqual(n3.notes[sasha.me.id].ideas[0].photos, [photo]);
  await ops(T1, { op: 'idea.put', idea: { ...update, photos: [] } });
  const afterPhotoRemoval = await ok('POST', '/sync', { ideas: n3.ideaRevs }, T2);
  assert.equal(afterPhotoRemoval.notes[sasha.me.id].ideas[0].photos, undefined, 'удаление вложения видно участнику');
  await ops(T1, { op: 'topic.put', topic: { ...sub, parentId: null, sortOrder: null, body: '' } });
  const unlinked = (await snapshot()).topics.find((t: any) => t.id === 'tp1');
  assert.ok(!unlinked.parentId && unlinked.sortOrder == null);
  // Маша писать в тему Саши не может: её идея остаётся у неё, без темы
  await ops(T2, { op: 'idea.put', idea: { id: 'i9', topicId: 'tp1', text: 'Моя идея' } });
  const n4 = await ok('POST', '/sync', { ideas: {} }, T2);
  assert.deepEqual(n4.notes[masha.me.id].ideas.map((i: any) => [i.id, i.topicId]), [['i9', null]]);
  assert.deepEqual(n4.notes[sasha.me.id].ideas.map((i: any) => i.id), ['i1'], 'тема Саши не изменилась');
  // В ленте — момент, когда тему открыли группе
  const personalEvents = (await ownFeed(T1)).filter((e) => e.kind.startsWith('idea.'));
  assert.ok(personalEvents.some((e) => e.kind === 'idea.add' && e.itemId === 'i1'));
  assert.ok(personalEvents.every((e) => e.scope === 'self:' + SA && e.actor === SA && !e.title && !e.groupId));
  assert.ok(!(await ownFeed(T2)).some((e) => e.kind.startsWith('idea.') && e.actor === SA));
  const feedI = (await ok('GET', '/activity', undefined, T2)).events as any[];
  assert.ok(feedI.some((e) => e.kind === 'topic.share' && e.title === 'Идеи для приложения'));
  assert.equal(feedI.filter((e) => e.kind === 'topic.share').length, 1, 'повторное сохранение темы в ленту не попадает');
  const editShared = { op: 'idea.put', idea: { ...update, text: 'Обновлённый прогноз' } };
  await ops(T1, editShared, editShared);
  const sharedEdits = (await ownFeed(T2)).filter(e => e.kind === 'idea.edit' && e.actor === SA);
  assert.equal(sharedEdits.length, 1, 'группа видит только новое изменение текста общей заметки');
  assert.equal(sharedEdits[0].groupId, 'g1');
  assert.equal(sharedEdits[0].itemId, 'i1');
  assert.ok(!sharedEdits[0].title && !sharedEdits[0].text && !sharedEdits[0].photos);
  assert.equal((await ownFeed(T1)).filter(e => e.id === sharedEdits[0].id).length, 1, 'у автора одно событие');
  await ops(T1, { op: 'idea.put', idea: update });
  await ops(T1, { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи для приложения', groupIds: ['g1'] } });
  assert.equal((await ok('GET', '/activity', undefined, T2)).events.filter((e: any) => e.kind === 'topic.share').length, 1);
  // Удаление темы удаляет её идеи
  await ops(T1, { op: 'topic.delete', id: 'tp2' });
  const n5 = (await ok('POST', '/sync', { ideas: {} }, T1)).notes[sasha.me.id];
  assert.deepEqual(n5.ideas.map((i: any) => i.id).sort(), ['i1', 'i3']);
  // Связи: список покупок Саши ↔ фильм группы. Список открывается группе, Маша видит и его, и связь
  const SID = sasha.me.id as string;
  await ops(T1, { op: 'topic.put', topic: { id: 'tp3', title: 'Продукты к просмотру', groupIds: [], body: '- [ ] Попкорн' } });
  const lk = await ops(T1, { op: 'link.put', link: { id: 'l1', a: { type: 'note', id: 'tp3', owner: SID }, b: { type: 'watch', id: 'm1', owner: 'g1' } } });
  assert.equal(lk[0].ok, true);
  const nl = await ok('POST', '/sync', { ideas: {} }, T2);
  assert.deepEqual(nl.notes[SID].links.map((l: any) => [l.id, l.a.id, l.b.id]), [['l1', 'tp3', 'm1']]);
  assert.ok(nl.notes[SID].topics.some((t: any) => t.id === 'tp3'), 'заметка, связанная с фильмом группы, видна группе');
  // Та же пара ещё раз — прежняя связь; одинаковые типы и невидимые записи — нельзя
  assert.equal((await ops(T1, { op: 'link.put', link: { id: 'l2', a: { type: 'watch', id: 'm1', owner: 'g1' }, b: { type: 'note', id: 'tp3', owner: SID } } }))[0].id, 'l1');
  assert.equal((await ops(T1, { op: 'link.put', link: { id: 'l3', a: { type: 'note', id: 'tp3', owner: SID }, b: { type: 'note', id: 'tp1', owner: SID } } }))[0].error, 'bad_link');
  assert.equal((await ops(T2, { op: 'link.put', link: { id: 'l4', a: { type: 'note', id: 'i3', owner: SID }, b: { type: 'watch', id: 'm1', owner: 'g1' } } }))[0].error, 'not_found', 'чужую личную заметку не связать');
  // Маша — участник общей группы — может убрать связь Саши
  assert.equal((await ops(T2, { op: 'link.delete', id: 'l1', ownerId: SID }))[0].ok, true);
  assert.deepEqual((await ok('POST', '/sync', { ideas: {} }, T1)).notes[SID].links, []);
  await ops(T1, { op: 'topic.delete', id: 'tp3' });
  // Голос знает мои темы и открытую тему
  const before = parsed.length;
  await ok('POST', '/voice/text', { groupId: 'g1', today: '2026-09-26', now: '12:00', text: 'запиши идею', topicId: 'tp1' }, T1);
  assert.match(parsed[before], /ideas=2 \| topics=Идеи для приложения \| current=tp1/);

  /* ================= подарки, архив тем, голос ================= */
  const H2 = { 'x-kstati-app': 'ru.kstati.app/1.0.0(1)' };
  ip = '127.0.0.2';
  const wishOf = async (token: string, owner: string, id: string, headers?: Record<string, string>) =>
    ((await ok('POST', '/sync', {}, token, headers)).wishes[owner] as any[]).find((w) => w.id === id);
  const WISH_KEYS = ['createdAt', 'id', 'link', 'note', 'ownerId', 'receivedAt', 'title', 'updatedAt'];

  /* ---------- S1: подарок чужой хотелки — сюрприз для владельца ---------- */
  const w1Before = await wishOf(T1, SA, 'w1');
  assert.deepEqual((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true }))[0], { ok: true });
  assert.deepEqual((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true }))[0], { ok: true }, 'повтор той же операции безопасен');
  assert.equal((await ops(T1, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true }))[0].error, 'own_wish');
  assert.equal((await ops(vk.token, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true }))[0].error, 'forbidden', 'без общей группы нельзя');
  assert.equal((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'нет', gifted: true }))[0].error, 'not_found');
  // Владелец не видит ни отметки, ни дарителя; updatedAt не выдаёт
  const own = await wishOf(T1, SA, 'w1', H2);
  assert.deepEqual(Object.keys(own).sort(), WISH_KEYS, 'у владельца — хотелка без подарка');
  assert.equal(own.receivedAt, null);
  assert.equal(own.updatedAt, w1Before.updatedAt);
  assert.ok(!(await ok('GET', '/activity', undefined, T1)).events.some((e: any) => e.kind === 'wish.done'), 'и в ленте владельца нет');
  const giftFeed = await store.listActivity(`u:${SA}`, '', 50);
  assert.ok(!(await ownFeed(T1)).some((e) => e.kind === 'wish.done' && e.itemId === 'w1' && e.actor === MA));
  assert.equal((await ownFeed(T2)).filter((e) => e.kind === 'wish.done' && e.itemId === 'w1' && e.actor === MA).length, 1);
  assert.ok(giftFeed.some((e) => e.kind === 'wish.done' && e.actor === MA), 'остальные увидят в ленте «отметила как подаренную»');
  // Даритель видит, кто подарил
  const giftNew = await wishOf(T2, SA, 'w1', H2);
  assert.equal(giftNew.giftedBy, MA);
  assert.ok(giftNew.giftedAt);
  assert.equal(giftNew.receivedAt, null, 'receivedAt — только отметка владельца');

  // Владелец правит хотелку без поля подарка — подарок не стирается
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: null } });
  assert.equal((await wishOf(T2, SA, 'w1', H2)).giftedBy, MA, 'wish.put без giftedBy не стёр подарок');
  // Владелец шлёт giftedBy: null, пока не получил, — тоже не стирает (он отметки не видит)
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: null, giftedBy: null } });
  assert.equal((await wishOf(T2, SA, 'w1', H2)).giftedBy, MA, 'скрытый подарок владелец стереть не может');
  // Владелец отметил «получил»: теперь видит, от кого
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: '2026-10-06T10:00:00.000Z' } });
  const received = await wishOf(T1, SA, 'w1', H2);
  assert.deepEqual([received.giftedBy, received.receivedAt], [MA, '2026-10-06T10:00:00.000Z']);
  assert.equal((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: false }))[0].error, 'received', 'после «получил» даритель отметку не снимает');
  // Снял «получил» — хотелка снова открыта для всех, подарок снят
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: null } });
  const reopened = await wishOf(T2, SA, 'w1', H2);
  assert.deepEqual([reopened.giftedBy, reopened.giftedAt, reopened.receivedAt], [undefined, undefined, null]);
  // Даритель сам снимает свою отметку
  await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true });
  assert.deepEqual((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: false }))[0], { ok: true });
  assert.equal((await wishOf(T2, SA, 'w1', H2)).giftedBy, undefined);
  // Владелец сам указывает дарителя при «получил»: только человек из общих групп
  assert.equal((await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: '2026-10-06T11:00:00.000Z', giftedBy: vk.me.id } }))[0].error, 'bad_member');
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники Sony', note: '', link: '', receivedAt: '2026-10-06T11:00:00.000Z', giftedBy: MA } });
  assert.equal((await wishOf(T1, SA, 'w1', H2)).giftedBy, MA);
  assert.equal((await ops(T2, { op: 'wish.gift', ownerId: SA, id: 'w1', gifted: true }))[0].ok, true, 'тот же даритель — ничего не меняется');
  await ops(T1, { op: 'wish.put', wish: { id: 'w1', title: 'Наушники', note: '', link: '', receivedAt: null } });

  /* ---------- S2: архив тем: только владелец, старый формат не стирает ---------- */
  await ops(T1, { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи для приложения', groupIds: ['g1'], archivedAt: '2026-10-06T09:00:00.000Z' } });
  const topicOf = async (token: string, owner: string, headers?: Record<string, string>) =>
    ((await ok('POST', '/sync', { ideas: {} }, token, headers)).notes[owner].topics as any[]).find((t) => t.id === 'tp1');
  assert.equal((await topicOf(T2, SA)).archivedAt, '2026-10-06T09:00:00.000Z', 'участники видят архив владельца');
  await ops(T1, { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи (архив)', groupIds: ['g1'] } });
  const tArch = await topicOf(T1, SA);
  assert.deepEqual([tArch.title, tArch.archivedAt], ['Идеи (архив)', '2026-10-06T09:00:00.000Z'], 'старый формат topic.put не стёр archivedAt');
  // Чужую тему не заархивировать: topic.put пишет только в свои идеи
  await ops(T2, { op: 'topic.put', topic: { id: 'tp1', title: 'Чужая', groupIds: [], archivedAt: null } });
  assert.equal((await topicOf(T1, SA)).archivedAt, '2026-10-06T09:00:00.000Z');
  await ops(T2, { op: 'topic.delete', id: 'tp1' });
  await ops(T1, { op: 'topic.put', topic: { id: 'tp1', title: 'Идеи для приложения', groupIds: ['g1'], archivedAt: null } });
  assert.equal((await topicOf(T1, SA)).archivedAt, undefined, 'null возвращает из архива');

  /* ---------- S3–S7: голос ---------- */
  const savedLimit = config.voiceDailyLimit;
  config.voiceDailyLimit = 50;
  const vt = (text: string, headers?: Record<string, string>) => ok('POST', '/voice/text', { groupId: 'g1', today: '2026-10-06', now: '12:00', text }, T1, headers);
  // S4: «что я делаю» — все мои группы и только мои дела
  const plansMe = (await vt('что я делаю на выходных', H2)).result.plans;
  assert.deepEqual([plansMe.scope, plansMe.who], [{ kind: 'me' }, [SA]]);
  // S3: в контексте есть повтор; названная суббота — ближайший существующий раз (10 октября удалён)
  assert.deepEqual(lastCtx!.existing.tasks.find((t) => t.id === 't5')?.repeat, rep);
  const rated = await vt('удали баню в субботу', H2);
  const del = rated.result;
  assert.deepEqual([del.type, del.changes[0].action, del.changes[0].occ, del.changes[0].patch], ['changes', 'delete', '2026-10-17', undefined]);
  // Оценка команды: id приходит с ответом; 👎 с пояснением попадает в журнал оценок; чужую команду не оценить
  assert.match(rated.cmdId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(await ok('POST', '/voice/rate', { id: rated.cmdId, good: false, wish: 'удалить только этот раз' }, T1), { ok: true });
  assert.deepEqual(await ok('POST', '/voice/rate', { id: rated.cmdId, good: true }, T1), { ok: true }, 'повторная оценка заменяет прежнюю');
  const log = await store.listLog<any>('ratings', '', 10);
  assert.deepEqual([log.length, log[0].value.good, log[0].value.transcript, log[0].value.userId], [1, true, 'удали баню в субботу', SA]);
  assert.equal(log[0].value.context, undefined, 'записи и люди человека не хранятся');
  assert.match(log[0].value.did, /^удалить «Баня»/);
  assert.equal(log[0].value.today, '2026-10-06');
  assert.equal((await call('POST', '/voice/rate', { id: rated.cmdId, good: true }, T2)).status, 404);
  assert.equal((await ok('GET', '/stats/spend', undefined, T1)).recent.find((c: any) => c.id === rated.cmdId)?.rating, 'up');
  assert.equal((await call('GET', '/admin/ratings', undefined, T1)).status, 401, 'оценки — только странице администратора');
  // S7: язык распознавания; по умолчанию русский, неизвестный — 400 без списания лимита
  const voice = (lang?: string) => call('POST', '/voice', { groupId: 'g1', today: '2026-10-06', now: '12:00', audio: 'AAAA', ...(lang && { lang }) }, T1, H2);
  assert.equal((await voice('en-US')).status, 200);
  assert.equal(sttLangs.at(-1), 'en-US');
  assert.equal((await voice()).status, 200);
  assert.equal(sttLangs.at(-1), 'ru-RU');
  assert.equal((await voice('de-DE')).status, 400);
  // S6: счётчик голоса без списания. Потрачено 2: «что я делаю» и «удали баню»; «хочу наушники» голосом — «не понял»
  const q1 = await ok('GET', '/voice/quota', undefined, T1);
  assert.deepEqual(q1, { limit: 50, used: 2, left: 48 });
  assert.deepEqual(await ok('GET', '/voice/quota', undefined, T1), q1, 'запрос счётчика лимит не тратит');
  assert.equal((await call('GET', '/voice/quota')).status, 401);
  // Отзыв: сохраняется на сервере, пустой и без входа — нет
  assert.deepEqual(await ok('POST', '/feedback', { kind: 'bug', text: 'Зависает при правке заметки', device: 'iOS 18' }, T1), { ok: true, issue: null }, 'отзыв принят (issue — для старых версий)');
  assert.equal((await call('POST', '/feedback', { kind: 'idea', text: '  ' }, T1)).status, 400);
  assert.equal((await call('POST', '/feedback', { kind: 'idea', text: 'x' })).status, 401);
  const fv = await ok('POST', '/feedback/voice', { audio: Buffer.from('m4a').toString('base64') }, T1);
  assert.equal(typeof fv.text, 'string', 'отзыв голосом — текст распознавания');
  assert.equal((await call('POST', '/feedback/voice', { audio: 'AAAA' })).status, 401);
  config.voiceDailyLimit = savedLimit;
  ip = '127.0.0.3';

  /* ---------- ник и профиль ---------- */
  assert.equal((await ok('GET', '/nick/check?nick=' + encodeURIComponent('саша'), undefined, T2)).status, 'free');
  assert.equal((await ops(T1, { op: 'profile', nick: 'Саша', gender: 'm' }))[0].ok, true);
  assert.equal((await ok('GET', '/nick/check?nick=' + encodeURIComponent('САША'), undefined, T2)).status, 'taken');
  assert.equal((await ops(T2, { op: 'profile', nick: 'саша' }))[0].error, 'nick_taken');
  assert.equal((await ops(T1, { op: 'profile', nick: 'sasha_k' }))[0].ok, true);
  assert.equal((await ok('GET', '/nick/check?nick=' + encodeURIComponent('саша'), undefined, T2)).status, 'free', 'старый ник освободился');
  // Цвет в календаре: виден другим участникам; null — снова подбирается сам; чужого цвета нет
  assert.equal((await ops(T1, { op: 'profile', color: 'pink' }))[0].ok, true);
  const sc = await ok('POST', '/sync', {}, T2);
  assert.equal(sc.users.find((u: any) => u.nick === 'sasha_k').color, 'pink', 'цвет Саши виден Маше');
  assert.equal((await ops(T1, { op: 'profile', color: 'brown' }))[0].ok, false, 'цвета нет в палитре');
  assert.equal((await ops(T1, { op: 'profile', color: '#3A7BD5', avatar: '🐱' }))[0].ok, true, 'свой цвет и эмодзи');
  const sc2 = await ok('POST', '/sync', {}, T2);
  const sashaSeen = sc2.users.find((u: any) => u.nick === 'sasha_k');
  assert.equal(sashaSeen.color, '#3a7bd5');
  assert.equal(sashaSeen.avatar, '🐱');
  assert.equal((await ops(T1, { op: 'profile', color: '#12345' }))[0].ok, false, 'неверный цвет');
  assert.equal((await ops(T1, { op: 'profile', color: null, avatar: null }))[0].ok, true);
  assert.equal((await ok('POST', '/sync', {}, T1)).me.color, undefined);

  /* ---------- голос ---------- */
  const solo = { groupId: '@me', today: '2026-09-26', now: '12:00', text: 'непонятно что' };
  assert.equal((await ops(vk.token, { op: 'task.put', task: { id: 'solo', groupId: '@me', title: 'Личное', date: null, time: null, only: true, doneAt: null } }))[0].ok, true);
  await ok('POST', '/voice/text', solo, vk.token);
  assert.deepEqual(lastCtx!.groupMembers, [vk.me.id]);
  assert.deepEqual(lastCtx!.existing.tasks.map((t) => t.id), ['solo']);
  assert.deepEqual(lastCtx!.existing.watch, []);
  assert.equal((await call('POST', '/voice/text', { ...solo, groupId: 'g1' }, vk.token)).status, 403);
  await ok('POST', '/voice/text', solo, T2);
  assert.ok(!lastCtx!.existing.tasks.some((t) => t.id === 'solo'), 'личные команды разных аккаунтов изолированы');
  const v = await ok('POST', '/voice', { groupId: 'g1', today: '2026-09-26', now: '12:00', audio: Buffer.from('m4a').toString('base64') }, T2);
  assert.equal(v.transcript, 'хочу наушники');
  assert.deepEqual([v.spend.charged, v.spend.left, v.spend.limit], [false, 3, 3]);
  assert.equal(v.left, 3, '«не понял» лимит не тратит');
  assert.match(parsed.at(-1)!, /people=Саша \| tasks=3 \| wishes=0/);
  assert.equal((await call('POST', '/voice/text', { groupId: 'nope', today: '2026-09-26', now: '12:00', text: 'x' }, T2)).status, 403);
  const vt2 = (text: string) => ok('POST', '/voice/text', { groupId: 'g1', today: '2026-09-26', now: '12:00', text }, T2);
  const bread = await vt2('купить хлеб');
  assert.equal(bread.left, 2);
  assert.deepEqual([bread.spend.charged, bread.spend.left, bread.spend.limit], [true, 2, 3]);
  await ok('POST', '/voice/rate', { id: bread.cmdId, good: false, wish: 'в список покупок' }, T2);
  assert.equal((await vt2('непонятно что')).left, 2, 'непонятая фраза лимит не тратит');
  assert.equal((await vt2('купить молоко')).left, 1);
  assert.equal((await vt2('купить сыр')).left, 0);
  const lim = await call('POST', '/voice/text', { groupId: 'g1', today: '2026-09-26', now: '12:00', text: 'ещё' }, T2);
  assert.equal(lim.status, 429);
  assert.equal(lim.json.error, 'daily_limit');
  assert.deepEqual(await ok('GET', '/voice/quota', undefined, T2), { limit: 3, used: 3, left: 0 }, 'S6: лимит исчерпан');
  assert.equal((await call('POST', '/voice/text', { groupId: 'g1', today: '2026-09-26', now: '12:00', text: 'ещё' })).status, 401, 'без входа нельзя');

  /* ---------- исключение: его дела в группе удаляются, хотелки остаются у него ---------- */
  await ops(T2, { op: 'wish.put', wish: { id: 'w2', title: 'Кофемолка', note: '', link: '', receivedAt: null } });
  assert.equal((await ops(T1, { op: 'group.remove', id: 'g1', userId: masha.me.id }))[0].ok, true);
  const s4 = await ok('POST', '/sync', {}, T1);
  assert.deepEqual(g1(s4).map((i: any) => i.id).sort(), ['m1', 't1', 't5'], 'дело Маши удалено');
  assert.equal(s4.users.length, 1);
  assert.equal(s4.wishes[masha.me.id], undefined, 'хотелки Маши Саше больше не видны');
  const s5 = await ok('POST', '/sync', {}, T2);
  assert.equal(s5.groups.length, 0);
  assert.deepEqual(s5.wishes[masha.me.id].map((w: any) => w.title), ['Кофемолка'], 'свои хотелки у Маши на месте');
  // После исключения у группы новый код, старый не работает — сама Маша вернуться не может
  const code2 = s4.groups[0].inviteCode as string;
  assert.match(code2, /^[A-Z0-9]{6}$/);
  assert.notEqual(code2, code, 'код группы сменился');
  assert.equal((await ops(T2, { op: 'group.join', code }))[0].error, 'bad_code', 'по старому коду не вернуться');
  assert.equal(await store.getKey(`invite#${code}`), null);
  assert.equal(await store.getKey(`invite#${code2}`), 'g1');
  assert.equal((await ok('POST', '/sync', {}, T2)).groups.length, 0);

  /* ---------- выход последнего и удаление аккаунта ---------- */
  const selected = { selectOnly: true, marks: {} };
  await ops(T2, { op: 'group.create', group: { id: 'g2', name: 'Друзья', category: 'friends' }, access: selected });
  const g2 = (await ok('POST', '/sync', {}, T2)).groups[0];
  assert.deepEqual(g2.selectOnly, [masha.me.id]);
  const preview = { op: 'group.preview', code: g2.inviteCode.toLowerCase() };
  const accept = { op: 'group.accept', code: g2.inviteCode, id: 'g2', access: { selectOnly: true, marks: { t1: true } } };
  assert.deepEqual((await ops(T1, preview))[0].preview,
    { id: 'g2', name: 'Друзья', category: 'friends', count: 1, member: false, ...selected });
  assert.equal((await ops(T1, { ...accept, id: 'g1' }))[0].error, 'bad_code');
  assert.deepEqual((await store.getGroup('g2'))?.memberIds, [masha.me.id], 'просмотр и ошибка не меняют членство');
  assert.equal((await ok('POST', '/sync', {}, T2)).wishes[sasha.me.id], undefined);
  assert.equal((await ops(T1, accept))[0].group.inviteCode, '');
  const visibleToOther = async () => (await ok('POST', '/sync', {}, T2)).tasks.filter((t: any) => t.createdBy === sasha.me.id).map((t: any) => t.id).sort();
  assert.deepEqual(await visibleToOther(), ['t1'], 'при первой синхронизации видны только отмеченные дела');
  assert.equal((await ops(T1, preview))[0].preview.member, true);
  await ops(T1, { ...accept, access: { selectOnly: false, marks: {} } });
  assert.deepEqual(await visibleToOther(), ['t1'], 'повторное открытие приглашения не меняет доступ');
  const edit = { op: 'group.access', id: 'g2', previous: accept.access, access: { selectOnly: false, marks: { t1: false } } };
  assert.equal((await ops(T1, edit))[0].group.inviteCode, '', 'обычный участник не получает код при сохранении');
  assert.deepEqual(await visibleToOther(), ['t5'], 'все, кроме скрытых, после сохранения');
  assert.equal((await ops(T1, { ...edit, access: selected }))[0].error, 'access_changed');
  assert.deepEqual(await visibleToOther(), ['t5'], 'устаревший черновик не меняет доступ');
  assert.equal((await ops(T1, { ...edit, previous: edit.access, access: accept.access }))[0].ok, true);
  assert.deepEqual(await visibleToOther(), ['t1'], 'возврат в режим только выбранных');
  // Сам вышел — код не меняется, можно вернуться по нему же
  assert.equal((await ops(T1, { op: 'group.leave', id: 'g2' }))[0].ok, true);
  assert.deepEqual((await ops(T1, preview))[0].preview.marks, { t1: true });
  assert.equal((await ops(T1, { ...accept, access: { selectOnly: false, marks: { t1: false } } }))[0].ok, true);
  assert.deepEqual(await visibleToOther(), ['t5'], 'повторное вступление с явным исключением из режима «Все»');
  const mashaId = masha.me.id as string;
  assert.ok((await store.listLog<any>('ratings', '', 50)).some((r) => r.value.userId === mashaId));
  await ok('DELETE', '/me', undefined, T2);
  assert.ok(!(await store.listLog<any>('ratings', '', 50)).some((r) => r.value.userId === mashaId), 'оценки удаляются вместе с аккаунтом');
  assert.equal((await call('GET', '/me', undefined, T2)).status, 401);
  const s6 = await ok('POST', '/sync', {}, T1);
  const g2now = s6.groups.find((g: any) => g.id === 'g2');
  assert.equal(g2now.ownerId, sasha.me.id, 'группа перешла Саше');
  assert.equal((await call('POST', '/auth/login', { email: 'masha@example.ru', password: 'new-secret-456' })).status, 401);
  await ops(T1, { op: 'group.leave', id: 'g2' });
  assert.equal(await store.getGroup('g2'), null, 'пустая группа удалена');
  assert.equal(await store.getKey(`invite#${g2.inviteCode}`), null);

  await app.close();
  console.log(`✓ ${name}: все проверки пройдены`);
}

await scenario('память', new MemoryStore());
const fake = await startFakeDocApi();
const ydb = new YdbStore({ endpoint: fake.url, accessKeyId: 'test', secretAccessKey: 'test' });
await ydb.ensureTables(() => {});
await scenario('YDB (поддельный Document API)', ydb);
fake.server.close();
console.log(`  операций Document API: ${fake.calls.length} (${[...new Set(fake.calls)].join(', ')})`);

/* ---------- VK ID: куда сервер может вернуть билет ---------- */
// Схему exp+… (dev-клиент Expo) может объявить любое приложение, поэтому в продакшене — только схема приложения
{
  const saved = { isProd: config.isProd, vkClientId: config.vkClientId };
  config.vkClientId ||= 'test-vk';
  const app = await buildApp({ store: new MemoryStore() });
  // PKCE и state приложения передаём на случай, если /auth/vk/start их требует; иначе они игнорируются
  const start = async (redirect: string) => {
    const q = new URLSearchParams({ redirect, code_challenge: 'A'.repeat(43), code_challenge_method: 'S256', state: 'B'.repeat(22) });
    const r = await app.inject({ method: 'GET', url: `/auth/vk/start?${q}` });
    return r.statusCode === 400 ? JSON.parse(r.body).error : r.statusCode;
  };
  const own = `${config.appScheme}://auth`;
  try {
    for (const isProd of [false, true]) {
      config.isProd = isProd;
      assert.equal(await start(own), 302, `схема приложения, isProd=${isProd}`);
      assert.equal(await start(`${config.appScheme}evil://auth`), 'bad_redirect', `похожая схема, isProd=${isProd}`);
      assert.equal(await start('https://evil.example/'), 'bad_redirect', `чужой сайт, isProd=${isProd}`);
    }
    config.isProd = false;
    assert.equal(await start('exp+kstati://auth'), 302, 'dev-клиент Expo вне продакшена');
    config.isProd = true;
    assert.equal(await start('exp+kstati://auth'), 'bad_redirect', 'в продакшене exp+… не принимается');
    assert.equal(await start('exp+evil://x'), 'bad_redirect', 'в продакшене exp+… не принимается');
  } finally {
    Object.assign(config, saved);
    await app.close();
  }
  console.log('✓ VK ID: адрес возврата проверяется');
}
