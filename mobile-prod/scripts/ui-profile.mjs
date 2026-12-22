// После expo export -p web. Синтетические данные, весь сетевой обмен перехватывается.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });
const date = '2026-12-20';
const stamp = (hhmm, day = date) => day + 'T' + hhmm + ':00+03:00';
async function check(width, theme, scale=100) {
  const me = { id:'me',name:'Саня',nick:'sasha',email:'sasha@example.com',gender:'m',color:'blue' };
  const users = [me,...['Лена','Олег','Аня','Миша','Катя'].map((name,i)=>({id:String(i),name,color:['violet','green','violet','teal','pink'][i]}))];
  const groups = [
    {id:'g',name:'Друзья',category:'friends',ownerId:'me',adminIds:[],memberIds:['0','me','1']},
    {id:'b',name:'Книжный клуб',category:'other',ownerId:'2',adminIds:['me'],memberIds:['2','3','4','me']},
  ];
  if (scale===75) groups.length=0;
  if (scale===110) {
    me.name='Александр Александрович';
    groups[0].name='Книжный клуб и прогулки по выходным';
  }
  const ops=[];
  const page = await browser.newPage({ viewport:{width, height:width===390?844:640}, isMobile:true, hasTouch:true,
    colorScheme:theme, timezoneId:'Europe/Moscow', serviceWorkers:'block' });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(stamp('14:15')));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());

    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'* , Authorization'};
    if (route.request().method()==='OPTIONS') return route.fulfill({headers,status:204});
    if (url.pathname.endsWith('/nick/check')) return route.fulfill({headers,json:{status:url.searchParams.get('nick')==='taken'?'taken':'free'}});
    if (url.pathname.endsWith('/voice/quota')) {
      const left=scale===110 ? 1 : scale===75 ? 0 : 18;
      return route.fulfill({headers,json:{used:30-left,limit:30,left}});
    }
    if (url.pathname.endsWith('/ops')) {
      const results = route.request().postDataJSON().ops.map(o=>{
        ops.push(o);
        assert.equal(o.op,'profile');
        const {op,...fields}=o;
        Object.assign(me,fields);
        return {ok:true,me};
      });
      return route.fulfill({headers,json:{results}});
    }
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (url.pathname==='/settings'?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:"@me",uiScale:scale,compactLists:true,bugButton:false});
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
    await snap('profile-'+tag+(scale===100?'':'-'+scale));
  };
  await page.goto(origin+'/settings');
  await btn('Изменить профиль').waitFor();
  const narrow=width===320;
  const save=btn('Сохранить');
  const field=name=>role('textbox',name);
  await txt('Осталось '+(scale===110?1:scale===75?0:18)).waitFor();
  await capture('main');
  if(scale===100) {
    await typography('Саня',600,narrow?22:26,narrow?25.5:30.2,narrow?88:110);
    await typography('Настройки приложения',500,narrow?14:15,narrow?17.92:19.2,narrow?55:66);
    await typography('Тема, напоминания и голос',500,narrow?12:12.5,narrow?15.84:16.5,narrow?55:66);
  }
  if(scale===75) await txt('Создайте группу или попросите у участников код приглашения.').waitFor();
  const compact=role('switch','Компактные списки');
  await compact.click();
  assert.equal(await compact.getAttribute('aria-checked'),'false');
  await btn('Выйти из аккаунта').scrollIntoViewIfNeeded();
  await capture('bottom');
  await btn('Изменить профиль').click();
  await field('Имя').waitFor();
  await capture('edit');
  assert.ok(await save.isDisabled());
  const pin=await txt('Личные данные').boundingBox();
  await role('radio','Бирюзовый').click();
  await field('Символ').fill('АС');
  await capture('color');
  assert.deepEqual(await txt('Личные данные').boundingBox(),pin);
  await btn('Отмена').click();
  await btn('Изменить профиль').click();
  await field('Имя').waitFor();
  assert.equal(await field('Символ').inputValue(),'');
  assert.equal(ops.length,0);
  if(scale===100) {
    await field('Имя').fill('  ');
    assert.ok(await save.isDisabled());
    await field('Имя').fill('Саша');
    await field('Никнейм').fill('taken');
    await txt('Занят').waitFor();
    assert.ok(await save.isDisabled());
    await field('Никнейм').fill('newnick');
    await txt('Свободен').waitFor();
    await role('radio','Не указан').click();
    await role('radio','Зелёный').click();
    await field('Символ').fill('СА');
    await save.click();
    await btn('Изменить профиль').waitFor();
    assert.equal(ops.length,2);
    assert.equal(ops[0].name,'Саша');
    assert.equal(ops[0].gender,null);
    assert.equal(ops[1].color,'green');
    await txt('@newnick').waitFor();
    await btn('Друзья').click();
    await page.waitForURL('**/group/g*');
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('OK',width,theme,scale);
}
try {
  for (const width of [390,320]) for(const theme of ['light','dark']) await check(width,theme);
  await check(320,'dark',110);
  await check(390,'light',75);
} finally { await browser.close(); }
