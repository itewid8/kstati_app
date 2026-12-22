// После expo export -p web, с playwright-core и Chrome: node scripts/ui-scale.mjs dist-web
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';

async function fixture(browser, width, scale, theme, solo = false) {
  const height = width === 320 ? 640 : 844;
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && /negative value|<svg> attribute/i.test(m.text())) errors.push(m.text());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/ideas', '/home'].includes(url.pathname) ? '/index.html' : decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript(({ uiScale, solo }) => {
    const me = { id: 'me', name: 'Автор' };
    const group = { id: 'g', name: 'Длинное название группы для проверки', ownerId: me.id, memberIds: [me.id], adminIds: [], category: 'family' };
    const createdAt = new Date().toISOString();
    const date = new Date().toLocaleDateString('sv-SE');
    const ideas = Array.from({ length: 18 }, (_, i) => ({
      id: 'n' + i, ownerId: me.id, topicId: null, text: 'Запись ' + i + '\nПодробности', createdAt, updatedAt: createdAt,
    }));
    const tasks = [{ id: 't', title: 'Йога', groupId: group.id, createdBy: me.id, people: [],
      date, time: '09:00', endTime: '10:00', createdAt }];
    const state = { session: { token: 'local-only' }, me, users: [me], groups: [group], currentGroupId: group.id,
      tasks, tasksView: 'week', calendarDate: date, ideas, uiScale, compactLists: true };
    if (solo) Object.assign(state, { groups: [], currentGroupId: null, tasks: [] });
    localStorage.setItem('kstati:kstati-state', JSON.stringify({ state, version: 6 }));
  }, { uiScale: scale, solo });
  return { page, errors, height };
}

async function check(browser, width, scale) {
  const { page, errors, height } = await fixture(browser, width, scale, width === 320 ? 'light' : 'dark');
  try {
    await page.goto(origin + '/ideas');
    const button = name => page.getByRole('button', { name, exact: true }).last();
    const row = await button(/^Запись 0(?:,|$)/).boundingBox();
    assert.equal(row?.height, scale === 75 ? 37 : 39);
    const note = await page.getByText('Запись 0', { exact: true }).first().evaluate(el => {
      const style = getComputedStyle(el);
      return [style.fontFamily, parseFloat(style.fontSize), parseFloat(style.lineHeight)];
    });
    assert.match(note[0], /Geist_400Regular/);
    assert.equal(note[1], Math.round(16 * scale / 10) / 10);
    assert.equal(note[2], Math.round(22 * scale / 100));
    // Длинная подпись группы может сокращаться, стрелка должна оставаться видимой.
    const checkArrow = async name => {
      const arrow = button(name).locator('svg');
      const size = Number(await arrow.getAttribute('width'));
      assert.ok(size >= 12);
      assert.equal((await arrow.boundingBox())?.width, size);
    };
    await checkArrow(/^Длинное название группы/);
    const mic = await button('Голосовая команда').boundingBox();
    assert.ok(mic && mic.height >= 44 && mic.y + mic.height <= height);
    await page.getByRole('tab', { name: 'Дела', exact: true }).tap();
    await page.getByRole('tab', { name: 'Дела', exact: true, selected: true }).waitFor();
    await checkArrow(/^Группа: Длинное название группы/);
    // Измеряем саму надпись в сетке. Крупный заголовок периода менялся и до исправления.
    const title = page.getByText('Йога', { exact: true }).first();
    for (const [view, base] of [['Неделя', 8], ['День', 12], ['Месяц', 6.5], ['Неделя', 8]]) {
      const tab = page.getByRole('tab', { name: view, exact: true });
      if (await tab.getAttribute('aria-selected') !== 'true') await tab.tap();
      await tab.and(page.locator('[aria-selected="true"]')).waitFor();
      await title.waitFor();
      const grid = await title.evaluate(el => {
        const root = el.ownerDocument;
        const lines = id => Array.from(root.querySelectorAll('[data-testid="' + id + '"]'))
          .filter(line => line.getBoundingClientRect().width > 0)
          .map(line => line.getBoundingClientRect().top);
        return { hours: lines('calendar-hour'), halves: lines('calendar-half-hour') };
      });
      if (view === 'Неделя') {
        assert.ok(grid.hours.length > 1);
        assert.equal(grid.halves.length, grid.hours.length);
        for (let i = 1; i < grid.hours.length; i++) {
          assert.ok(Math.abs(grid.halves[i - 1] - (grid.hours[i] + grid.hours[i - 1]) / 2) <= 0.5);
        }
      } else assert.equal(grid.halves.length, 0);
      const [font, family] = await title.evaluate(el => [parseFloat(getComputedStyle(el).fontSize), getComputedStyle(el).fontFamily]);
      assert.match(family, /Geist_600SemiBold/);
      assert.equal(font, Math.round(base * scale / 10) / 10, view + ' ' + scale + '%');
    }
    // Из сетки сразу открывается полный редактор. Быстрый перенос меняет
    // черновик, оставляет его открытым и сдвигает конец на тот же интервал.
    await page.locator('[aria-label^="Йога"]').first().tap();
    await page.waitForURL('**/edit/task/t');
    await button('Выполнить').waitFor();
    await button('Завтра').tap();
    await button('+1 час').tap();
    await page.getByText('11:00', { exact: true }).last().waitFor();
    assert.equal(new URL(page.url()).pathname, '/edit/task/t');
    await button('Сохранить').tap();
    await page.waitForFunction(() => {
      const task = JSON.parse(localStorage.getItem('kstati:kstati-state')).state.tasks.find(t => t.id === 't');
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      return task.date === tomorrow.toLocaleDateString('sv-SE') && task.time === '10:00' && task.endTime === '11:00';
    });
    // При запуске редактора скрытая вкладка календаря получает размер 0 × 0.
    await page.getByRole('tab', { name: 'Заметки', exact: true }).tap();
    await button('Новая заметка').tap();
    await page.locator('[contenteditable=true]').last().tap();
    await page.keyboard.insertText('Проверка');
    await button('Готово').tap();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('kstati:kstati-state')).state.ideas.length === 19);
    assert.deepEqual(errors, []);
    console.log('PASS', width, scale);
  } finally {
    await page.close();
  }
}

