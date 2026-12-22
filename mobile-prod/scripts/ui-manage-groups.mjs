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
  const tasks=groups.map((g,i)=>({
    id:'t'+i,title:i?'Встреча клуба':'Поход',createdBy:g.memberIds[0],createdAt:stamp('09:00'),time:'16:00',date,
    groupId:g.id,in:[g.id],people:[g.memberIds[0]],only:false,
  }));
  const watch=groups.map((g,i)=>({
    id:'film'+i, title:i?'Второй фильм':'Первый фильм', createdAt:stamp('09:00'),addedBy:me.id,
    groupId:g.id,kind:'movie',genres:[],origin:null,year:2026,watchedAt:null,
  }));
  const topics=[
    {id:'private',ownerId:me.id,groupIds:[],title:'Личная тема',createdAt:stamp('10:00')},
    ...groups.map((g,i)=>({id:'note'+i,title:i?'Книги клуба':'Тема друзей',groupIds:[g.id],ownerId:g.memberIds[0],createdAt:stamp('10:30')})),
  ];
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
    if (url.pathname.endsWith('/ops')) return route.fulfill({headers,json:{results:[]}});
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/settings/groups','/home','/ideas','/watch','/wishes'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:"@me",uiScale:scale,tasks,topics,watch,compactLists:true,bugButton:false});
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
    await snap('manage-'+tag+(scale===100?'':'-'+scale));
  };
  const narrow=width===320;
  const click=label=>btn(label).click();
  const back=()=>click('Назад');
  try {
    if(!process.env.RETURN_ONLY && (width===390 && theme==='light' && scale===100)) {
      for (const [route,first,second] of [['watch','Первый фильм','Второй фильм'],['ideas','Тема друзей','Книги клуба'],['wishes','Лена','Аня']]) {
        await page.goto(origin+'/'+route);
        const row=name=>route==='wishes' ? role('tab',name) : txt(name);
        await row(first).waitFor();await row(second).waitFor();
        await click('Все группы');await role('radio','Книжный клуб').click();
        await btn('Книжный клуб').waitFor();
        await row(first).waitFor({state:'hidden'});await row(second).waitFor();
        if(route==='ideas') await txt('Личная тема').waitFor();
        await capture(route);
        await click('Книжный клуб');await role('radio','Все группы').click();
        await row(first).waitFor();
      }
      assert.deepEqual(errors,[]);
    }
    if(!groups.length){
      await page.goto(origin+'/settings/groups');
      await txt('Групп пока нет').waitFor();
      await capture('empty');
      await page.goto(origin+'/ideas');
      await click('Личное');
      await click('Кто увидит мои записи?');
      await txt('Участники увидят список «Хочу». Видимость дел вы выберете до вступления. Личные заметки останутся у вас.').waitFor();
      await capture('personal');
      await click('Закрыть');
    }else{
      const all='Группа: Все группы';
      await page.goto(origin+'/home');
      await btn(all).waitFor();
      await txt('Поход').waitFor();await txt('Встреча клуба').waitFor();
      await click(all);await txt('Какие записи показать?').waitFor();
      await capture('picker');
      if(scale===100){
        await typography('Какие записи показать?',600,narrow?21:23,narrow?24.78:27.14,narrow?13:17);
        await typography('Книжный клуб',500,15,20,narrow?46:50);
      }
      assert.equal(await role('radio','Все группы').getAttribute('aria-checked'),'true');
      await role('radio','Книжный клуб').click();
      await btn('Группа: Книжный клуб').waitFor();
      await txt('Поход').waitFor({state:'hidden'});await txt('Встреча клуба').waitFor();
      await click('Группа: Книжный клуб');
      assert.equal(await role('radio','Книжный клуб').getAttribute('aria-checked'),'true');
      await role('radio','Все группы').click();
      await txt('Поход').waitFor();
      await click(all);
      await click('Управление группами');
      await txt('Мои группы').waitFor();await txt('Создатель · 3 участника').waitFor();
      await txt('Администратор · 4 участника').waitFor();
      await capture('groups');
      if(scale===100){
        await typography('Мои группы',600,narrow?22:24,narrow?24.86:27.12,narrow?49:54);
        await typography('Книжный клуб',500,narrow?14:15,narrow?18.2:19.5,narrow?13:17);
        await typography('Создать группу',500,narrow?14:15,narrow?18.2:19.5,narrow?44:50);
        const color = label=>txt(label).evaluate(el=>getComputedStyle(el).color);
        assert.notEqual(await color('Создать группу'),await color('Книжный клуб'));
        assert.equal(await color('Создать группу'),await color('Вступить по коду'));
        await typography('Создатель · 3 участника',500,12,16,narrow?13:17);
      }
      await click('Книжный клуб');
      await btn('Выйти из группы').waitFor();
      await back();await txt('Мои группы').waitFor();
      for(const [label,field] of [['Создать группу','Название группы'],['Вступить по коду','Код приглашения']]){
        await click(label);await role('textbox',field).waitFor();
        await back();await txt('Мои группы').waitFor();
      }
      await back();await btn(all).waitFor();
      await click(all);await click('Закрыть');await btn(all).waitFor();
      if(scale===100) {
        const openList=async()=>{
          await click(all);await click('Управление группами');await click('Книжный клуб');
          await click(/^Смотреть,/);await btn('Назад в группу «Книжный клуб»').waitFor();
          await txt('Второй фильм').waitFor();
        };
        await openList();await click('Книжный клуб');
        await role('radio','Друзья').click();await txt('Первый фильм').waitFor();
        await click('Назад в группу «Друзья»');
        await page.waitForURL('**/group/g*');await txt('Друзья').waitFor();
        await back();await txt('Мои группы').waitFor();await back();
        await click('Группа: Друзья');await role('radio','Все группы').click();
        await openList();await click('Книжный клуб');
        await role('radio','Все группы').click();
        await page.waitForURL(url=>url.pathname==='/watch');
        await txt('Первый фильм').waitFor();await txt('Второй фильм').waitFor();
        assert.equal(await btn(/^Назад в группу/).count(),0);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('OK',width,theme,scale);
  }catch(e){
    await snap('manage-failed');
    console.log(page.url(),(await page.locator('body').innerText()).slice(-440),errors);
    throw e;
  }finally{await page.close()}
}
try {
  const cases=[[390,'light'],[320,'light'],[320,'dark',110],[390,'light',75],[390,'dark'],[320,'dark']];
  for(const c of cases.slice(Number(process.env.START||0),Number(process.env.CASES||cases.length))) await check(...c);
} finally {await browser.close();}
