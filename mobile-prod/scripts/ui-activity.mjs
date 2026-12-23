// После expo export -p web. Синтетические данные, весь сетевой обмен перехватывается.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });
const date = '2026-12-20';
const stamp = (hhmm, day = date) => day + 'T' + hhmm + ':00+03:00';
const createdAt = stamp('08:00');
const me = { id: 'me', name: 'Саша' };
const users = [me, { id:'l', name:'Лена', gender:'f' }, { id:'k', name:'Кирилл', gender:'m' }, { id:'a', name:'Аня', gender:'f' }];
const groups = ['Друзья', 'Книжный клуб'].map((name, i) => ({
  id: 'g'+i, name, ownerId: me.id, memberIds: users.map(u => u.id), adminIds: [], category: 'friends',
}));
const tasks = [
  ['Забрать заказ', 'Пункт выдачи', '10:00', 'k'], ['Встреча в кофейне', 'Покровка, 12', '15:30', 'l'],
  ['Каток в парке', 'Взять перчатки', '18:30', 'me'], ['Купить билеты', 'На утренний сеанс', '20:30', 'me'],
].map(([title,note,time,createdBy], i) => ({id:'t'+i, title, note, time, createdBy, createdAt, updatedAt:createdAt,
  date, groupId:i===1?'g1':'g0', in:['g0','g1'], people:[], doneAt:i===0?stamp('10:20'):null}));
const watch = [{id:'film', kind:'series', title:'Шерлок', groupId:'g1', addedBy:'k', createdAt}];
const topics = [{id:'shared',ownerId:'l',title:'Зима',groupIds:['g0'],createdAt,updatedAt:createdAt}];
const ideas = [{id:'note', ownerId:'me', text:'Маршрут по Карелии\nПлан', createdAt, updatedAt:createdAt},
  {id:'ski',ownerId:'l',topicId:'shared',text:'Лыжная прогулка\nОбщий маршрут',createdAt,updatedAt:createdAt}];
const wishes = [{id:'wish',ownerId:'me', title:'Плёночный фотоаппарат', createdAt}];
const activity = [
  ['14:11','l','task.edit','g0','t2',tasks[2].title,{date,time:'18:30',previousTime:'18:00',fields:['time']}],
  ['14:04','me','idea.edit','self:me','note'],
  ['13:52','k','watch.add','g1','film','Шерлок',{readAt:1}],
  ['12:18','a','task.add','g1','t1',tasks[1].title,{date,time:'15:30'}],
  ['11:24','me','wish.add','u:me','wish',wishes[0].title],
  ['18:55','l','idea.edit','g0','ski'],
  ['16:32','l','watch.delete','g0','removed','Однажды в августе'],
  ['12:59','me','task.add','g0','t3',tasks[3].title,{date,time:'20:30'}],
  ['10:05','l','task.edit','g0','missing','Скрытая запись'],
].map(([time,actor,kind,scope,itemId,title,fields],i) => ({id:String(99-i), at:stamp(time,i<5?date:'2026-12-19'),
  actor, kind, scope, itemId, title, groupId:scope.startsWith('g')?scope:undefined, ...fields}));
const events = activity.map(({readAt,...e}) => e);

