/**
 * Вход и аккаунты.
 *   Почта: регистрация по коду из письма + пароль; вход по паролю; «забыли пароль» — код из письма и новый пароль.
 *   VK ID: OAuth 2.1 с PKCE. Приложение открывает /auth/vk/start в браузере, VK возвращает человека
 *     на /auth/vk/callback, сервер обменивает код, создаёт сессию и отправляет в приложение
 *     kstati://auth?state=…&ticket=…; приложение меняет билет на токен через /auth/vk/finish,
 *     предъявляя code_verifier, SHA-256 от которого оно передало в /auth/vk/start.
 *   Токен — JWT (HS256) на 90 дней, в заголовке X-Kstati-Token (или Authorization: Bearer … локально)
 */
import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from './config.js';
import { hasPlan } from './subs.js';
import { sendMail, mailConfigured } from './mail.js';
import { publicUser, type Store, type User } from './store/index.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

/* ---------- пароли ---------- */

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 32);
  return `s1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string | undefined): Promise<boolean> {
  if (!stored?.startsWith('s1$')) return false;
  const [, s, h] = stored.split('$');
  const hash = await scrypt(pw, Buffer.from(s, 'base64'), 32);
  const want = Buffer.from(h, 'base64');
  return hash.length === want.length && timingSafeEqual(hash, want);
}

/* ---------- токены ---------- */

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const TOKEN_DAYS = 90;

/** scope 'admin' — вход на страницу подписок (src/subs.ts): только паролем и на час */
export function signToken(userId: string, scope?: 'admin'): string {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const ttl = scope === 'admin' ? 3600 : TOKEN_DAYS * 86400;
  const body = b64url(JSON.stringify({ sub: userId, iat: now, exp: now + ttl, ...(scope && { scope }) }));
  const sig = b64url(createHmac('sha256', config.jwtSecret).update(`${head}.${body}`).digest());
  return `${head}.${body}.${sig}`;
}

/** id аккаунта из токена; scope 'admin' — только из токена страницы подписок */
export function verifyToken(token: string, scope?: 'admin'): string | null {
  return tokenClaims(token, scope)?.sub ?? null;
}

/** Проверенные поля токена: чей и когда выдан */
function tokenClaims(token: string, scope?: 'admin'): { sub: string; iat: number } | null {
  const [head, body, sig] = token.split('.');
  if (!head || !body || !sig) return null;
  const want = b64url(createHmac('sha256', config.jwtSecret).update(`${head}.${body}`).digest());
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (typeof p.sub !== 'string' || typeof p.exp !== 'number' || p.exp * 1000 < Date.now()) return null;
    if (scope && p.scope !== scope) return null;
    return { sub: p.sub, iat: typeof p.iat === 'number' ? p.iat : 0 };
  } catch {
    return null;
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Кто делает запрос. Нет или неверный токен — 401 */
export async function requireUser(req: FastifyRequest, store: Store, scope?: 'admin'): Promise<User> {
  // Яндекс Serverless Containers забирает заголовок Authorization себе (ждёт там IAM-токен и отвечает 403),
  // поэтому приложение шлёт токен в X-Kstati-Token. Authorization: Bearer оставлен для локальной отладки и curl.
  const x = req.headers['x-kstati-token'];
  const h = req.headers.authorization ?? '';
  const token = (Array.isArray(x) ? x[0] : x) || (h.startsWith('Bearer ') ? h.slice(7) : '');
  const claims = token ? tokenClaims(token, scope) : null;
  const user = claims ? await store.getUser(claims.sub) : null;
  // Пароль меняли или сбрасывали после выдачи токена — старые входы больше не действуют
  if (!user || (user.tokensAfter && claims!.iat < user.tokensAfter)) throw new HttpError(401, 'unauthorized');
  return user;
}

/** Что приложение получает о себе */
export const meView = (u: User) => ({
  ...publicUser(u),
  email: u.email ?? null,
  hasPassword: !!u.passHash,
  vk: !!u.vkId,
  /** Подписка: до даты или бессрочно (until: null); нет или истекла — null */
  plan: u.plan && hasPlan(u) ? { until: u.plan.until } : null,
});

/* ---------- коды из писем ---------- */

const normEmail = (e: string) => e.trim().toLowerCase();
const codeHash = (email: string, code: string) => createHash('sha256').update(`${email}|${code}|${config.jwtSecret}`).digest('hex');
type CodeRec = { hash: string };
const CODE_TTL = 15 * 60;

async function sendCode(store: Store, purpose: 'register' | 'reset', email: string): Promise<string | undefined> {
  // Не чаще раза в минуту на адрес
  if (await store.getTemp(`cooldown#${purpose}#${email}`)) throw new HttpError(429, 'too_often', 'Код уже отправлен, подождите минуту');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await store.putTemp(`code#${purpose}#${email}`, { hash: codeHash(email, code) } satisfies CodeRec, CODE_TTL);
  // Новый код — новые 5 попыток
  await store.deleteCounter(`codetry#${purpose}#${email}`);
  await store.putTemp(`cooldown#${purpose}#${email}`, 1, 60);
  const subject = purpose === 'register' ? `Код для регистрации: ${code}` : `Код для сброса пароля: ${code}`;
  const text =
    purpose === 'register'
      ? `Ваш код для регистрации в «Кстати»: ${code}\n\nКод действует 15 минут. Если вы не регистрировались — просто проигнорируйте письмо.`
      : `Ваш код для сброса пароля в «Кстати»: ${code}\n\nКод действует 15 минут. Если вы не запрашивали сброс — просто проигнорируйте письмо, пароль останется прежним.`;
  await sendMail(email, subject, text);
  // На Mac без почты код возвращается в ответе — чтобы проверять без писем
  return !config.isProd && !mailConfigured() ? code : undefined;
}

