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
const me = { id: 'me', name:'Саня',color:'blue' };
const users = [me,{id:'l',name:'Лена',color:'pink'},{id:'o',name:'Олег',color:'green'}];
const tasks = ['Забрать заказ', 'Купить билеты', 'Личная встреча'].map((title,i)=>({
  id:'t'+i, title, createdBy:me.id, createdAt, updatedAt:createdAt, time:'10:00', date, groupId:'@me',
  people:[], only:i===2, doneAt:i===1?createdAt:null,
}));

async function check(width, theme, rights, scale=100) {
  const admin=rights==='admin', owner=rights==='owner', member=rights==='member';
  const group={id:'g',name:'Друзья',category:'friends',ownerId:owner?'me':'l',adminIds:owner?['l']:admin?['me']:[],
    memberIds:['me','l','o'],selectOnly:['me'],inviteCode:admin?'':'M33JXR'};
  if (scale!==100) group.name='Книжный клуб и прогулки по выходным';
  const groups=[group], ops=[];
  let reject=width===320;
  const page = await browser.newPage({ viewport:{width, height:width===390?844:640}, isMobile:true, hasTouch:true,
    colorScheme:theme, timezoneId:'Europe/Moscow', serviceWorkers:'block' });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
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
        ops.push(o);
        if (o.op==='group.access') {
          if (reject) {
            reject=false;
            return {ok:false,message:'Не удалось сохранить доступ. Попробуйте ещё раз.'};
          }
          group.selectOnly=o.access.selectOnly?['me']:[];
          return {ok:true,group};
        }
        if (o.op==='group.admin') group.adminIds=o.admin?[...group.adminIds,o.userId]:group.adminIds.filter(id=>id!==o.userId);
        if (o.op==='group.update') Object.assign(group,o.name?{name:o.name}:{category:o.category});
        if (o.op==='group.remove') group.memberIds=group.memberIds.filter(id=>id!==o.userId);
        if (o.op==='group.leave') groups.length=0;
        return {ok:true};
      });
      return route.fulfill({headers,json:{results}});
    }
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/group/g','/group/shared'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:"@me",uiScale:scale,tasks,bugButton:false});
  const role = (kind,name) => page.getByRole(kind,{name,exact:typeof name==='string'}).last();
  const btn = name => role('button',name);
  const txt = name => page.getByText(name,{exact:true}).last();
  const typography = async (label, weight, size, line, x) => {
    const actual = await txt(label).evaluate(el => {
      const css = getComputedStyle(el);
      return [css.fontFamily,parseFloat(css.fontSize),parseFloat(css.lineHeight),el.getBoundingClientRect().x];
    });
    assert.match(actual[0],new RegExp(weight),label);
    assert.deepEqual(actual.slice(1,3),[size,line],label);
    if (x!==undefined) assert.ok(Math.abs(actual[3]-x)<=1, label+' x='+actual[3]);
  };
  const snap = async tag => {
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,tag+'-'+width+'-'+theme+'.png')});
  };
  const capture = async tag => {
    await page.waitForTimeout(280);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    await snap('card-'+tag);
  };
  const back = btn('Назад в группу «Друзья»');
  const card = () => txt('Общие списки').waitFor();
  const find = name => ops.filter(o=>o.op===name);
  const received = async (name,n) => {
    for(let i=0;i<50&&find(name).length<n;i++) await page.waitForTimeout(80);
    assert.equal(find(name).length,n,name);
    return find(name).at(-1);
  };
  try {
    await page.goto(origin+'/group/g');
    await card();
    const originBack=await btn('Назад').boundingBox();
    assert.deepEqual([originBack.x,originBack.y,originBack.width,originBack.height],[16,16,40,40]);
    if (scale!==100) {
      await capture('large-'+scale);
      await btn(/^Смотреть,/).click();
      const button=btn('Назад в группу «'+group.name+'»');
      await button.waitFor();
      await capture('large-watch-'+scale);
      // Возврат из общей вкладки выровнен с кнопкой «Назад» в карточке при любом масштабе.
      const back = await button.boundingBox();
      assert.deepEqual([back.x,back.width,back.height],[originBack.x,originBack.width,originBack.height]);
      await button.click();
      await card();
      await btn(/^Видимость моих дел/).click();
      await role('radiogroup','Какие дела увидит группа').waitFor();
      await capture('large-access-'+scale);
      await btn('Назад').click();
      await card();
      if (admin) {
        await btn('Олег, Участник').click();
        await btn('Исключить из группы').click();
        await txt('Исключить из группы?').waitFor();
        await btn('Исключить из группы').click();
        assert.equal((await received('group.remove',1)).userId,'o');
        await btn('Олег, Участник').waitFor({state:'hidden'});
      }
      await btn('Выйти из группы').click();
      await txt('Выйти из «'+group.name+'»?').waitFor();
      await btn('Выйти из группы').click();
      assert.equal((await received('group.leave',1)).id,'g');
      await page.waitForURL(url=>url.pathname!=='/group/g');
      assert.deepEqual(errors,[]);
      console.log('OK',width,theme,rights,scale);
      return;
    }
    await capture(owner?'main':rights);
    await typography('Друзья','Geist_700',24,28,66);
    await typography('Общие списки','GeistMono_600',9.5,12,26);
    const invite = btn('Пригласить по коду'), pencil=btn('Название и тип группы');
    assert.equal(await invite.count(),member?0:1);
    assert.equal(await pencil.count(),member?0:1);
    if(!member) {
      await page.evaluate(() => {
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
          writeText: async value => { window.copied = value; }
        }});
        Object.defineProperty(navigator,'share',{configurable:true,value:async data => { window.shared = data; }});
      });
      await invite.click();
      await txt(admin?'Нет связи':'Код приглашения').waitFor();
      if(owner){
        await txt('M33JXR').waitFor();
        await btn('Копировать код').waitFor();
        await btn('Поделиться кодом').waitFor();
        await capture('invite');
        await btn('Копировать код').click();
        await page.waitForFunction(() => window.copied==='M33JXR');
        await txt('Код скопирован').waitFor();
        await btn('Поделиться кодом').click();
        await page.waitForFunction(() => window.shared?.text?.includes('M33JXR'));
        await page.evaluate(() => {
          window.copied=null;
          Object.defineProperty(navigator,'share',{configurable:true,value:async () => { throw new DOMException('cancel','AbortError'); }});
        });
        await btn('Поделиться кодом').click();
        assert.equal(await page.evaluate(() => window.copied),null);
        await page.evaluate(() => Object.defineProperty(navigator,'share',{configurable:true,value:undefined}));
        await btn('Поделиться кодом').click();
        await page.waitForFunction(() => window.copied==='M33JXR');
      }
      if (admin) await capture('offline');
      await btn('Закрыть').click();
      if (process.env.INVITE_ONLY) {
        await txt('Код приглашения').waitFor({state:'hidden'});
        assert.deepEqual(errors,[]);
        console.log('OK',width,theme,rights,'invite');
        return;
      }
      await pencil.click();
      await txt('О группе').waitFor();
      assert.ok(await btn('Сохранить').isDisabled());
      await role('textbox','Название группы').fill('Новое имя');
      await txt('Семья').click();
      await btn('Отмена').click();
      await card();
      assert.equal(find('group.update').length,0);
    }
    if(owner){
      if(!process.env.SKIP_ROUTES) {
        for(const name of ['Смотреть','Хочу','Заметки','Дела']){
          await btn(new RegExp('^'+name+',')).click();
          await back.waitFor();
          await capture(name==='Смотреть'?'watch':name);
          const rect=await back.boundingBox();
          assert.deepEqual([rect.x,rect.y],[16,24],name);
          assert.equal(rect.width,40);
          assert.equal(rect.height,40);
          assert.ok(rect.x>=0 && rect.y>=0);
          if(name==='Смотреть') {
            await role('tab','Хочу').click();
            await page.waitForURL(url=>url.searchParams.get('list')==='wishes');
            await back.waitFor();
          }
          await back.click();
          await card();
          assert.equal(new URL(page.url()).pathname,'/group/g');
        }
      }
      const access=btn(/^Видимость моих дел/);
      await access.click();
      await role('radiogroup','Какие дела увидит группа').waitFor();
      await capture('access');
      assert.ok(await btn('Сохранить').isDisabled());
      await txt('Выбрать дела').click();
      await txt('Выбор дел').waitFor();
      await capture('pick');
      await role('checkbox',/^Купить билеты/).click();
      await btn('Назад').click();
      await btn('Продолжить выбор').click();
      await btn('Применить').click();
      await txt('Из них выполнено — 1').waitFor();
      await btn('Отмена').click();
      await btn('Выйти без сохранения').click();
      await card();
      assert.equal(find('group.access').length,0);
      await access.click();
      await txt('Все, кроме скрытых').click();
      await txt('Изменить выбор').click();
      await role('checkbox',/^Забрать заказ/).click();
      await btn('Применить').click();
      await btn('Сохранить').click();
      await btn('Вернуться к выбору').click();
      assert.equal(find('group.access').length,0);
      const save = async () => {
        await btn('Сохранить').click();
        await txt('Открыть доступ к делам?').waitFor();
        await btn('Сохранить').click();
      };
      await save();
      if(width===320) {
        await txt('Не удалось сохранить доступ. Попробуйте ещё раз.').waitFor();
        await save();
      }
      await card();
      const op=await received('group.access',width===320?2:1);
      assert.deepEqual(op.previous,{selectOnly:true,marks:{}});
      assert.deepEqual(op.access,{selectOnly:false,marks:{t0:false}});
      await txt('видно 1 из 3').waitFor();
      const notice=await txt('Доступ сохранён').boundingBox();
      assert.ok(notice && notice.y+notice.height<63);
      await btn('Лена, Администратор').click();
      await btn('Снять права администратора').click();
      await btn('Отмена').click();
      assert.equal(find('group.admin').length,0);
    }
    assert.equal(await btn('Олег, Участник').count(),member?0:1);
    if(!member){
      await btn('Олег, Участник').click();
      await btn('Исключить из группы').waitFor();
      assert.equal(await btn('Назначить администратором').count(),owner?1:0);
      await btn('Исключить из группы').click();
      await txt('Исключить из группы?').waitFor();
      await btn('Отмена').click();
      assert.equal(find('group.remove').length,0);
    }
    await btn('Выйти из группы').click();
    await txt('Выйти из «Друзья»?').waitFor();
    await capture('leave-'+rights);
    await btn('Отмена').click();
    assert.equal(find('group.leave').length,0);
    if(owner) {
      await btn('Олег, Участник').click();
      await btn('Назначить администратором').click();
      await btn('Назначить').click();
      assert.equal((await received('group.admin',1)).userId,'o');
      await btn('Олег, Администратор').waitFor();
      await pencil.click();
      await role('textbox','Название группы').fill('Новые друзья');
      await btn('Сохранить').click();
      await txt('Новые друзья').waitFor();
      assert.equal((await received('group.update',1)).name,'Новые друзья');
    }
    assert.deepEqual(errors,[]);
    console.log('OK',width,theme,rights);
  } catch (e) {
    await snap('card-fail-'+rights);
    console.error(width,theme,rights,page.url(),errors,(await page.locator('body').innerText()).slice(-460));
    throw e;
  } finally { await page.close(); }
}
try {
  if (!process.env.WIDTH && !process.env.INVITE_ONLY) await Promise.all([check(320,'dark','admin',110),check(320,'light','owner',75)]);
  if (!process.env.SCALE_ONLY) for (const width of [390,320]) for (const theme of ['light','dark']) {
    if (process.env.WIDTH && width!==+process.env.WIDTH || process.env.THEME && theme!==process.env.THEME) continue;
    if (process.env.INVITE_ONLY) await check(width,theme,'owner');
    else await Promise.all([check(width,theme,'owner'),check(width,theme,theme==='light'?'admin':'member')]);
  }
} finally { await browser.close(); }
