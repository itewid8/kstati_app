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
  const users=[me],groups=[];
  const trash = [1,2,3].map(n=>({
    kind:'task', deletedAt:stamp('12:00'), batch:'a',
    item:{id:'d'+n,title:'Дело '+n,createdAt:stamp('09:00'),createdBy:me.id,groupId:'@me',people:[],only:false},
  }));
  const feedback=[], external=[];
  let offline=scale===75;
  const chart=count=>{
    const days=Array.from({length:count},(_,i)=>{
      const n=count-1-i;
      const day=new Date(Date.parse(date)-86400000*n).toISOString().slice(0,10);
      const charged=[12,9,14,0,24,6,11][n%7], missed=n<3?1:0;
      return {day,n:charged+missed,charged,missed,tokens:charged*200,kop:0,rules:0,sttSec:0,src:{}};
    });
    const recent=Array.from({length:20},(_,i)=>{
      const n=i<13?0:1;
      return {id:'cmd'+i,src:'voice',ts:stamp(n?'15:'+String(59-i):i===0?'17:15':'16:'+String(59-i),days.at(-1-n).day),
        calls:i===1?2:i===3?0:1,tokens:i===0?1253:i===3?0:2387,kop:0,sttSec:2,
        charged:i!==2&&i!==15,result:i===2||i===15?'unknown':i===0?'queryPlans':'items',path:i===3?'rules':'full',
        text:['Просмотр расписания','Два дела из одной фразы','Фраза непонятна','Перенос дела'][i]??'Запись '+i};
    });
    return {days,recent};
  };
  const page = await browser.newPage({ viewport:{width, height:width===390?844:640}, isMobile:true, hasTouch:true,
    colorScheme:theme, timezoneId:'Europe/Moscow', serviceWorkers:'block' });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(stamp('14:15')));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());

    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'* , Authorization'};
    if (route.request().method()==='OPTIONS') return route.fulfill({headers,status:204});
    if(url.pathname.endsWith('/voice/quota')) return route.fulfill({headers,json:{used:12,left:18,limit:30}});
    if(url.pathname.endsWith('/feedback')) {
      feedback.push(route.request().postDataJSON());
      return route.fulfill({headers,json:{ok:true}});
    }
    if(url.pathname.endsWith('/stats/spend')) {
      if(offline) return route.fulfill({headers,status:503,json:{}});
      return route.fulfill({headers,json:chart(Number(url.searchParams.get('days')))});
    }
    if(url.pathname.endsWith('/ops')) return route.fulfill({headers,json:{results:[]}});
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if (url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) {external.push(url.pathname);return route.abort();}
    const file = path.resolve(dir, '.' + (url.pathname==='/settings/app'?'/index.html':decodeURIComponent(url.pathname)));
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
    await snap('options-'+tag+(scale===100?'':'-'+scale));
  };
  const click=name=>btn(name).click();
  const radio=name=>role('radio',name).click();
  const back=()=>click('Назад');
  const save=()=>click('Сохранить');
  const css=async name=>txt(name).evaluate(el=>getComputedStyle(el).color);
  try {
    await page.goto(origin+'/settings/app');
    await txt('Кнопка записи').waitFor();
    await capture('menu');
    if(scale===100) await typography('Кнопка записи','GeistMono_600',9.5,12,26);
    const checkTitle=async name=>{
      if(scale===100) await typography(name,'Geist_700',24,28,66);
    };
    await checkTitle('Настройки');
    if(!process.env.ONLY_USAGE) {
      await click('Тема');
      await role('radio','Тёмная').waitFor();
      await capture('theme');
      const color=await css('Оформление приложения');
      const target=theme==='light'?'Тёмная':'Светлая';
      await radio(target);
      assert.notEqual(await css('Оформление приложения'),color);
      await back();
      await txt('Сохранить изменения?').waitFor();
      await click('Продолжить редактирование');
      await click('Отмена');
      await click('Тема');
      assert.equal(await css('Оформление приложения'),color);
      await radio(target);await save();await page.getByRole('radio',{name:target,checked:true}).last().waitFor();
      await click('Тема');await radio('Системная');await save();
      await click('Масштаб интерфейса');
      await role('radio','110%').waitFor();
      await capture('scale');
      await radio(scale===110?'75%':'110%'); await back(); await click('Выйти без сохранения');
      await click('Голосовой ввод');
      await btn('Нажать REC').waitFor();
      await capture('voice');await checkTitle('Голосовой ввод');
      await click('Нажать REC');await txt('Идёт имитация записи…').waitFor();
      await click('Закончить');await txt('Запись завершена. Команда не списана.').waitFor();
      await radio('Удержание');
      await btn('Удерживать REC').scrollIntoViewIfNeeded();
      const box=await btn('Удерживать REC').boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down(); await btn('Отпустите REC').waitFor(); await page.mouse.up();
      await txt('Запись завершена. Команда не списана.').waitFor();
      await radio('Английский');await save();for (const name of ['Удерживать','Английский']) await page.getByRole('radio',{name,checked:true}).last().waitFor();
      await click('Напоминания');await txt('Напоминания на телефоне').waitFor();await capture('reminders');
      await click('Закрыть');
      await click('О приложении');await txt('Кстати').waitFor();await capture('about');await back();
    }
    if(!process.env.NO_USAGE) {
      await back();
      await txt('осталось 18').waitFor();
      await click('Голосовые команды');
      if(offline) {
        await btn('Повторить').waitFor();await capture('offline');
        offline=false;await click('Повторить');
      }
      await txt('10,9').waitFor();await capture('usage');await checkTitle('Голосовые команды');
      await click('Как считается');await btn('Показать пример').waitFor();await capture('help');
      await click('Показать пример');await btn('Разобрать пример').waitFor();await capture('example');
      await click('Разобрать пример');await txt('Два дела в одной фразе. Использована одна команда.').waitFor();
      await click('Пример непонятной фразы');await txt('Фразу не удалось понять. Команда не списана.').waitFor();
      await click('Сбросить пример');await btn('Разобрать пример').waitFor();
      await click('Вернуться к лимиту');await btn('Показать пример').waitFor();await click('Закрыть');
      await txt('Просмотр расписания').click();await txt('Токены модели').waitFor();
      await txt('Приложение поняло запрос и показало расписание. Просмотр по голосовой команде входит в лимит.').waitFor();
      await capture('entry');await click('К истории');
      await radio('Без списания');await txt('Фраза непонятна').click();await txt('Способ разбора').waitFor();await click('К истории');
      await radio('Все');await click(/Ещё записи/);await txt('Запись 19').waitFor();
      await click('Предыдущий день');await btn('Все дни').waitFor();await capture('selected');
      await click('Все дни');await radio('30 дней');
      await btn(/21 ноя/).waitFor();await capture('month');
      await back();
      await click('Настройки приложения');
    }
    if(!process.env.ONLY_USAGE) {
      const toggle=role('switch','Кнопка отзыва');
      await toggle.click();await toggle.click();
      await click('Обратная связь');
      const message=role('textbox','Текст отзыва');
      await message.waitFor();await capture('simple');await checkTitle('Обратная связь');
      if(scale===100) {
        const font=await message.evaluate(e=>{
          const c=getComputedStyle(e);
          return [c.fontFamily,c.fontSize,c.lineHeight];
        });
        assert.match(font[0],/Geist_400/);
        assert.deepEqual(font.slice(1),['16px','22px']);
      }
      await click('Что получит поддержка');await btn('Закрыть сведения').waitFor();await capture('meta');
      await click('Закрыть сведения');await radio('Предложение');await message.fill('Проверка формы');
      await back();await txt('Сохранить черновик?').waitFor();await capture('draft');
      await click('Сохранить черновик');await message.waitFor({state:'hidden'});await txt('Черновик').waitFor();
      await click('Обратная связь');await message.waitFor();assert.equal(await message.inputValue(),'Проверка формы');
      assert.equal(feedback.length,0);
      await click('Отправить отзыв');await message.waitFor({state:'hidden'});
      assert.equal(feedback.length,1);
      assert.deepEqual(Object.keys(feedback[0]).sort(),['device','kind','text']);
      assert.equal(feedback[0].kind,'idea');
      await click('Обратная связь');await message.waitFor();
      assert.equal(await message.inputValue(),'');
      await message.fill('Черновик');await back();await click('Удалить черновик');
      await message.waitFor({state:'hidden'});await txt('Черновик').waitFor({state:'hidden'});
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(external.filter(p=>p.includes('voice')||p.includes('feedback')),[]);
    console.log('OK',width,theme,scale);
  } catch(error) {
    await snap('options-failed');
    console.log((await page.locator('body').innerText()).slice(-370),errors);
    throw error;
  } finally {await page.close();}
}
try {
  const cases=[[390,'light'],[320,'light'],[390,'dark'],[320,'dark'],[320,'dark',110],[390,'light',75]];
  for(const c of cases.slice(0,Number(process.env.CASES||cases.length))) await check(...c);
} finally {await browser.close();}