/** Проверить код. consume — погасить его (регистрация, сброс); без него только проверка (экран ввода кода) */
async function checkCode(store: Store, purpose: 'register' | 'reset', email: string, code: string, consume = true) {
  const key = `code#${purpose}#${email}`;
  const rec = await store.getTemp<CodeRec>(key);
  if (!rec) throw new HttpError(400, 'code_expired', 'Код устарел — запросите новый');
  // Попытки — атомарным счётчиком: параллельные запросы не получат больше 5
  if ((await store.incrUpTo(`codetry#${purpose}#${email}`, 5, CODE_TTL)) === null) {
    await store.deleteTemp(key);
    throw new HttpError(400, 'code_expired', 'Слишком много попыток — запросите новый код');
  }
  if (rec.hash !== codeHash(email, code.trim())) throw new HttpError(400, 'code_wrong', 'Неверный код');
  if (consume) {
    await store.deleteTemp(key);
    await store.deleteCounter(`codetry#${purpose}#${email}`);
  }
}

const Email = z.string().trim().toLowerCase().email().max(200);
const Password = z.string().min(8, 'Пароль — не короче 8 символов').max(200);
const Name = z.string().trim().min(1).max(40);

/* ---------- VK ID ---------- */

const pkce = () => {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
};

/** verifier — наш PKCE с VK; appChallenge и appState — PKCE и state приложения, начавшего вход */
type VkState = { verifier: string; redirect: string; appChallenge: string; appState: string };
/** Билет для /auth/vk/finish: отдаст токен только тому, у кого code_verifier к appChallenge */
type VkTicket = { userId: string; appChallenge: string };

async function vkExchange(code: string, verifier: string, deviceId: string, state: string) {
  const redirectUri = `${config.publicUrl}/auth/vk/callback`;
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: config.vkClientId,
    device_id: deviceId,
    redirect_uri: redirectUri,
    state,
  });
  const tokRes = await fetch('https://id.vk.com/oauth2/auth', { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
  const tok = (await tokRes.json()) as { access_token?: string; user_id?: number | string; error?: string; error_description?: string };
  if (!tok.access_token) throw new Error(`VK обмен кода: ${tok.error ?? tokRes.status} ${tok.error_description ?? ''}`);
  const infoRes = await fetch('https://id.vk.com/oauth2/user_info', {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.vkClientId, access_token: tok.access_token }),
    signal: AbortSignal.timeout(10_000),
  });
  const info = (await infoRes.json()) as { user?: { user_id?: string | number; first_name?: string; email?: string; sex?: number } };
  const u = info.user ?? {};
  return {
    vkId: String(u.user_id ?? tok.user_id ?? ''),
    name: (u.first_name ?? '').trim(),
    email: u.email ? normEmail(u.email) : undefined,
    gender: u.sex === 1 ? ('f' as const) : u.sex === 2 ? ('m' as const) : undefined,
  };
}

/* ---------- маршруты ---------- */