async function checkHome(browser, width, theme, scale, solo = false) {
  const { page, errors } = await fixture(browser, width, scale, theme, solo);
  const button = name => page.getByRole('button', { name, exact: true }).last();
  const heading = page.getByText('Что добавить?', { exact: true });
  const names = ['Добавить дело', 'Добавить желание', 'Добавить фильм', 'Добавить заметку'];
  const snap = async tag => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, tag + (solo ? '-solo-' : '-') + width + '-' + theme + '-' + scale + '.png') });
  };
  try {
    await page.goto(origin + '/home');
    await button('Добавить').waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (solo) await button('Вступить по коду').waitFor();
    if (scale === 100) {
      if (!solo) {
        const first = await button('Создать: Дело').boundingBox();
        assert.equal(first.y, width === 320 ? 104 : 115);
      }
      const cells = [
        ...['Домой', 'Дела', 'Хочу', 'Смотреть', 'Заметки'].map(name => page.getByRole('tab', { name, exact: true })),
        button('Добавить'), button('Голосовая команда'),
      ];
      const step = (width - 12) / cells.length;
      for (const [i, cell] of cells.entries()) {
        const b = await cell.boundingBox();
        assert.equal(b.width, step);
        assert.equal(b.height, 52);
        assert.equal(b.x, 6 + i * step);
        assert.equal(b.y, page.viewportSize().height - 59);
        assert.equal((await cell.locator('svg').boundingBox()).width, 22);
      }
    }
    await snap('home');
    const open = async () => {
      await button('Добавить').tap();
      await heading.waitFor();
      await button(names[0]).scrollIntoViewIfNeeded();
    };
    await open();
    await snap('add');
    const boxes = await Promise.all(names.map(name => button(name).boundingBox()));
    for (const [i, box] of boxes.entries()) {
      assert.ok(box && box.width >= 44 && box.height >= 44 && box.y === boxes[0].y);
      assert.ok(box.x >= (i ? boxes[i - 1].x + boxes[i - 1].width : 0));
      assert.ok(box.x + box.width <= width);
      assert.equal(await button(names[i]).locator('svg').count(), 1);
    }
    assert.equal(await page.getByText('Закрыть', { exact: true }).count(), 0);
    if (scale === 100) {
      const height = page.viewportSize().height;
      assert.equal(boxes[0].height, 78);
      assert.equal(boxes[0].x, width === 320 ? 13 : 17);
      assert.equal(height - boxes[0].y, width === 320 ? 99 : 104);
      assert.equal(height - (await button('Закрыть').boundingBox()).y, width === 320 ? 159 : 164);
    }
    await button('Закрыть').tap();
    await heading.waitFor({ state: 'hidden' });
    await open();
    await page.touchscreen.tap(20, 95);
    await heading.waitFor({ state: 'hidden' });
    await open();
    await page.keyboard.press('Escape');
    await heading.waitFor({ state: 'hidden' });
    if (scale === 100) {
      for (const [i, name] of names.entries()) {
        await open();
        await button(name).tap();
        await heading.waitFor({ state: 'hidden' });
        if (solo && (i === 0 || i === 2)) await button('Войти по коду').waitFor();
        else if (i === 0) await page.getByText('Повтор', { exact: true }).last().waitFor();
        else if (i === 1) {
          const description = page.getByRole('textbox', { name: 'Описание' }).last();
          await description.waitFor();
          await description.fill('Книга example.org/book');
          await button('Добавить ссылку').tap();
          await page.getByRole('textbox', { name: 'Адрес ссылки' }).last().fill('shop.example.org/second');
          await button('Вставить').tap();
          await button('Убрать ссылку shop.example.org').tap();
          await button('Убрать ссылку shop.example.org').waitFor({ state: 'hidden' });
          assert.equal((await description.inputValue()).trim(), 'Книга example.org/book');
          await description.fill('я'.repeat(2001));
          await page.getByText(/Сократите его на 1 симв/).last().waitFor();
          assert.equal((await description.inputValue()).trim(), 'Книга example.org/book');
          await description.fill('');
        }
        else if (i === 2) await page.getByText('Жанры', { exact: true }).last().waitFor();
        else await page.locator('[contenteditable=true]').last().waitFor();
        if (process.env.SHOTS) {
          await page.waitForTimeout(300);
          await snap('add-' + i);
        }
        if (i < 3) await page.goto(origin + '/home');
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS home', width, theme, scale, solo ? 'solo' : 'group');
  } catch (e) {
    await snap('failed');
    throw e;
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [320, 390]) {
    await Promise.all(['light', 'dark'].map(theme => checkHome(browser, width, theme, 100)));
    await Promise.all([checkHome(browser, width, 'light', 110), checkHome(browser, width, 'dark', 75)]);
    await Promise.all([75, 80].map(scale => check(browser, width, scale)));
  }
  await checkHome(browser, 320, 'light', 100, true);
} finally {
  await browser.close();
}
