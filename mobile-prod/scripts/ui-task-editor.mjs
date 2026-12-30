// EXPO_PUBLIC_API_URL=https://fixture.test npx expo export -p web --output-dir dist-web
// node scripts/ui-task-editor.mjs [dist-web]. Только тестовые данные, запросы за пределы браузера не уходят.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { holdRow } from './hold-row.mjs';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });
const date = '2026-12-20';
async function check(width, theme, uiScale, combined = false) {
  const me = { id:'me', name:'Тест', color:'blue' };
  const users = [me, { id:'two', name:'Коллега', color:'green' }];
  const groups = [{ id:'g', name:'Команда', category:'other', ownerId:'me', adminIds:[], memberIds:['me','two'] }];
  const task = (id, title, d, time, endTime, extra={}) => ({
    id, title, groupId:'g', createdBy:'me', date:'2026-12-'+d, time, endTime,
    createdAt:'2026-12-20T08:00:00+03:00', people:['me'], ...extra,
  });
  const tasks = [
    task('before','Забрать посылку',18,'10:30','11:00'),
    task('yesterday','Купить подарок',19,'09:00','09:30'),
    task('order','Забрать заказ',20,'09:30','10:00',{doneAt:'2026-12-20T08:00:00+03:00'}),
    task('meet','Встреча в кофейне',20,'12:30','13:30',{people:['me','two'],note:'У окна'}),
    task('tickets','Купить билеты',20,'16:00','16:30',{people:['two']}),
    task('class','Английский',20,'18:00','19:00',{repeat:{freq:'week',every:1}}),
    task('books','Вернуть книги',20,null,null,{date:null,people:['two']}),
    task('passport','Заказать новый паспорт',20,null,null,{date:null}),
    task('doctor','Записаться к врачу',21,'10:00','11:00'),
    task('trip','Поездка',21,'12:00','22:00',{endDate:'2026-12-23'}),
    task('checkin','Заселиться в отель',21,'16:00','17:00',{parentId:'trip'}),
    task('checkout','Выехать из отеля',23,'10:00','11:00',{parentId:'trip'}),
    ...Array.from({length:12},(_,i)=>task('next'+i,'Встреча '+i,24+i%6,'10:00','11:00')),
  ];
  const page = await browser.newPage({
    viewport:{width, height:width===390?740:640}, isMobile:true, hasTouch:true, colorScheme:theme,
    userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36',
    timezoneId:'Europe/Moscow', serviceWorkers:'block',
  });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setSystemTime(new Date(date+'T10:15:00+03:00'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'*, Authorization'};
    if (route.request().method()==='OPTIONS') return route.fulfill({headers,status:204});
    if (url.pathname.endsWith('/ops')) return route.fulfill({headers,json:{results:[]}});
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},tasks,wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (url.pathname==='/home'?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:'g',compactLists:true,bugButton:false,uiScale});
  const role = (kind,name) => page.getByRole(kind,{name,exact:typeof name==='string'}).last();
  const btn = name => role('button',name);
  const txt = name => page.getByText(name,{exact:true}).last();
  const snap = async tag => {
    await page.waitForTimeout(460);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'task-'+tag+'-'+width+'-'+theme+'-'+uiScale+'.png')});
  };
  const view = async name => {
    const tab = role('tab',name);
    if (await tab.getAttribute('aria-selected')!=='true') await tab.tap();
    await page.getByRole('tab',{name,exact:true,selected:true}).waitFor();
  };
  try {
    await page.goto(origin+'/home');
    await view('Дела');
    await view('Список');
    await btn('Встреча в кофейне').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    if (combined) {
      const tap = name => btn(name).tap();
      const title = role('textbox','Название');
      const edit = async name => {await tap(name);await tap('Изменить');await title.waitFor()};
      const getTask = id => page.evaluate(id=>JSON.parse(localStorage.getItem('kstati:kstati-state')).state.tasks.find(t=>t.id===id),id);
      const old='Встреча в кофейне', changed='Встреча в парке';
      await edit(old);
      await title.fill(changed);
      await snap('changed');
      const finish='Сохранить и выполнить';
      const reopen='Сохранить и снять отметку';
      const confirm = async (id,name,done) => {
        await page.waitForURL('**/tasks');
        await btn('Вернуть').waitFor();
        await btn(name).waitFor();
        assert.equal(await btn('Изменить').count(),0);
        const t=await getTask(id);
        assert.equal(t.title,name);
        assert.equal(!!t.doneAt,done);
      };
      await btn(finish).waitFor();
      await title.fill('');
      assert.ok(await btn(finish).isDisabled());
      await title.fill(changed);
      await tap(finish);
      await confirm('meet',changed,true);
      await snap('combined');
      await tap('Вернуть');
      await btn(old).waitFor();
      assert.ok(!(await getTask('meet')).doneAt);
      await edit('Забрать заказ');
      await btn('Отменить выполнение').waitFor();
      await title.fill('Доставить заказ');
      await snap('reopen');
      await tap(reopen);
      await confirm('order','Доставить заказ',false);
      await tap('Вернуть');
      await btn('Забрать заказ').waitFor();
      assert.ok((await getTask('order')).doneAt);
      await edit('Английский');
      await title.fill('Разговорный клуб');
      await tap(finish);
      await role('radio',/^Только этот раз/).waitFor();
      await snap('scope');
      await role('radio',/^Только этот раз/).tap();
      await tap('Изменить 1 повтор');
      await btn('Вернуть').waitFor();
      await btn('Разговорный клуб').waitFor();
      assert.deepEqual((await getTask('class')).skipDates,[date]);
      await page.getByRole('checkbox',{name:'Выполнено «Разговорный клуб»',checked:true}).waitFor();
      await tap('Вернуть');
      await btn('Английский').waitFor();
      assert.ok(!(await getTask('class')).skipDates?.length);
      assert.deepEqual(errors,[]);
      console.log(width,theme,uiScale,'completion OK');
      return;
    }
    await snap('list');

    const meet='Встреча в кофейне';
    const tap = name => btn(name).tap();
    const tick = name => role('checkbox','Выполнено «'+name+'»');
    const choose = name => role('checkbox','Выбрать «'+name+'»');
    const position = async () => txt(meet).evaluate(e=>{
      const r=e.getBoundingClientRect(), style=getComputedStyle(e);
      return [r.x,r.y,r.height,style.fontSize,style.lineHeight,style.fontFamily];
    });
    const before = await position();
    assert.equal(before[3], Math.round(14*uiScale/10)/10+'px');
    assert.match(before[5],/Geist_600SemiBold/);
    if(uiScale===100)assert.equal(before[0],61);
    await txt('Я и Коллега').waitFor();
    assert.equal(await btn('Выбрать').count(),0);
    await holdRow(page,btn(meet));
    await txt('Выбрано · 1').waitFor();
    await btn('Выделить всё').waitFor();
    await tap('Выделить всё');
    await btn('Снять выделение').waitFor();
    assert.equal(await btn('Выделить всё').count(),0);
    await tap('Снять выделение');
    await txt('Выбрано · 0').waitFor();
    await btn('Выделить всё').waitFor();
    await choose(meet).tap();
    await choose('Забрать заказ').tap();
    await txt('Выбрано · 2').waitFor();
    await snap('select');
    assert.deepEqual(await position(),before);
    assert.equal(await tick(meet).count(),0);
    await tap('Выполнение');
    await btn('Вернуть в работу (1)').waitFor();
    await btn('Выполнить (1)').tap();
    await page.getByRole('checkbox',{name:'Выполнено «'+meet+'»',checked:true}).waitFor();
    await snap('done');
    assert.deepEqual(await position(),before);
    await tick(meet).tap();
    await page.getByRole('checkbox',{name:'Выполнено «'+meet+'»',checked:false}).waitFor();
    await snap("restore");
    assert.deepEqual(await position(),before);
    await tap(meet);
    await btn('Изменить').waitFor();
    await txt('У окна').waitFor();
    await snap('quick');
    await tap('Ещё');
    await btn('В план').waitFor();
    await btn('Выходные').waitFor();
    await tap('Ещё');
    await tap('+1 час');
    await txt(/13:30.*14:30.*Команда/).waitFor();
    await tap('Отменить');
    await txt(/12:30.*13:30.*Команда/).waitFor();
    await tap('Связать с записью');
    await role('textbox','Поиск записи').waitFor();
    await snap('link');
    await tap('Назад');
    await tap('Изменить');
    await page.waitForURL('**/edit/task/meet');
    const input=role('textbox','Название');
    await input.waitFor();
    await snap('editor');
    await tap('Тип дела');
    await role('radio','День рождения').waitFor();
    await tap('Тип дела');
    await tap('Когда');
    await snap('date');
    await tap('Следующий месяц');
    await btn('2027-01-20').waitFor();
    await tap('Предыдущий месяц');
    await tap('Выбрать месяц и год');
    await snap('year');
    await tap('декабрь 2026');
    const wheel = page.locator('[aria-label="Минуты"]').last();
    await wheel.scrollIntoViewIfNeeded();
    const minutes=await wheel.boundingBox();
    await page.touchscreen.tap(minutes.x+minutes.width/2,minutes.y+minutes.height*.84);
    await txt(/12:35/).waitFor();
    await tap('Без времени');
    await tap('Без времени');
    await tap('Когда');
    await input.fill('Встреча с коллегой');
    await tap('Сохранить');
    await btn('Изменить').waitFor();
    await txt('Встреча с коллегой').waitFor();
    await tap('Закрыть');
    await btn('Встреча с коллегой').waitFor();
    const positionAfter = await btn('Встреча с коллегой').boundingBox();
    assert.ok(positionAfter.y>0 && positionAfter.y<page.viewportSize().height);
    await tap('Показать подзадачи');
    await btn('Свернуть подзадачи').waitFor();
    const step = btn('Выехать из отеля');
    for (const row of [btn(/^Поездка/), step]) {
      await holdRow(page, row);
      await txt('Выбрано · 1').waitFor();
      await tap('Отменить выбор');
      await btn('Свернуть подзадачи').waitFor();
    }
    await step.scrollIntoViewIfNeeded();
    await snap('steps');
    const yStep = async () => (await step.boundingBox()).y;
    const y = await yStep();
    await step.tap();
    await tap('Изменить');
    await input.waitFor();
    assert.equal(await input.inputValue(),'Выехать из отеля');
    await tap('Сохранить');
    await btn('Изменить').waitFor();
    await tap('Закрыть');
    await snap('stepback');
    assert.ok(Math.abs(await yStep()-y)<1);
    await view('Неделя');
    await view('Список');
    await btn('Свернуть подзадачи').waitFor();
    await snap('stepreturn');
    assert.ok(Math.abs(await yStep()-y)<1, 'После недели строка сдвинулась с '+y+' до '+await yStep());
    await tap(/^Открыть день .*21 дек/);
    await page.getByRole('tab',{name:'День',exact:true,selected:true}).waitFor();
    await page.getByRole('button',{name:/^Пн, 21 декабря/}).and(page.locator('[aria-selected="true"]')).waitFor();
    assert.deepEqual(errors,[]);
    console.log(width,theme,uiScale,'OK');
  } catch (error) {
    console.error(width,theme,uiScale,page.url(),errors);
    await snap('failure');
    throw error;
  } finally {
    await page.close();
  }
}
try {
  for (const [width,theme,scale] of [[390,'light',100],[320,'dark',110],[390,'dark',75],[320,'light',100]]) {
    await Promise.all([check(width,theme,scale),check(width,theme,scale,true)]);
  }
} finally {
  await browser.close();
}