/** Вход паролем. Ограничение перебора: 10 неудачных попыток за 15 минут на адрес (общее для приложения и /admin) */
export async function passwordLogin(store: Store, email: string, password: string): Promise<User> {
  const id = await store.getKey(`email#${email}`);
  const user = id ? await store.getUser(id) : null;
  // Каждая попытка сначала занимает место в атомарном счётчике: параллельные запросы не обойдут лимит
  const failKey = `loginfail#${email}`;
  if ((await store.incrUpTo(failKey, 10, 15 * 60)) === null) throw new HttpError(429, 'too_many', 'Слишком много попыток — подождите 15 минут или сбросьте пароль');
  if (!user || !(await verifyPassword(password, user.passHash))) throw new HttpError(401, 'bad_credentials', 'Неверная почта или пароль');
  await store.deleteCounter(failKey);
  return user;
}

export function registerAuth(app: FastifyInstance, store: Store) {
  const issue = (u: User) => ({ token: signToken(u.id), me: meView(u) });

  /** Шаг 1 регистрации или сброса: отправить код на почту */
  app.post('/auth/email/code', async (req) => {
    const { email, purpose } = z.object({ email: Email, purpose: z.enum(['register', 'reset']) }).parse(req.body);
    const exists = !!(await store.getKey(`email#${email}`));
    if (purpose === 'register' && exists) throw new HttpError(409, 'email_taken', 'Этот адрес уже зарегистрирован — войдите или сбросьте пароль');
    // Для сброса не выдаём, есть ли такой адрес: ответ одинаковый
    const devCode = purpose === 'reset' && !exists ? undefined : await sendCode(store, purpose, email);
    return { ok: true, ...(devCode && { devCode }) };
  });

  /** Проверка кода до ввода пароля: код остаётся действующим, неверные попытки считаются */
  app.post('/auth/email/verify', async (req) => {
    const b = z.object({ email: Email, purpose: z.enum(['register', 'reset']), code: z.string().max(12) }).parse(req.body);
    await checkCode(store, b.purpose, b.email, b.code, false);
    return { ok: true };
  });

  /** Шаг 2 регистрации: код + имя + пароль → аккаунт */
  app.post('/auth/register', async (req) => {
    const b = z.object({ email: Email, code: z.string(), name: Name, password: Password }).parse(req.body);
    await checkCode(store, 'register', b.email, b.code);
    const user: User = { id: randomUUID(), name: b.name, email: b.email, passHash: await hashPassword(b.password), createdAt: new Date().toISOString() };
    if (!(await store.claimKey(`email#${b.email}`, user.id))) throw new HttpError(409, 'email_taken', 'Этот адрес уже зарегистрирован');
    await store.putUser(user);
    return issue(user);
  });

  app.post('/auth/login', async (req) => {
    const b = z.object({ email: Email, password: z.string().max(200) }).parse(req.body);
    return issue(await passwordLogin(store, b.email, b.password));
  });

  /** Сброс пароля: код из письма + новый пароль → сразу вход */
  app.post('/auth/reset', async (req) => {
    const b = z.object({ email: Email, code: z.string(), password: Password }).parse(req.body);
    await checkCode(store, 'reset', b.email, b.code);
    const id = await store.getKey(`email#${b.email}`);
    const user = id ? await store.getUser(id) : null;
    if (!user) throw new HttpError(400, 'code_expired');
    user.passHash = await hashPassword(b.password);
    user.tokensAfter = Math.floor(Date.now() / 1000);
    await store.putUser(user);
    await store.deleteCounter(`loginfail#${b.email}`);
    return issue(user);
  });

  /** VK ID, шаг 1: браузер уходит на страницу входа VK */
  app.get('/auth/vk/start', async (req, reply: FastifyReply) => {
    if (!config.vkClientId) throw new HttpError(503, 'vk_disabled', 'Вход через VK ещё не настроен');
    // Билет уходит в приложение по kstati://, который может перехватить чужое приложение, поэтому вход
    // привязан к приложению, начавшему его (PKCE, RFC 7636, S256): без его code_verifier билет бесполезен
    const { redirect, code_challenge, state: appState } = z
      .object({
        redirect: z.string().max(300),
        code_challenge: z.string().regex(/^[\w-]{43}$/),
        code_challenge_method: z.literal('S256'),
        state: z.string().regex(/^[\w-]{16,128}$/),
      })
      .parse(req.query);
    if (!redirect.startsWith(`${config.appScheme}://`) && (config.isProd || !/^exp\+[\w-]+:\/\//.test(redirect))) throw new HttpError(400, 'bad_redirect');
    const state = randomBytes(24).toString('base64url');
    const { verifier, challenge } = pkce();
    await store.putTemp(`vk#${state}`, { verifier, redirect, appChallenge: code_challenge, appState } satisfies VkState, 10 * 60);
    const url = new URL('https://id.vk.com/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: config.vkClientId,
      redirect_uri: `${config.publicUrl}/auth/vk/callback`,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'email',
    }).toString();
    return reply.redirect(url.toString());
  });

  /** VK ID, шаг 2: VK вернул код — создаём или находим аккаунт и отправляем в приложение с билетом */
  app.get('/auth/vk/callback', async (req, reply: FastifyReply) => {
    const q = req.query as Record<string, string | undefined>;
    const st = q.state ? await store.getTemp<VkState>(`vk#${q.state}`) : null;
    if (!st) return reply.code(400).type('text/html; charset=utf-8').send('<p>Ссылка устарела. Вернитесь в приложение и попробуйте ещё раз.</p>');
    await store.deleteTemp(`vk#${q.state}`);
    // state приложения возвращается ему же: так оно отличит ответ на свой вход от подброшенной ссылки
    const back = (params: Record<string, string>) =>
      reply.redirect(`${st.redirect}${st.redirect.includes('?') ? '&' : '?'}${new URLSearchParams({ state: st.appState, ...params })}`);
    if (!q.code || !q.device_id) return back({ error: q.error ?? 'cancelled' });
    try {
      const vk = await vkExchange(q.code, st.verifier, q.device_id, q.state!);
      if (!vk.vkId) throw new Error('VK не вернул id');
      let userId = await store.getKey(`vk#${vk.vkId}`);
      // Та же почта уже зарегистрирована — привязываем VK к этому аккаунту (почта у VK подтверждена)
      if (!userId && vk.email) userId = await store.getKey(`email#${vk.email}`);
      let user = userId ? await store.getUser(userId) : null;
      if (!user) {
        user = { id: randomUUID(), name: vk.name || 'Без имени', gender: vk.gender, createdAt: new Date().toISOString() };
        if (vk.email && (await store.claimKey(`email#${vk.email}`, user.id))) user.email = vk.email;
      }
      if (!user.vkId) {
        user.vkId = vk.vkId;
        await store.claimKey(`vk#${vk.vkId}`, user.id);
      }
      await store.putUser(user);
      const ticket = randomBytes(24).toString('base64url');
      await store.putTemp(`ticket#${ticket}`, { userId: user.id, appChallenge: st.appChallenge } satisfies VkTicket, 120);
      return back({ ticket });
    } catch (e) {
      if (config.isProd) req.log.error('Ошибка входа VK ID');
      else req.log.error(e);
      return back({ error: 'vk_failed' });
    }
  });

  /** VK ID, шаг 3: приложение меняет одноразовый билет на токен, предъявляя code_verifier, с которым начинало вход */
  app.post('/auth/vk/finish', async (req) => {
    const { ticket, code_verifier } = z.object({ ticket: z.string().max(100), code_verifier: z.string().min(43).max(128) }).parse(req.body);
    const rec = await store.getTemp<VkTicket>(`ticket#${ticket}`);
    if (!rec?.userId || !rec.appChallenge) throw new HttpError(400, 'ticket_expired', 'Попробуйте войти ещё раз');
    // Билет одноразовый при любом исходе — перебирать verifier к одному билету нельзя
    await store.deleteTemp(`ticket#${ticket}`);
    const got = Buffer.from(createHash('sha256').update(code_verifier).digest('base64url'));
    const want = Buffer.from(rec.appChallenge);
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(400, 'ticket_expired', 'Попробуйте войти ещё раз');
    const user = await store.getUser(rec.userId);
    if (!user) throw new HttpError(400, 'ticket_expired');
    return issue(user);
  });

  app.get('/me', async (req) => meView(await requireUser(req, store)));

  /** Задать или сменить пароль (например, после входа через VK) */
  app.post('/me/password', async (req) => {
    const user = await requireUser(req, store);
    const b = z.object({ old: z.string().max(200).optional(), password: Password }).parse(req.body);
    if (user.passHash && !(await verifyPassword(b.old ?? '', user.passHash))) throw new HttpError(401, 'bad_credentials', 'Неверный текущий пароль');
    user.passHash = await hashPassword(b.password);
    // Все прежние входы (другие телефоны, украденный токен) — недействительны; этому телефону — новый токен
    user.tokensAfter = Math.floor(Date.now() / 1000);
    await store.putUser(user);
    return { ok: true, token: signToken(user.id) };
  });
}