async function check(width, theme, banner) {
  const page = await browser.newPage({ viewport:{width, height:width===390?720:640}, isMobile:true, hasTouch:true,
    colorScheme:theme, timezoneId:'Europe/Moscow', serviceWorkers:'block' });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(stamp('14:15')));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());

    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'* , Authorization'};
    if (route.request().method()==='OPTIONS') return route.fulfill({headers,status:204});
    if (url.pathname.endsWith('/ops')) return route.fulfill({headers,json:{results:route.request().postDataJSON().ops.map(()=>({ok:true}))}});
    if (url.pathname.endsWith('/activity') && url.search) {
      if (banner) await new Promise(resolve => setTimeout(resolve, 500));
      return route.fulfill({headers,json:{events}});
    }
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},prefs:{reminders:null,overrides:{}},
      revs:{groups:{g0:1,g1:1},owners:{me:1,k:1,l:1,a:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/home','/watch'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:'g0',tasks,topics,ideas,wishes,watch,activity:banner?activity.slice(1):activity,activitySeen:'93',activitySynced:true,bugButton:false});
  const role = (kind,name) => page.getByRole(kind,{name,exact:typeof name==='string'}).last();
  const btn = name => role('button',name);
  const tab = name => role('tab',name);
  const txt = name => page.getByText(name,{exact:true}).last();
  const typography = async (label, weight, size, line, x) => {
    const actual = await txt(label).evaluate(el => {
      const css = getComputedStyle(el);
      return [css.fontFamily,parseFloat(css.fontSize),parseFloat(css.lineHeight),el.getBoundingClientRect().x];
    });
    assert.match(actual[0],new RegExp('Geist_'+weight),label);
    assert.deepEqual(actual.slice(1,3),[size,line],label);
    if (x!==undefined) assert.ok(Math.abs(actual[3]-x)<=1, label+' x='+actual[3]);
  };
  const snap = async tag => {
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,tag+'-'+width+'-'+theme+'.png')});
  };
  const selected = async name => {
    await tab(name).waitFor();
    assert.equal(await tab(name).getAttribute('aria-selected'),'true',name);
  };
  try {
    if (banner) {
      await page.goto(origin+'/watch');
      const close = btn('Скрыть уведомление');
      await close.waitFor();
      await snap('feed-banner');
      const item = btn(/Лена перенесла дело/);
      if (banner==='open') {
        await item.click();
        await btn(/Закрыть/).click();
        await page.waitForURL('**/watch');
      } else if (banner==='dismiss') await close.click();
      else {
        const b = await item.boundingBox();
        const x = b.x+b.width/2, y = b.y+b.height/2;
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x-(banner==='left'?90:0),y-(banner==='up'?90:0),{steps:8});
        await page.mouse.up();
      }
      await close.waitFor({state:'hidden'});
      await btn('Лента').click();
      await selected('Новые '+(banner==='open'?2:3));
      assert.deepEqual(errors,[]);
      console.log('OK',width,theme,banner);
      return;
    }
    await page.goto(origin+'/home');
    await btn('Уведомления, есть новые').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await snap('feed-home');
    await typography('Домой',600,26,32,width===390?17:13);
    await typography('Сегодня',600,17,22,width===390?17:13);
    await typography('Забрать заказ',400,16,22,width===390?88:undefined);
    await typography('Пункт выдачи',400,12,16,width===390?88:undefined);
    const task = role('checkbox','Выполнено: Каток в парке');
    const pos = await task.boundingBox();
    await task.click();
    await btn('Вернуть').waitFor();
    assert.deepEqual(await task.boundingBox(),pos);
    await btn('Вернуть').click();
    assert.deepEqual(await task.boundingBox(),pos);
    await btn('Вся лента').click();
    if (width===390) await page.setViewportSize({width,height:844});
    await selected('Все');
    await tab('Новые 3').waitFor();
    await page.waitForTimeout(350);
    await snap('feed-all');
    await typography('Активность',600,width===390?24:21,width===390?28:25,width===390?51:47);
    await typography('Каток в парке',600,width===390?15:14,width===390?19:18,width===390?56:50);
    await typography('Шерлок',500,width===390?15:14,width===390?19:18,width===390?56:50);
    assert.equal(await page.getByText('Скрытая запись').count(),0);
    await tab('Мои').click();
    await txt('Маршрут по Карелии').waitFor();
    assert.equal(await btn('Прочитать все').count(),0);
    await tab('Другие').click();
    await btn('Активность · Везде').click();
    await role('radio','Книжный клуб').click();
    await tab('Новые 1').waitFor();
    await btn('Прочитать все').click();
    await tab('Новые 0').waitFor();

    await btn('Отменить').click();
    await tab('Новые 1').waitFor();
    await btn('Прочитать все').click();
    await btn('Назад').click();
    await btn('Уведомления, есть новые').click();
    await selected('Новые 2');
    await btn(/Лена перенесла дело/).click();
    await btn(/Закрыть/).waitFor();
    await page.waitForTimeout(350);
    await snap('feed-detail');
    await btn(/Закрыть/).click();
    await selected('Новые 1');
    await btn('Прочитать все').click();
    await txt('Новых событий нет').waitFor();
    await btn('Назад').click();
    await btn('Уведомления').click();
    await selected('Все');
    await tab('Новые 0').waitFor();
    await btn(/Изменились права доступа/).click();
    await txt('Нет доступа').waitFor();
    await btn('Вернуться в ленту').click();
    await btn(/Однажды в августе/).click();
    await txt('Запись удалена').waitFor();
    await btn('Вернуться в ленту').click();
    await btn(/Лыжная прогулка/).click();
    await page.waitForURL('**/note/ski');
    await txt('Общий маршрут').waitFor();
    assert.equal(await btn('Добавить фото').count(),0);
    await btn('Назад').click();
    await selected('Все');
    const moved = btn(/Лена перенесла дело/);
    await moved.scrollIntoViewIfNeeded();
    const initial = await moved.boundingBox();
    await moved.click();
    await btn('Отметить выполненным').click();
    await btn(/Вы отметили дело выполненным/).waitFor();
    await btn('Вернуть').click();
    await btn(/Вы отметили дело выполненным/).waitFor({state:'hidden'});
    assert.deepEqual(await moved.boundingBox(),initial);
    await moved.click({delay:480});
    await page.waitForURL('**/edit/task/t2');
    await btn('Сохранить').waitFor();
    assert.equal(await btn('Скопировать').count(),0);
    assert.deepEqual(errors,[]);
    console.log('OK',width,theme);
  } catch (e) {
    await snap('feed-fail');
    console.error(width,theme,errors, (await page.locator('body').innerText()).slice(-470));
    throw e;
  } finally { await page.close(); }
}
try {
  for (const width of [390,320]) for (const theme of ['light','dark']) {
    if (!process.env.BANNER_ONLY) await check(width,theme);
    await check(width,theme,width===390 ? (theme==='light'?'open':'dismiss') : (theme==='light'?'up':'left'));
  }
} finally {await browser.close();}
