// node scripts/ui-auth.mjs dist-web. Без реальных запросов к серверу и отправки писем.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });

async function checkAuth(width, theme, finish) {
  const page = await browser.newPage({
    viewport: { width, height: width === 390 ? 720 : 640 }, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
  });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let sent = 0, verified = 0, signIns = 0;
  const me = { id: 'test', name: 'Тест' };
  let online = !!finish;
  let prefs = null;
  let completed = '';
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() === 'POST') {
      const reply = (json, status = 200) => route.fulfill({ status, headers, json });
      if (finish && url.pathname.endsWith('/auth/' + finish)) {
        const body = req.postDataJSON();
        if (!body.email || !body.code || !body.password || (finish === 'register' && !body.name)) return route.abort();
        completed = finish;
        return reply({ token: 'local-only', me });
      }
      if (url.pathname.endsWith('/auth/email/code')) { sent++; return reply({ ok: true }); }
      if (url.pathname.endsWith('/auth/email/verify')) {
        verified++;
        if (!finish && verified === 1) return reply({ error: 'code_invalid', message: 'Ошибка тестового кода' }, 400);
        if (verified === 3) return reply({ error: 'code_expired', message: 'Срок кода истёк' }, 400);
        return reply({ ok: true });
      }
      if (url.pathname.endsWith('/auth/login')) {
        signIns++;
        if (signIns === 1) return reply({ error: 'invalid_login', message: 'Отказ при входе' }, 401);
        return reply({ token: 'local-only', me });
      }
      if (url.pathname.endsWith('/sync') && online) {
        await new Promise(resolve => setTimeout(resolve, 580));
        return reply({ me, users: [me], groups: [], revs: { groups: {}, owners: { test: 1 } }, items: {}, tasks: [],
          wishes: { test: [] }, notes: { test: { topics: [], ideas: [], links: [] } }, prefs });
      }
      if (url.pathname.endsWith('/ops')) {
        const { ops } = req.postDataJSON();
        for (const op of ops) if (op.op === 'prefs') prefs = { reminders: op.reminders, overrides: op.overrides };
        return reply({ results: ops.map(() => ({ ok: true })) });
      }
      return route.abort();
    }
    if (url.origin !== origin) return route.abort();
    const file = path.resolve(dir, '.' + (url.pathname === '/login' ? '/index.html' : decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  const byText = text => page.getByText(text, { exact: true }).last();
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).last();
  const tap = async name => { await button(name).tap(); await page.waitForTimeout(130); };
  const email = page.getByPlaceholder('Почта');
  const pass = page.getByPlaceholder('Пароль', { exact: true });
  const code = page.locator('input[aria-label^="Код из письма"]');
  const snap = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'auth-' + name + '-' + width + '-' + theme + '.png') });
  };
  const sample = 'QaTest-' + Math.random().toString(36).slice(2) + '!8';
  try {
    await page.goto(origin + '/login');
    await email.waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (finish) {
      await tap(finish === 'register' ? 'Создать аккаунт' : 'Забыли пароль?');
      await email.fill('example@example.com');
      await tap('Получить код');
      await code.fill('112233');
      if (finish === 'register') await page.getByPlaceholder('Имя').fill('Тест');
      await page.getByPlaceholder(finish === 'register' ? 'Пароль' : 'Новый пароль', { exact: true }).fill(sample);
      await page.getByPlaceholder('Повторите пароль').fill(sample);
      await tap(finish === 'register' ? 'Создать аккаунт' : 'Сохранить и войти');
      await page.waitForURL('**/home');
      await byText('Создать группу').waitFor();
      assert.equal(completed, finish);
      assert.equal(verified, 1);
      assert.equal(sent, 1);
      assert.deepEqual(errors, []);
      console.log('PASS auth', finish, width, theme);
      return;
    }
    await page.waitForTimeout(370);
    await snap('login');
    if (width === 390) {
      const submit = await button('Войти').boundingBox();
      assert.equal(Math.round(submit.y), 254);
      assert.equal(submit.height, 46);
      const create = await button('Создать аккаунт').boundingBox();
      assert.equal(Math.round(create.y), 658);
      assert.equal(create.height, 44);
    }
    const field = await pass.boundingBox();
    const forgot = await button('Забыли пароль?').boundingBox();
    assert.ok(forgot.y >= field.y + field.height - 1);
    assert.equal((await button('Войти').boundingBox()).x, 16);
    await tap('Войти');
    await byText('Укажите почту.').waitFor();
    assert.equal(await email.evaluate(e => e === document.activeElement), true);
    await byText('Введите пароль.').waitFor();
    await email.fill('invalid@@example.com');
    await tap('Войти');
    await page.getByText(/^Проверьте адрес/).waitFor();
    assert.equal(signIns, 0);
    await email.fill(width === 320 ? 'sample-with-long-address-for-mobile@example.com' : 'sample@example.com');
    await pass.fill(sample);
    await tap(/^Показать пароль/i);
    assert.equal(await pass.evaluate(e => e.type), 'text');
    await tap(/^Скрыть пароль/i);
    assert.equal(await pass.evaluate(e => e.type), 'password');
    await tap('Войти');
    await byText('Отказ при входе').waitFor();
    await tap('Создать аккаунт');
    await button('Получить код').waitFor();
    await snap('register');
    await tap('Получить код');
    await code.waitFor();
    await snap('code');
    const address = await page.getByText(/@example.com$/, { exact: true }).last().boundingBox();
    assert.ok(address.x >= 0 && address.x + address.width <= width);
    if (width === 320) assert.ok(address.height > 32);
    assert.equal(sent, 1);
    await tap('Изменить почту');
    await tap('Получить код');
    await code.waitFor();
    assert.equal(sent, 1);
    await code.fill('000 111');
    await byText('Ошибка тестового кода').waitFor();
    await snap('invalid');
    await code.fill('112233');
    await page.getByPlaceholder('Имя').waitFor();
    await snap('password');
    await tap('Создать аккаунт');
    await byText('Введите имя.').waitFor();
    await page.getByPlaceholder('Имя').fill('Тест');
    await page.getByPlaceholder('Пароль', { exact: true }).fill('x');
    await tap('Создать аккаунт');
    await byText('Нужно хотя бы 8 символов.').waitFor();
    await page.getByPlaceholder('Пароль', { exact: true }).fill(sample);
    const repeated = page.getByPlaceholder('Повторите пароль');
    await repeated.fill(sample.slice(0, 4));
    assert.equal(await byText('Пароли не совпадают').count(), 0);
    await repeated.blur();
    await byText('Пароли не совпадают').waitFor();
    await page.getByPlaceholder('Повторите пароль').fill('x');
    await byText('Пароли не совпадают').waitFor();
    await page.getByPlaceholder('Повторите пароль').fill(sample);
    await byText('Пароли не совпадают').waitFor({ state: 'hidden' });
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
    if (width === 390) await page.setViewportSize({ width, height: 844 });
    await pass.fill(sample);
    await tap('Войти');
    await page.waitForURL('**/home');
    assert.equal(signIns, 2);
    await button('Повторить').waitFor();
    await page.getByText(/^На этом устройстве ещё нет копии/).waitFor();
    assert.equal(await byText('Создать группу').count(), 0);
    await snap('offline');
    online = true;
    await tap('Повторить');
    await byText('Загружаем записи…').waitFor();
    await snap('loading');
    await byText('Создать группу').waitFor();
    await byText('Создать группу').waitFor();
    await snap('home');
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
  await Promise.all([checkAuth(390, 'light', 'register'), checkAuth(320, 'dark', 'reset')]);
} finally {
  await browser.close();
}
