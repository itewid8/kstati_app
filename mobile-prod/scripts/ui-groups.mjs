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
const users = [me,{id:'other',name:'Автор'}];
const tasks = ['Забрать заказ', 'Купить билеты', 'Личная встреча'].map((title,i)=>({
  id:'t'+i, title, createdBy:me.id, createdAt, updatedAt:createdAt, time:'10:00', date, groupId:'@me',
  people:[], only:i===2, doneAt:i===1?createdAt:null,
}));

async function check(width, theme, create) {
  const groups = [], ops = [];
  let changed = width===320 && theme==='dark' && !create;
  const empty = (theme==='light') !== create;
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
    if (url.pathname.endsWith('/ops')) {
      const results = route.request().postDataJSON().ops.map(o=>{
        if (o.op==='group.preview') {
          if (o.code!=='K7PM4X') return {ok:false,message:'Код не подошёл'};
          return {ok:true,preview:{id:'g',name:'Выходные',category:'friends',count:2,member:false,selectOnly:true,marks:{}}};
        }
        if (['group.create','group.accept'].includes(o.op)) {
          if (changed) {
            changed = false;
            return {ok:false,message:'Данные изменились. Откройте приглашение ещё раз.'};
          }
          ops.push(o);
          const group = {...(o.group || {id:o.id,name:'Выходные',category:'friends'}),ownerId:create?'me':'other',
            memberIds:create?['me']:['other','me'],adminIds:[],inviteCode:'',selectOnly:o.access.selectOnly?['me']:[]};
          groups.push(group);
          return {ok:true,group};
        }
        return {ok:true};
      });
      return route.fulfill({headers,json:{results}});
    }
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/home','/watch'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:null,tasks:empty?[]:tasks,bugButton:false});
  const role = (kind,name) => page.getByRole(kind,{name,exact:typeof name==='string'}).last();
  const btn = name => role('button',name);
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
  const capture = async tag => {
    await page.waitForTimeout(280);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    await snap('group-'+tag);
  };
  try {
    await page.goto(origin+'/home');
    const start = create?'Создать группу':'Вступить по коду';
    const submit = create?'Создать группу':'Вступить в группу';
    const title = create?'Новая группа':'Код приглашения';
    const field = role('textbox',create?'Название группы':title);
    await txt(start).click();
    await field.waitFor();
    await capture(create?'create':'code');
    await typography(title,600,width===320?22:24,width===320?25:28,width===320?50:54);
    const name = width===390?'Выходные':'Длинное название группы для прогулок';
    if (create) {
      assert.ok(await btn('Далее').isDisabled());
      await field.fill(name);
      await txt('Друзья').click();
      await btn('Далее').click();
    } else {
      await field.fill('КОД123');
      await txt('Проверьте раскладку. В коде только латинские буквы и цифры.').waitFor();
      assert.ok(await btn('Проверить код').isDisabled());
      await field.fill('ZZZ123');
      await btn('Проверить код').click();
      await txt('Код не подошёл').waitFor();
      await field.fill('k7p-m 4x');
      await btn('Проверить код').click();
    }
    await txt(create?'Доступ к делам':'Приглашение').waitFor();
    await capture('access-'+(create?'new':'join'));
    await typography('Только выбранные',create?500:600,width===320?14:15,width===320?18.2:19.5,width===320?45:51);
    assert.equal(await role('radio',/^Только выбранные/).getAttribute('aria-checked'),'true');
    if (width===390 && theme==='light') {
      await btn('Отмена').click();
      await page.waitForURL('**/home');
      assert.equal(ops.length,0);
      await txt(start).click();
      await field.fill(create?name:'K7PM4X');
      if (create) await txt('Друзья').click();
      await btn(create?'Далее':'Проверить код').click();
      await txt(create?'Доступ к делам':'Приглашение').waitFor();
    }
    await btn('Назад').click();
    assert.equal(await field.inputValue(),create?name:'K7PM4X');
    await btn(create?'Далее':'Проверить код').click();
    await txt(create?'Доступ к делам':'Приглашение').waitFor();
    if (!empty) {
      await (create?txt('Выбрано 0 из 3 дел'):txt('Выбрать дела')).click();
      await txt('Выбор дел').waitFor();
      await capture('picker');
      await btn('Выбрать все доступные').click();
      const hidden = role('checkbox',/^Личная встреча/);
      assert.ok(await hidden.isDisabled());
      assert.equal(await hidden.getAttribute('aria-checked'),'false');
      assert.equal(await role('checkbox',/^Купить билеты/).getAttribute('aria-checked'),'true');
      await btn('Снять все отметки').click();
      await txt('Забрать заказ').click();
      await btn('Применить').click();
      await txt(create?'Выбрано 1 из 3 дел':'1 из 3').waitFor();
      await btn('Назад').click();
      await btn(create?'Далее':'Проверить код').click();
      await txt(create?'Выбрано 1 из 3 дел':'1 из 3').waitFor();
    } else {
      await txt(create?'Дел пока нет. Пометка «Только я» всегда скроет дело от группы.':'Дел пока нет. Это правило для будущих дел.').waitFor();
      await txt('Все, кроме скрытых').click();
      await btn(submit).click();
      await txt('Открыть доступ к делам?').waitFor();
      await capture('confirm');
      await btn('Вернуться к выбору').click();
    }
    assert.equal(ops.length,0);
    await btn(submit).click();
    if (empty) {
      await txt('Открыть доступ к делам?').waitFor();
      await btn(submit).click();
    }
    if (width===320 && theme==='dark' && !create) {
      const alert = txt('Данные изменились. Откройте приглашение ещё раз.');
      await alert.waitFor();
      await page.waitForTimeout(220);
      const box = await alert.boundingBox();
      assert.ok(box && box.y+box.height < (await btn(submit).boundingBox()).y);
      assert.equal(ops.length,0);
      await txt(create?'Выбрано 1 из 3 дел':'1 из 3').waitFor();
      await btn(submit).click();
    }
    for (let i=0; i<40 && !ops.length; i++) await page.waitForTimeout(100);
    assert.equal(ops.length,1);
    await page.waitForURL(url => url.pathname==='/group/'+groups[0].id);
    await txt(create?name:'Выходные').waitFor();
    assert.deepEqual(ops[0].access,{selectOnly:!empty,marks:empty?{}:{t0:true}});
    if (create) assert.deepEqual([ops[0].op,ops[0].group.name,ops[0].group.category],['group.create',name,'friends']);
    else assert.deepEqual([ops[0].op,ops[0].code,ops[0].id],['group.accept','K7PM4X','g']);
    assert.deepEqual(errors,[]);
    console.log('OK',width,theme,start);
  } catch (e) {
    await snap('group-fail');
    console.error(errors,(await page.locator('body').innerText()).slice(-430));
    throw e;
  } finally { await page.close(); }
}
try {
  for (const width of [390,320]) for (const theme of ['light','dark']) {
    await Promise.all([check(width,theme,false),check(width,theme,true)]);
  }
} finally { await browser.close(); }
