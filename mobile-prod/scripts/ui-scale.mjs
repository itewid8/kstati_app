// После expo export -p web, с playwright-core и Chrome: node scripts/ui-scale.mjs dist-web
import { chromium } from 'playwright-core';
import { holdRow } from './hold-row.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';

async function fixture(browser, width, scale, theme, solo = false, film = false) {
  const height = width === 320 ? 640 : film ? 720 : 844;
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
  });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && /negative value|<svg> attribute/i.test(m.text())) errors.push(m.text());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/ideas', '/home', '/watch'].includes(url.pathname) ? '/index.html' : decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript(({ uiScale, solo, film }) => {
    const me = { id: 'me', name: 'Автор' };
    const group = { id: 'g', name: 'Длинное название группы для проверки', ownerId: me.id, memberIds: [me.id], adminIds: [], category: 'family' };
    const createdAt = new Date().toISOString();
    const date = new Date().toLocaleDateString('sv-SE');
    const ideas = Array.from({ length: 18 }, (_, i) => ({
      id: 'n' + i, ownerId: me.id, topicId: null, text: 'Запись ' + i + '\nПодробности', createdAt, updatedAt: createdAt,
    }));
    const tasks = [{ id: 't', title: 'Йога', groupId: group.id, createdBy: me.id, people: [],
      date, time: '09:00', endTime: '10:00', createdAt }];
    const watch = [
      ['Разделение', 'series', 2022, ['thriller','scifi'], 8.1],
      ['Идеальные дни', 'movie', 2023, ['drama'], 7.8],
      ['Шерлок', 'series', 2010, ['detective','drama'], 8.8],
      ['Остров собак', 'cartoon', 2018, ['adventure','comedy'], 8.2],
      ['Северный рейс', 'show', 2025, ['adventure'], 7.6],
      ['Медведь', 'series', 2022, ['comedy'], 7.7],
      ['Патерсон', 'movie', 2016, ['romance'], 7.2],
      ...Array.from({ length: 4 }, (_, i) => ['Запись ' + i, 'series', null, [], null]),
      ['Архивный фильм', 'movie', 2019, ['drama'], 8.3],
      ['Запись в истории', 'movie', 2012, ['comedy'], null],
    ].map(([title, kind, year, genres, rating], i) => ({
      id: 'f' + i, groupId: group.id, addedBy: me.id, title, kind, year, genres, rating,
      origin: 'foreign', createdAt: new Date(Date.now() - i * 60000).toISOString(),
      watchedAt: i >= 11 ? '2026-12-14T10:00:00.000Z' : null,
    }));
    const state = { session: { token: 'local-only' }, me, users: [me], groups: [group], currentGroupId: group.id,
      watch: location.pathname === '/watch' ? watch : [], tasks, tasksView: 'week', calendarDate: date, ideas, uiScale, compactLists: true };
    if (film) {
      group.name = 'Книжный клуб';
      state.groups.unshift({ ...group, id: 'g2', name: 'Друзья' });
      Object.assign(watch[1], {
        kpId: 5283168, kpIsSeries: false, poster: 'https://image.openmoviedb.com/cover.svg',
        description: 'Хираяма убирает общественные туалеты в Токио. По дороге на работу он слушает старые кассеты, а в обед фотографирует свет в кронах деревьев. Однажды к нему без предупреждения приезжает племянница.',
      });
      Object.assign(watch[2], {
        kpId: 502838, kpIsSeries: true, poster: 'https://image.openmoviedb.com/missing.jpg',
        description: 'Сериал о расследовании. '.repeat(20),
      });
    }
    if (solo) Object.assign(state, { groups: [], currentGroupId: null, tasks: [] });
    localStorage.setItem('kstati:kstati-state', JSON.stringify({ state, version: 6 }));
  }, { uiScale: scale, solo, film });
  return { page, errors, height };
}

