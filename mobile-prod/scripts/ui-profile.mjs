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
  const me = { id:'me',name:'Саня',nick:'sasha',email:'sasha@example.com',gender:'m',color:'blue',hasPassword:scale!==75 };
  const users = [me,...['Лена','Олег','Аня','Миша','Катя'].map((name,i)=>({id:String(i),name,color:['violet','green','violet','violet','violet'][i]}))];
  const groups = [
    {id:'g',name:'Друзья',category:'friends',ownerId:'me',adminIds:[],memberIds:['0','me','1']},
    {id:'b',name:'Книжный клуб',category:'other',ownerId:'2',adminIds:['me'],memberIds:['2','3','4','me']},
  ];
  if (scale===75) groups.length=0;
  if (scale===110) {
    me.name='Александр Александрович';
    groups[0].name='Книжный клуб и прогулки по выходным';
  }
  const trash = [1,2,3].map(n=>({
    kind:'task', deletedAt:stamp('12:00'), batch:'a',
    item:{id:'d'+n,title:'Дело '+n,createdAt:stamp('09:00'),createdBy:me.id,groupId:'@me',people:[],only:false},
  }));
  const ops=[];
  let changes=0;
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
    if (url.pathname.endsWith('/me/password')) {
      assert.equal(!!route.request().postDataJSON().old, me.hasPassword);
      changes++;
      me.hasPassword=true;
      return route.fulfill({headers,json:{ok:true,token:'local-rotated'}});
    }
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
    {session:{token:'local-only'},me,users,groups,currentGroupId:"@me",uiScale:scale,trash,compactLists:true,bugButton:false});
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
    const near = async (target,y) => {
      const box = await target.boundingBox();
      assert.ok(box && Math.abs(box.y-y)<1.5, 'y='+box?.y+', expected '+y);
    };
    await near(txt('Саня'),narrow?64:73);
    await near(btn('Настройки приложения'),narrow?240:271);
    await typography('Саня',600,narrow?22:26,narrow?25.5:30.2,narrow?88:110);
    await typography('Настройки приложения',500,narrow?14:15,narrow?17.92:19.2,narrow?55:66);
    await typography('Тема, напоминания и голос',500,narrow?12:12.5,narrow?15.84:16.5,narrow?55:66);
  }
  if(scale===75) await txt('Создайте группу или попросите у участников код приглашения.').waitFor();
  const compact=role('switch','Компактные списки');
  await compact.click();
  assert.equal(await compact.getAttribute('aria-checked'),'false');
  await compact.click();
  await btn('Выйти из аккаунта').scrollIntoViewIfNeeded();
  await capture('bottom');
  if (scale===100) {
    await btn('Выйти из аккаунта').click();
    await btn('Выйти').waitFor();
    await capture('logout');
    await btn('Отмена').click();
  }
  await btn('Изменить профиль').click();
  await field('Имя').waitFor();
  await capture('edit');
  if (scale===100) {
    const blue=await role('radio','Синий').boundingBox();
    assert.ok(blue && Math.abs(blue.y-(narrow?506:592))<1.5, 'y='+blue?.y);
  }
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
    await field('Имя').fill('Саша');
    await btn('Назад').click();
    await txt('Сохранить изменения?').waitFor();
    await capture('leave');
    await btn('Продолжить редактирование').click();
    await field('Символ').fill('ТРИ');
    await txt('Один знак или две буквы').waitFor();
    assert.ok(await save.isDisabled());
    await btn('Назад').click();
    await btn('Выйти без сохранения').click();
    await btn('Изменить профиль').click();
    await field('Имя').waitFor();
    assert.equal(await field('Имя').inputValue(),'Саня');
    await field('Символ').fill('👨‍👩‍👧');
    assert.ok(await save.isEnabled());
    await field('Имя').fill('  ');
    assert.ok(await save.isDisabled());
    await field('Имя').fill('Саша');
    await field('Никнейм').fill('taken');
    await txt('Уже занят').waitFor();
    assert.ok(await save.isDisabled());
    await field('Никнейм').fill('newnick');
    await txt('Свободен').waitFor();
    await role('radio','Не указан').click();
    await role('radio','Зелёный').click();
    await field('Символ').fill('СА');
    if (width===320) await btn('Назад').click();
    await save.click();
    await btn('Изменить профиль').waitFor();
    assert.equal(ops.length,2);
    assert.equal(ops[0].name,'Саша');
    assert.equal(ops[0].gender,null);
    assert.equal(ops[1].color,'green');
    await txt('@newnick').waitFor();
  } else {
    await btn('Отмена').click();
  }
  if (theme==='light' || scale===100) {
    await btn('Пароль и удаление аккаунта').click();
    const label=me.hasPassword?'Сменить пароль':'Задать пароль';
    await btn(label).waitFor();
    await capture('security');
    await btn('Удалить аккаунт').click();
    await btn('Удалить навсегда').waitFor();
    await capture('remove');
    await btn('Отмена').click();
    await btn(label).click();
    const secret=name=>page.getByLabel(name,{exact:true}).last();
    await secret('Новый пароль').waitFor();
    await capture('password');
    if(me.hasPassword) await secret('Текущий пароль').fill('local-only');
    const sample=crypto.randomUUID();
    await secret('Новый пароль').fill(sample);
    await secret('Повторите пароль').fill('wrong');
    assert.ok(await save.isDisabled());
    await secret('Повторите пароль').fill(sample);
    await save.click();
    await btn('Сменить пароль').waitFor();
    assert.equal(changes,1);
    await btn('Назад').click();
  }
  if(scale===100) {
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
