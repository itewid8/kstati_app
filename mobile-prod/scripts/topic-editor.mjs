// Запуск после expo export -p web. Нужны playwright-core и Chrome.
// node scripts/topic-editor.mjs dist-web
import { holdRow } from './hold-row.mjs';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';
const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://editor.test';
const key = 'kstati:kstati-state';
const standard = '# План\n- [ ] Билеты\n- [x] Отель\n1. Утро\n- Парк';
async function check(browser, width, colorScheme, mode) {
  const height = width === 320 ? 640 : 844;
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme, serviceWorkers: 'block' });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.join(dir, route.request().isNavigationRequest() ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(dir + '/')) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(({ key, mode, standard, theme }) => {
    if (localStorage.getItem(key)) return;
    const me = { id: 'owner', name: 'Автор' };
    const guest = { id: 'guest', name: 'Гость' };
    const createdAt = new Date().toISOString();
    const group = { id: 'group', name: 'Семья', ownerId: me.id, memberIds: [me.id, guest.id], adminIds: [], category: 'family' };
    const topic = { id: 'trip', title: mode === 'long' ? 'Маршрут по городу и поездка за город '.repeat(2) : 'Поездка',
      ownerId: mode === 'shared' ? guest.id : me.id, groupIds: [group.id], createdAt,
      body: mode === 'empty' ? '' : mode === 'long' ? 'План дня '.repeat(32) : standard };
    const ideas = mode === 'roundtrip' ? [
      { id: 'n1', text: standard, ownerId: me.id, topicId: null, createdAt, updatedAt: createdAt },
    ] : [];
    const state = { session: { token: 'local-only' }, me, users: [me, guest], groups: [group], currentGroupId: group.id, topics: [topic], ideas, theme };
    localStorage.setItem(key, JSON.stringify({ state, version: 6 }));
  }, { key, mode, standard, theme: colorScheme });
  try {
    if (mode === 'roundtrip') {
      await page.goto(origin + '/ideas');
      const title = page.getByText('План', { exact: true }).first();
      await title.waitFor({ timeout: 9000 });
      // Справа вместо даты появляется отметка. Сверяем фактические границы букв, а не ширину свободной области.
      await page.evaluate(() => document.fonts.ready);
      const textBox = () => title.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const {x, y, width, height} = range.getBoundingClientRect();
        return {x, y, width, height};
      });
      const position = await textBox();
      assert.equal(await page.getByRole('button', { name: 'Выбрать', exact: true }).count(), 0);
      await holdRow(page, page.getByRole('button', { name: /^План/ }).first());
      await page.getByRole('checkbox', { name: /^План/, checked: true }).first().waitFor();
      assert.deepEqual(await textBox(), position);
      await page.getByRole('button', { name: /^Отменить выбор/ }).last().tap();
      await page.getByRole('button', { name: /^План/ }).first().tap();
      const editor = page.locator('[contenteditable=true]').last();
      await editor.waitFor();
      const more = page.getByRole('button', { name: 'Ещё', exact: true }).last();
      await more.tap();
      await page.getByText('Другие действия', { exact: true }).last().tap();
      await page.getByText('Создать папку из заметки', { exact: true }).last().tap();
      const open = page.getByRole('button', { name: 'Открыть папку' });
      await open.waitFor();
      await more.tap();
      await page.getByText('Вернуть в заметки', { exact: true }).last().tap();
      await open.waitFor({ state: 'hidden' });
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).state.ideas[0].topicId == null, key);
      const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).state, key);
      assert.equal(state.ideas[0].text, standard);
      assert.deepEqual(state.topics.map(t => t.id), ['trip']);
      assert.deepEqual(errors, []);
      console.log('PASS', mode, width, colorScheme);
      return;
    }
    await page.goto(origin + '/ideas/trip');
    await page.getByRole('button', { name: 'Назад', exact: true }).last().waitFor({ timeout: 9000 });
    const lines = page.locator('textarea');
    const button = name => page.getByRole('button', { name, exact: true }).last();
    const done = button('Готово');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-' + [mode,width,colorScheme].join('-') + '.png' });
    if (mode === 'shared') {
      await page.getByText('Билеты', { exact: true }).last().tap();
      assert.equal(await lines.count(), 0);
      assert.equal(await done.count(), 0);
    } else {
      const index = mode === 'list' ? 1 : 0;
      const line = lines.nth(index);
      await line.tap();
      await page.evaluate(h => {
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: h });
        window.visualViewport.dispatchEvent(new Event('resize'));
      }, height - 290);
      await page.keyboard.press('End');
      if (mode === 'long') {
        const original = await line.inputValue();
        const at = await line.evaluate(el => el.selectionStart);
        assert(at > 0 && at < original.length);
        await page.keyboard.insertText('проверка');
        assert.equal(await line.inputValue(), original.slice(0, at) + 'проверка' + original.slice(at));
        await line.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
      }
      await page.keyboard.insertText(' сюда');
      await done.waitFor();
      await page.waitForFunction(h => Array.from(document.querySelectorAll('[role=button]')).some(el => el.innerText === 'Готово' && el.getBoundingClientRect().bottom <= h), height - 290);
      assert((await line.inputValue()).endsWith(' сюда'));
      if (mode === 'list') {
        await button('Жирный').tap();
        assert(await line.evaluate(el => document.activeElement === el));
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await lines.nth(5).waitFor();
        await page.waitForFunction(() => document.activeElement === document.querySelectorAll('textarea')[2]);
        await page.keyboard.insertText('Музей');
        assert.equal(await lines.nth(2).inputValue(), 'Музей');
        // Виртуальная клавиатура Android может прислать только beforeinput без Backspace.
        await lines.nth(2).evaluate(el => {
          el.setSelectionRange(0, 0);
          el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
        });
        await page.waitForFunction(() => document.querySelectorAll('[role=checkbox]').length === 2);
        await button('Чек-лист').tap();
        await page.getByRole('checkbox', { name: 'Музей' }).waitFor();
        assert(await lines.nth(2).evaluate(el => document.activeElement === el));
      }
      if (mode === 'long') assert(await line.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
      await done.tap();
      await done.waitFor({ state: 'hidden' });
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).state.topics[0].body.includes('сюда'), key);
      const value = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).state.topics[0].body, key);
      if (mode === 'list') assert.equal(value, standard.replace('Билеты', '**Билеты сюда**\n- [ ] Музей'));
      await page.reload();
      await line.waitFor({ timeout: 8000 });
      assert((await line.inputValue()).endsWith('сюда'));
    }
    assert.deepEqual(errors, []);
    console.log('PASS', mode, width, colorScheme);
  } catch (e) {
    console.log('FAIL', mode, width, colorScheme, e.message, errors);
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [320, 390]) for (const theme of ['light', 'dark']) {
      await Promise.all(['list', 'empty', 'long', 'shared', 'roundtrip'].map(mode => check(browser, width, theme, mode)));
    }
  } finally {
    await browser.close();
  }
})();