async function check(browser, width, scale) {
  const { page, errors, height } = await fixture(browser, width, scale, width === 320 ? 'light' : 'dark');
  try {
    await page.goto(origin + '/ideas');
    const button = name => page.getByRole('button', { name, exact: true }).last();
    const row = await button(/^Запись 0(?:,|$)/).boundingBox();
    assert.equal(row?.height, scale === 75 ? 38 : 40);
    const note = await page.getByText('Запись 0', { exact: true }).first().evaluate(el => {
      const style = getComputedStyle(el);
      return [style.fontFamily, parseFloat(style.fontSize), parseFloat(style.lineHeight)];
    });
    assert.match(note[0], /Geist_600SemiBold/);
    assert.equal(note[1], Math.round(14 * scale / 10) / 10);
    assert.equal(note[2], Math.round(17 * scale / 100));
    // Длинная подпись группы может сокращаться, стрелка должна оставаться видимой.
    const checkArrow = async name => {
      const arrow = button(name).locator('svg').first();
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
    if (solo) {
      await button('Вступить по коду').waitFor();
      const privacy = button('Кто увидит мои записи?');
      await privacy.click();
      await page.getByText(/^Участники увидят список/).waitFor();
      await privacy.click();
      for (const name of ['Создать: Дело','Создать: Желание','Смотреть: добавить фильм','Создать: Заметка']) await button(name).waitFor();
    }
    if (scale === 100) {
      const first = await button('Создать: Дело').boundingBox();
      assert.equal(first.y, 125);
      const cells = [
        ...['Домой', 'Дела', 'Хочу', 'Смотреть', 'Заметки'].map(name => page.getByRole('tab', { name, exact: true })),
        button('Добавить'), button('Голосовая команда'),
      ];
      const step = (width - 35) / cells.length;
      for (const [i, cell] of cells.entries()) {
        const b = await cell.boundingBox();
        assert.ok(Math.abs(b.width - step) <= 1);
        assert.equal(b.height, 54);
        assert.ok(Math.abs(b.x - 17.5 - i * step) <= 1.5);
        assert.equal(b.y, page.viewportSize().height - 73);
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
      // Типографика icon-dock. У статического шрифта Expo насыщенность входит в имя семейства.
      for (const [i, text] of ['Что добавить?', 'Дело', 'Желание', 'Смотреть', 'Заметка'].entries()) {
        const node = i ? button(names[i - 1]).getByText(text, { exact: true }) : heading;
        const m = await node.evaluate(el => {
          const css = getComputedStyle(el);
          const range = document.createRange();
          range.selectNodeContents(el);
          const b = range.getBoundingClientRect();
          return { family: css.fontFamily, size: parseFloat(css.fontSize), line: parseFloat(css.lineHeight),
            spacing: parseFloat(css.letterSpacing), smooth: css.webkitFontSmoothing,
            x: b.x, y: b.y, width: b.width, cropped: el.scrollWidth > el.clientWidth };
        });
        assert.match(m.family, i ? /GeistMono_500Medium/ : /Geist_700Bold/);
        assert.equal(m.smooth, 'antialiased');
        assert.equal(m.size, i ? 10 : 24);
        assert.equal(m.line, i ? 13 : 28);
        assert.equal(m.spacing, i ? 0.4 : -0.96);
        assert.equal(m.cropped, false);
        if (i) assert.ok(Math.abs(m.x + m.width / 2 - boxes[i-1].x - boxes[i-1].width / 2) < 1);
        else assert.equal(m.x, 16);
        const baseline = i ? 49 : 144;
        assert.ok(Math.abs(height - m.y - baseline) < 0.3, JSON.stringify({ text, m, height }));
      }
      assert.equal(boxes[0].height, 76);
      assert.equal(boxes[0].x, 17);
      assert.equal(height - boxes[0].y, 95);
      assert.equal(height - (await button('Закрыть').boundingBox()).y, 148);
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
        if (solo && (i === 0 || i === 2)) {
          await page.getByText(i === 0 ? 'Дела и календарь' : 'Фильмы', {exact:true}).last().waitFor();
          await button('Вступить по коду').waitFor();
        }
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
        else if (i === 2) await page.getByText('Жанры · до трёх', { exact: true }).last().waitFor();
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

async function checkWatch(browser, width, theme) {
  const { page, errors, height } = await fixture(browser, width, 100, theme);
  const role = (r, name) => page.getByRole(r, { name, exact: typeof name === 'string' }).last();
  const button = name => role('button', name);
  const row = title => button(new RegExp('^' + title));
  const cb = title => role('checkbox', new RegExp(title));
  const tap = async name => { await button(name).tap(); await page.waitForTimeout(320); };
  const snap = async tag => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'watch-' + tag + '-' + width + '-' + theme + '.png') });
  };
  const first = 'Разделение', next = 'Идеальные дни';
  const pos = async title => {
    const { x, y } = await row(title).boundingBox();
    return [x, y];
  };
  try {
    await page.goto(origin + '/watch');
    await button('В очереди').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await snap('queue');
    // Заголовок, раздел, первая строка и её метаданные по «Общему стилю» при 100%.
    for (const [label, family, size, line, x, y] of [
      ['В очереди', 'GeistMono_600SemiBold', 9, 'normal', 24, 197],
      [first, 'Geist_600SemiBold', 14, 17, 68, 233],
      ['КП 8,1', 'GeistMono_400Regular', 10, 12, 68, 252],
    ]) {
      const metrics = await page.getByText(label, { exact: true }).first().evaluate(el => {
        const style = getComputedStyle(el);
        const range = document.createRange();
        range.selectNodeContents(el);
        const b = range.getBoundingClientRect();
        return [style.fontFamily.split(',')[0], parseFloat(style.fontSize), style.lineHeight === 'normal' ? style.lineHeight : parseFloat(style.lineHeight), b.x, b.y];
      });
      assert.deepEqual(metrics, [family, size, line, x, y], label);
    }
    const queueHeader = await button('В очереди').boundingBox();
    const historyHeader = await button('Посмотрели').boundingBox();
    assert.equal(historyHeader.y, queueHeader.y);
    assert.equal(historyHeader.width, queueHeader.width);
    assert.ok(historyHeader.x >= queueHeader.x + queueHeader.width);
    assert.equal(await row('Архивный фильм').count(), 0);
    const at = await pos(first);
    const below = await pos(next);
    assert.equal(below[1] - at[1], 46);
    await cb(first).tap();
    await page.waitForTimeout(350);
    assert.deepEqual(await pos(first), at);
    assert.deepEqual(await pos(next), below);
    await role('tab', 'Домой').tap();
    await page.waitForTimeout(400);
    await role('tab', 'Смотреть').tap();
    await page.waitForTimeout(400);
    assert.deepEqual(await pos(first), at);
    await tap('Посмотрели');
    await snap('history');
    await row('Архивный фильм').waitFor();
    await page.getByText('14 декабря', { exact: true }).first().waitFor();
    assert.equal(await row(next).count(), 1);
    assert.ok((await row('Архивный фильм').boundingBox()).y < height - 80);
    await cb(first).tap();
    await page.waitForTimeout(350);
    await row(first).waitFor();
    await tap('Посмотрели');
    assert.deepEqual(await pos(first), at);
    assert.equal(await button('Выбрать').count(), 0);
    await holdRow(page, row(first));
    await page.waitForTimeout(260);
    await snap('pick');
    assert.deepEqual(await pos(first), at);
    const order = async title => (await cb(title).innerText()).trim();
    assert.equal(await order(first), '1');
    await row(next).tap();
    assert.equal(await order(next), '2');
    await row(first).tap();
    assert.equal(await order(next), '1');
    assert.equal(await button('Снять выделение').count(), 0);
    await tap('Выделить всё');
    assert.equal(await button('Выделить всё').count(), 0);
    assert.equal(await page.getByRole('checkbox',{checked:true}).count(),11);
    await tap('Снять выделение');
    await button('Выделить всё').waitFor();
    assert.equal(await page.getByRole('checkbox',{checked:true}).count(),0);
    await tap(/^Отмен/);
    await cb(next).tap();
    assert.equal(await button('Выбрать').count(), 0);
    await holdRow(page, row(next));
    await row(first).tap();
    await snap('mixed');
    assert.equal(await order(next), '1');
    assert.equal(await order(first), '2');
    await tap('Изменить статус');
    await tap('Посмотрели · 1');
    assert.equal(await cb(first).isChecked(), true);
    assert.equal(await cb(next).isChecked(), true);
    await tap('Вернуть');
    assert.equal(await cb(first).isChecked(), false);
    assert.equal(await cb(next).isChecked(), true);
    await cb(next).tap();
    assert.equal(await button('Выбрать').count(), 0);
    await holdRow(page, row(first));
    await tap('Удалить');
    await tap('В корзину · 1');
    assert.equal(await row(first).count(), 0);
    await tap('Вернуть');
    assert.deepEqual(await pos(first), at);
    // На последней строке список не прокручивается после отметки и восстанавливается после истории.
    const last = 'Запись 3';
    await row(last).scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    const end = await pos(last);
    await cb(last).tap();
    await page.waitForTimeout(350);
    assert.deepEqual(await pos(last), end);
    await cb(last).tap();
    await page.waitForTimeout(350);
    await tap('Посмотрели');
    await tap('Посмотрели');
    assert.deepEqual(await pos(last), end);
    await row(first).scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await tap('Фильтры');
    await snap('filters');
    await tap('Драма');
    await button('Показать · 3').waitFor();
    await tap('Закрыть');
    assert.deepEqual(await pos(first), at);
    await tap('Фильтры');
    await button('Показать · 13').waitFor();
    await tap('Драма');
    await tap('Фильм');
    await button('Показать · 2').waitFor();
    await tap('Стендап');
    await button('Показать · 2').waitFor();
    await tap('Фильм');
    assert.ok(await button('Нет совпадений').isDisabled());
    await tap('Сбросить');
    await tap('Драма');
    await tap('Показать · 3');
    await snap('filtered');
    assert.equal(await row(first).count(), 0);
    await row(next).waitFor();
    await tap('Убрать фильтр: Драма');
    await row(first).waitFor();
    // Обход старого фильтра не должен возвращать уже отмеченную запись из истории.
    await cb(first).tap();
    await page.waitForTimeout(350);
    await role('tab', 'Фильмы').tap();
    await role('tab', 'Всё').tap();
    await page.waitForTimeout(350);
    assert.equal(await row(first).count(), 0);
    await tap('Посмотрели');
    await cb(first).tap();
    await page.waitForTimeout(350);
    await tap('Посмотрели');
    await role('tab', 'Фильмы').tap();
    await row(next).waitFor();
    assert.equal(await row('Остров собак').count(), 0);
    await role('tab', 'Сериалы').tap();
    await row(first).waitFor();
    await tap('Добавить');
    await snap('new');
    await page.getByRole('textbox', { name: 'Название' }).last().waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS watch', width, theme);
  } catch (e) {
    await snap('failed');
    throw e;
  } finally {
    await page.close();
  }
}

async function checkFilm(browser, width, theme) {
  const { page, errors } = await fixture(browser, width, 100, theme, false, true);
  const role = (r, name) => page.getByRole(r, { name, exact: typeof name === 'string' }).last();
  const button = name => role('button', name);
  const field = name => role('textbox', name);
  const link = role('link', /Кинопоиске/);
  const tap = async name => { await button(name).tap(); await page.waitForTimeout(370); };
  const snap = async tag => {
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'film-' + tag + '-' + width + '-' + theme + '.png') });
  };
  const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="92" height="138"><rect width="92" height="138" fill="#146785"/></svg>';
  await page.route('https://image.openmoviedb.com/cover.svg', r => r.fulfill({ contentType: 'image/svg+xml', body: cover }));
  await page.addInitScript(() => { window.open = url => { window.lastFilm = url; return null; }; });
  try {
    await page.goto(origin + '/watch');
    await button('В очереди').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(360);
    const original = await button(/^Идеальные дни/).boundingBox();
    await tap(/^Идеальные дни/);
    await link.waitFor();
    await snap('detail');
    const band = await link.boundingBox();
    const inset = width === 320 ? 12 : 16;
    assert.equal(band.x, inset);
    assert.equal(band.width, width - 2 * inset);
    assert.equal(band.height, width === 320 ? 120 : 138);
    const title = link.getByText('Идеальные дни', { exact: true });
    assert.equal((await title.boundingBox()).x, width === 320 ? 104 : 123);
    assert.equal(await page.getByRole('link', { name: /Кинопоиске/ }).count(), 1);
    await link.tap({ position: { x: 20, y: 28 } });
    assert.equal(await page.evaluate(() => window.lastFilm), 'https://www.kinopoisk.ru/film/5283168/');
    await tap('Изменить');
    await field('Год').waitFor();
    await snap('edit');
    await link.waitFor();
    assert.equal((await link.boundingBox()).height, 72);
    await tap('Читать полностью');
    await button('Свернуть').waitFor();
    await tap('Свернуть');
    await field('Год').fill('197');
    await tap('Сохранить');
    await page.getByText('Введите четыре цифры года или очистите поле.', { exact: true }).waitFor();
    assert.equal(await field('Год').evaluate(e => e === document.activeElement), true);
    await field('Год').fill('2101');
    await tap('Сохранить');
    await page.getByText('Укажите год от 1880 до 2100 или очистите поле.', { exact: true }).waitFor();
    await field('Год').fill('1972');
    await link.waitFor({ state: 'hidden' });
    assert.equal(await page.getByText('7,8', { exact: true }).count(), 0);
    await field('Год').fill('2023');
    await link.waitFor();
    await field('Название').fill('Другой фильм');
    await link.waitFor({ state: 'hidden' });
    await tap('Закрыть');
    assert.deepEqual(await button(/^Идеальные дни/).boundingBox(), original);
    await tap(/^Шерлок/);
    await tap('Читать полностью');
    await snap('long');
    assert.equal((await link.getByText('Шерлок', { exact: true }).boundingBox()).x, inset);
    await link.tap();
    assert.equal(await page.evaluate(() => window.lastFilm), 'https://www.kinopoisk.ru/series/502838/');
    await page.keyboard.press('Escape');
    await link.waitFor({ state: 'hidden' });
    await tap(/^Патерсон/);
    assert.equal(await link.count(), 0);
    await snap('plain');
    await tap('Закрыть');
    await role('tab', 'Сериалы').tap();
    await tap('Добавить');
    await field('Название').fill('Проверка фильтра');
    assert.equal(await button('Вид: Сериал').getAttribute('aria-selected'), 'true');
    await tap('Вид: Фильм');
    await tap('Сохранить');
    await button('Открыть').waitFor();
    await snap('notice');
    await tap('Открыть');
    await page.getByText('Проверка фильтра', { exact: true }).last().waitFor();
    await tap('Закрыть');
    assert.equal(await role('tab', 'Сериалы').getAttribute('aria-selected'), 'true');
    assert.equal(await button(/^Проверка фильтра/).count(), 0);
    await role('tab', 'Фильмы').tap();
    await button(/^Проверка фильтра/).waitFor();
    await tap(/^Проверка фильтра/);
    await tap('Изменить');
    await tap('В дела');
    await button('Добавлено в дела').waitFor();
    await tap('Удалить');
    await button('Вернуть').waitFor();
    assert.equal(await button(/^Проверка фильтра/).count(), 0);
    await tap('Вернуть');
    await button(/^Проверка фильтра/).waitFor();
    await tap('Добавить');
    await tap('Группа: Друзья');
    await tap('Закрыть');
    await button(/^Книжный клуб/).waitFor();
    await tap('Добавить');
    await field('Название').fill('Фильм второй группы');
    await tap('Группа: Друзья');
    await tap('Сохранить');
    await button(/^Друзья/).waitFor();
    await button(/^Фильм второй группы/).waitFor();
    assert.equal(await button(/^Идеальные дни/).count(), 0);
    const move = async () => {
      await tap(/^Фильм второй группы/);
      await tap('Изменить');
      assert.equal(await button('Группа: Друзья').getAttribute('aria-selected'), 'true');
      await tap('Группа: Книжный клуб');
      await tap('Сохранить');
      await button(/^Книжный клуб/).waitFor();
      await button('Отменить').waitFor();
    };
    const saved = () => page.evaluate(() => {
      const { watch, outbox } = JSON.parse(localStorage.getItem('kstati:kstati-state')).state;
      const films = watch.filter(w => w.title === 'Фильм второй группы');
      const ops = outbox.filter(o => o.watch?.id === films[0]?.id);
      return { groups: films.map(w => w.groupId), ops: ops.map(o => o.op), after: !!ops[1]?.moveId && ops.at(-1)?.afterMove === ops[1].moveId };
    });
    await move();
    await snap('move');
    assert.deepEqual(await saved(), { groups: ['g'], ops: ['watch.put', 'watch.move'], after: false });
    await tap('Отменить');
    await button(/^Друзья/).waitFor();
    assert.deepEqual(await saved(), { groups: ['g2'], ops: ['watch.put'], after: false });
    await move();
    await tap(/^Фильм второй группы/);
    await tap('Изменить');
    await field('Название').fill('Правка после переноса');
    await tap('Сохранить');
    await button(/^Правка после переноса/).waitFor();
    await tap('Отменить');
    await button(/^Фильм второй группы/).waitFor();
    assert.deepEqual(await saved(), { groups: ['g'], ops: ['watch.put', 'watch.move', 'watch.put'], after: true });
    assert.deepEqual(errors, []);
    console.log('PASS film', width, theme);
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
    if (process.env.SOLO_ONLY) {
      await Promise.all(['light','dark'].map(theme => checkHome(browser, width, theme, 100, true)));
      continue;
    }
    await Promise.all(['light', 'dark'].map(theme => checkHome(browser, width, theme, 100)));
    await Promise.all([checkHome(browser, width, 'light', 110), checkHome(browser, width, 'dark', 75)]);
    await Promise.all(['light', 'dark'].map(theme => checkWatch(browser, width, theme)));
    await Promise.all(['light', 'dark'].map(theme => checkFilm(browser, width, theme)));
    await Promise.all([75, 80].map(scale => check(browser, width, scale)));
  }
  if (!process.env.SOLO_ONLY) await checkHome(browser, 320, 'light', 100, true);
} finally {
  await browser.close();
}
