// node scripts/ui-auth.mjs dist-web. Без реальных запросов к серверу и отправки писем.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });

async function checkAuth(width, theme) {
  const page = await browser.newPage({
    viewport: { width, height: width === 390 ? 720 : 640 }, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let sent = 0, verified = 0;
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() === 'POST') {
      const reply = (json, status = 200) => route.fulfill({ status, headers, json });
      if (url.pathname.endsWith('/auth/email/code')) { sent++; return reply({ ok: true }); }
      if (url.pathname.endsWith('/auth/email/verify')) {
        verified++;
        if (verified === 1) return reply({ error: 'code_invalid', message: 'Ошибка тестового кода' }, 400);
        if (verified === 3) return reply({ error: 'code_expired', message: 'Срок кода истёк' }, 400);
        return reply({ ok: true });
      }
      if (url.pathname.endsWith('/auth/login')) return reply({ error: 'invalid_login', message: 'Отказ при входе' }, 401);
      return route.abort();
    }
    if (url.origin !== origin) return route.abort();
    const file = path.resolve(dir, '.' + (url.pathname === '/login' ? '/index.html' : decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  const byText = text => page.getByText(text, { exact: true }).last();
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).last();
  const tap = async name => { await button(name).tap(); await page.waitForTimeout(130); };
  const email = page.getByPlaceholder('name@example.com');
  const pass = page.getByPlaceholder('Введите пароль');
  const code = page.locator('input[aria-label^="Код из письма"]');
  const snap = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'auth-' + name + '-' + width + '-' + theme + '.png') });
  };
  const sample = 'QaTest-' + Math.random().toString(36).slice(2) + '!8';
  try {
    await page.goto(origin + '/login');
    await email.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(370);
    await snap('login');
    const label = await byText('Пароль').boundingBox();
    const forgot = await button('Забыли пароль?').boundingBox();
    assert.ok(Math.abs(label.y + label.height / 2 - forgot.y - forgot.height / 2) < 2);
    assert.equal((await button('Войти').boundingBox()).x, width === 390 ? 24 : 18);
    assert.equal(await button('Войти').isDisabled(), true);
    await email.fill('sample@example.com');
    await pass.fill(sample);
    await tap(/^Показать пароль/i);
    assert.equal(await pass.evaluate(e => e.type), 'text');
    await tap(/^Скрыть пароль/i);
    assert.equal(await pass.evaluate(e => e.type), 'password');
    await tap('Войти');
    await byText('Отказ при входе').waitFor();
    await tap('Создать аккаунт');
    await byText('На эту почту придёт код для подтверждения адреса.').waitFor();
    await snap('register');
    await tap('Получить код');
    await code.waitFor();
    await snap('code');
    assert.equal(sent, 1);
    await tap('Изменить почту');
    await tap('Получить код');
    await code.waitFor();
    assert.equal(sent, 1);
    await code.fill('000 111');
    await byText('Ошибка тестового кода').waitFor();
    await snap('invalid');
    await code.fill('112233');
    await page.getByPlaceholder('Как вас называть?').waitFor();
    await snap('password');
    await page.getByPlaceholder('Как вас называть?').fill('Тест');
    await page.getByPlaceholder('Придумайте пароль').fill(sample);
    await page.getByPlaceholder('Ещё раз').fill('x');
    await byText('Пароли не совпадают').waitFor();
    await page.getByPlaceholder('Ещё раз').fill(sample);
    assert.equal(await button('Создать аккаунт').isDisabled(), false);
    await tap('Вернуться ко входу');
    assert.equal(await pass.inputValue(), '');
    await tap('Забыли пароль?');
    await snap('reset');
    await tap('Получить код');
    await code.waitFor();
    assert.equal(sent, 2);
    await code.fill('445566');
    await byText('Срок кода истёк').waitFor();
    await tap('Отправить ещё раз');
    assert.equal(sent, 3);
    await code.fill('778899');
    await byText('Новый пароль').waitFor();
    await snap('new');
    await tap('Назад');
    await code.waitFor();
    await tap('Назад');
    await email.waitFor();
    await tap('Назад');
    await pass.waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS auth', width, theme);
  } catch (error) {
    console.error('auth', width, theme, sent, verified, errors, error.message.slice(0, 200));
    await snap('failed');
    throw error;
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 320]) await Promise.all(['light', 'dark'].map(theme => checkAuth(width, theme)));
} finally {
  await browser.close();
}
