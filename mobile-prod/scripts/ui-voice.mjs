// EXPO_PUBLIC_API_URL=https://fixture.test npx expo export -p web --output-dir dist-web
// node scripts/ui-voice.mjs [dist-web] [сценарий…]. Синтетические данные, весь сетевой обмен перехватывается.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'] });
const date = '2026-12-20';
const stamp = (hhmm, day = date) => day + 'T' + hhmm + ':00+03:00';
async function check(width, theme, scenario, group='@me') {
  const me={id:'me',name:'Тест',color:'blue',hasPassword:true};
  const users=[me],groups=[{id:'g',name:'Друзья',category:'other',ownerId:'me',adminIds:[],memberIds:['me']}];
  if(scenario==='solo'||scenario==='filmSolo') groups.length=0;
  else groups.push({...groups[0],id:'other',name:'Команда'});
  const isTask=['task','pair','solo','duplicate','edit','rerecord','retryFail','both','exhaust'].includes(scenario);
  const del=['delete','deleteOnce','deleteSeries'].includes(scenario);
  const move=['move','moveEdit','moveOnce','moveCancel','moveBlocked'].includes(scenario);
  const agenda=['show','showCurrent','emptyDay','showWeek'].includes(scenario);
  const repeat=['deleteOnce','deleteSeries','moveOnce'].includes(scenario);
  const date2='2026-12-21';
  const task=(id,title,time,groupId='g')=>({id,title,time,date,groupId,share:{g:groupId==='g',other:groupId==='other'},
    createdBy:'me',createdAt:stamp('08:00'),doneAt:null});
  const target=task('tickets','Купить билеты','20:30');
  if(repeat) Object.assign(target,{date:'2026-12-13',repeat:{freq:'week',every:1}});
  if(scenario==='moveBlocked'){
    groups[0].ownerId='otherUser';groups[0].memberIds.push('otherUser');
    users.push({id:'otherUser',name:'Участник'});
    Object.assign(target,{createdBy:'otherUser',in:['g']});
  }
  const tasks=agenda&&scenario!=='emptyDay'?[task('order','Забрать заказ','10:00'),task('cafe','Встреча в кофейне','15:30','other'),
    task('ice','Каток в парке','18:30'),target]:move||del?[target]:[];
  const special={
    wish:{title:'Новое желание',phrase:'Хочу термос для походов',item:{type:'wish',data:{title:'Термос для походов',note:'',link:''}}},
    film:{title:'Новый фильм',phrase:'Хочу посмотреть «Идеальные дни»',item:{type:'watch',data:{title:'Идеальные дни',year:null,kind:null,genres:[],origin:null}}},
    note:{title:'Новая заметка',phrase:'Запиши, взять с собой термос и запасные перчатки',item:{type:'idea',data:{title:'# Взять с собой\nТермос и запасные перчатки',topicId:null,newTopic:null}}},
    subtask:{title:'Подзадача',phrase:'В пять вечера купить сувениры',item:{type:'task',data:{title:'Купить сувениры',parentId:'plan',date,time:'17:00'}}},
  }[scenario==='filmSolo'?'film':scenario==='noteTopic'?'note':scenario];
  if(scenario==='noteTopic') special.item.data.newTopic='Сборы';
  if(scenario==='subtask') tasks.push(task('plan','Поездка','09:00'));
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kstati:kstati-state')).state);
  const hold=scenario.startsWith('hold');
  const quota={used:12,left:18,limit:30};
  if(scenario==='spent') Object.assign(quota,{used:30,left:0});
  if(scenario==='last') Object.assign(quota,{used:29,left:1});
  const uploads=[];
  const page = await browser.newPage({ viewport:{width, height:width===390?720:640}, isMobile:true,userAgent:"Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36", hasTouch:true,
    colorScheme:theme, timezoneId:'Europe/Moscow', serviceWorkers:'block' });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setSystemTime(new Date(stamp('14:15')));
  await page.addInitScript(({blocked,slowStart})=>{
    window.requests=0;
    navigator.mediaDevices.getUserMedia=async ()=>{
      window.requests++;
      if(slowStart && window.requests===1) await new Promise(resolve=>setTimeout(resolve,650));
      if(blocked) throw new DOMException('Denied','NotAllowedError');
      // Синтезируем тестовый сигнал разной громкости без чтения микрофона.
      const ctx=new AudioContext(), dest=ctx.createMediaStreamDestination();
      const source=ctx.createOscillator(), gain=ctx.createGain();
      source.connect(gain).connect(dest);
      gain.gain.setValueAtTime(.02,ctx.currentTime);
      gain.gain.setValueAtTime(.6,ctx.currentTime+.35);
      source.start();
      return dest.stream;
    };
  },{blocked:scenario==='blocked',slowStart:scenario==='holdArming'});
  const restart=scenario==='holdRestart'||scenario==='holdRelease';
  if(restart) await page.addInitScript(()=>{
    // На телефоне предыдущая запись может ещё завершаться, когда палец уже вернулся на REC.
    const stop=MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop=function(){
      MediaRecorder.prototype.stop=stop;
      setTimeout(()=>stop.call(this),750);
    };
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());

    const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'* , Authorization'};
    if (route.request().method()==='OPTIONS') return route.fulfill({headers,status:204});
    if(url.pathname.endsWith('/ops')){
      return route.fulfill({headers,json:{results:[]}});
    }
    if(url.pathname.endsWith('/voice/quota')) return route.fulfill({headers,json:quota});
    if(url.pathname.endsWith('/voice')){
      const {groupId,audio}=route.request().postDataJSON();
      uploads.push({groupId,length:audio.length});
      await new Promise(resolve=>setTimeout(resolve,650));
      if(scenario==='server'||(scenario==='retryFail'&&uploads.length===2)) return route.fulfill({headers,status:500,json:{error:'server'}});
      const item={key:'a',type:'task',data:{title:'Забрать книгу',date,time:'13:00',people:['me']}};
      const second={...item,key:'b',data:{...item.data,title:'Отнести куртку в химчистку',date:'2026-12-21',time:'09:00'}};
      const change={key:'c',type:'task',candidates:['tickets'],chosen:'tickets',...(repeat&&{occ:date})};
      const result=special?{type:'items',items:[{key:'special',...special.item}]}:del||move?{type:'changes',changes:[{...change,action:del?'delete':'update',...(move&&{patch:{date:date2,time:'19:00'}})}]}
        :agenda?{type:'queryPlans',plans:{from:date,to:scenario==='showWeek'?'2026-12-26':date,query:'',scope:{kind:scenario==='showCurrent'?'current':'me'}}}
        :isTask ? {type:'items',items:['pair','edit','rerecord','retryFail','both'].includes(scenario)?[item,second]:[item]}:{type:'unknown'};
      const phrase=special?special.phrase:del?'Удали дело «Купить билеты»':move?'Перенеси покупку билетов на завтра на семь вечера':agenda?'Какие у меня планы на сегодня?':result.items?.length===2?'Сегодня в час дня забрать книгу, а завтра в девять отнести куртку в химчистку':'Забрать книгу';
      const left=scenario==='exhaust'?0:17;
      return route.fulfill({headers,json:{cmdId:'example',spend:{tokens:special?0:move||del?685:agenda?1333:scenario==='duplicate'?0:2551,rub:0,charged:!!special||isTask||del||move||agenda,limit:30,left},transcript:scenario==='silent'?'':phrase,left,result}});

    }
    if (url.pathname.endsWith('/activity')) return route.fulfill({headers,json:{events:[]}});
    if(url.pathname.endsWith('/voice/rate')) return route.fulfill({headers,json:{ok:true}});
    if(url.pathname.endsWith('/sync')&&scenario==='offline') return route.abort();
    if(url.pathname.endsWith('/sync')) return route.fulfill({headers,json:{me,users,groups,items:{},tasks:scenario==='duplicate'?[{id:'existing',groupId:'g',title:'Забрать книгу',date,time:'13:00',createdBy:'me',createdAt:stamp('10:00'),doneAt:null}]:tasks,wishes:{},
      prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}}});
    if (url.origin!==origin) return route.abort();
    const file = path.resolve(dir, '.' + (['/settings/groups','/home','/ideas','/watch','/wishes'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    return file.startsWith(dir + path.sep) ? route.fulfill({path:file}) : route.abort();
  });
  await page.addInitScript(state => localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state})),
    {session:{token:'local-only'},me,users,groups,currentGroupId:group,micMode:hold?'hold':'tap',...(scenario==='spent'?{voiceQuotaDay:date,voiceQuota:quota}:{}),compactLists:true,bugButton:false});
  const role = (kind,name) => page.getByRole(kind,{name,exact:typeof name==='string'}).last();
  const btn = name => role('button',name);
  const txt = name => page.getByText(name,{exact:true}).last();
  const snap=async tag=>{
    await page.waitForTimeout(170);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'voice-'+tag+'-'+width+'-'+theme+'.png')});
  };
  try {
    // Этот набор проверяет прежний путь с тестовым ответом POST /voice.
    await page.addInitScript(()=>localStorage.setItem('kstati.tinyasr','0'));
    await page.goto(origin+'/home');
    const rec=btn('Голосовая команда');
    await rec.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(360);
    const box=await rec.boundingBox(), x=box.x+box.width/2,y=box.y+box.height/2;
    if(scenario==='holdAgain'||restart||scenario==='holdArming'){
      // Отмена пальцем, затем снова запись: плавно (иконка меняется под пальцем) и рывком (палец сразу за кнопкой)
      const cdp=await page.context().newCDPSession(page);
      const touch=(type,px)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:px===undefined?[]:[{x:px,y,id:1}]});
      const arming=scenario==='holdArming';
      for(const [far,steps] of (restart||arming)?[[130,6]]:[[150,50],[330,6],[100,8],[150,50]]){
        await touch('touchStart',x);
        if(arming) await page.waitForFunction(()=>window.requests===1);
        else {
          await txt('Говорите').waitFor();
          await page.waitForTimeout(800);
        }
        for(let i=1;i<=steps;i++){await touch('touchMove',x-far*i/steps);await page.waitForTimeout(16)}
        await txt('Говорите').waitFor({state:'hidden'});
        await touch('touchEnd');
        await page.waitForTimeout(restart||arming?40:400);
        assert.equal(uploads.length,0);
      }
      if(scenario==='holdRelease'){
        // Отпущенное за время остановки касание не должно включить микрофон в фоне.
        const count=await page.evaluate(()=>window.requests);
        await touch('touchStart',x);
        await page.waitForTimeout(80);
        await touch('touchEnd');
        await page.waitForTimeout(850);
        assert.equal(await page.evaluate(()=>window.requests),count);
        assert.equal(await txt('Говорите').isVisible(),false);
        assert.equal(uploads.length,0);
      }
      await touch('touchStart',x);
      await txt('Говорите').waitFor();
      await page.waitForTimeout(1200);
      await touch('touchEnd');
      await txt('Не понял фразу').waitFor();
      assert.equal(uploads.length,1);
      assert.deepEqual(errors,[]);
      return console.log('OK',width,theme,scenario,group);
    }
    if(hold){await page.mouse.move(x,y);await page.mouse.down()} else await rec.click();
    const initial=({spent:'Команды закончились',blocked:'Микрофон недоступен',offline:'Нет сети'})[scenario];
    if(initial){
      await txt(initial).waitFor();
      await snap(scenario);
      if(scenario!=='blocked') assert.equal(await page.evaluate(()=>window.requests),0);
      await btn('Добавить вручную').click();
      await txt('Что добавить?').waitFor();
      assert.equal(uploads.length,0);
    } else {
      await txt('Говорите').waitFor();
      if(scenario==='holdShort'){
        await page.mouse.up();
      } else {
        await txt(scenario==='last'?'Осталась одна':'Осталось 18 из 30').waitFor();
        await txt('00:01').waitFor();
        await snap(hold?'hold':'live');
        const heights=await txt('00:01').evaluate(el=>Array.from(el.previousElementSibling.children,b=>b.getBoundingClientRect().height));
        assert.equal(heights.length,54);
        assert.ok(Math.max(...heights)>Math.min(...heights)+7,heights.join());
        assert.ok(await btn('Закончить запись').isVisible());
        if(hold){
          await txt('Отпустите для разбора').waitFor();
          if(scenario==='holdLeft') await page.mouse.move(x-100,y,{steps:8});
          if(scenario==='holdUp') await page.mouse.move(x,y-100,{steps:8});
          await page.mouse.up();
        }else if(scenario==='cancel') await btn('Отмена').click();
        else if(scenario==='last') await btn('Закончить запись').click();
        else await btn('Разобрать').click();
      }
      const cancel=['holdLeft','holdUp','holdShort','cancel'].includes(scenario);
      await txt('Говорите').waitFor({state:'hidden'});
      if(cancel){
        await page.waitForTimeout(900);
        assert.equal(uploads.length,0);
        await rec.waitFor();
      }else{
        await txt('Разбираем фразу…').waitFor();
        await snap('processing');
        if(scenario==='drop'){
          await btn('Отменить').click();
          await page.waitForTimeout(1100);
          assert.equal(await txt('Не понял фразу').count(),0);
        }else{
          const title=special?special.title:scenario==='moveBlocked'?'Нет прав на изменение этого дела':move?'Перенести дело?':del?'Удалить дело?':agenda?'Планы на сегодня':isTask?(['pair','edit','rerecord','retryFail','both'].includes(scenario)?'Новые дела':'Новое дело'):({silent:'Не слышно речи',task:'Забрать книгу',server:'Не удалось разобрать'})[scenario]??'Не понял фразу';
          if(scenario==='showWeek') await btn('Открыть неделю').waitFor();
          else await txt(title).waitFor();
          await snap(scenario);
          assert.equal(uploads.length,1);
          assert.equal(uploads[0].groupId,group==='@me'&&groups.length?'g':group);
          assert.ok(uploads[0].length>100);
          if(special){
            assert.equal(await btn('Открыть редактор').count(),1);
            await btn('Открыть редактор').click();
            await page.waitForTimeout(850);
            await snap('open-'+scenario);
            const flush=()=>page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
            if(scenario==='filmSolo'){
              await btn('Войти по коду').waitFor();
              await btn('Закрыть').click();
            }else if(special.item.type==='idea'){
              assert.match(new URL(page.url()).pathname,/^\/note\/[a-z0-9]+$/);
              assert.equal(new URL(page.url()).search,'');
              const text=await page.locator('body').innerText();
              assert.ok(text.includes('Взять с собой')&&text.includes('Термос и запасные перчатки'));
              assert.equal((await read()).voiceNoteSeed,undefined);
              await btn('Готово').click();
              await flush();
              const current=await read();
              assert.equal(current.ideas.length,1);
              assert.ok(current.ideas[0].text.includes('Термос и запасные перчатки'));
              if(scenario==='noteTopic'){
                assert.equal(current.topics[0].title,'Сборы');
                assert.equal(current.ideas[0].topicId,current.topics[0].id);
              }
              await btn('Назад').click();
              await page.waitForURL('**/home');
              await flush();
              assert.equal((await read()).ideas.length,1);
            }else{
              if(scenario==='film'){
                assert.ok(await btn('Сохранить').isDisabled());
                await btn('Группа: Друзья').click();
              }
              await btn('Сохранить').click();
              await btn('Сохранить').waitFor({state:'hidden'});
              await flush();
              const current=await read();
              const list=scenario==='subtask'?current.tasks:scenario==='wish'?current.wishes:current.watch;
              const saved=list.find(t=>t.title===special.item.data.title);
              assert.ok(saved);
              if(scenario==='film') assert.equal(saved.groupId,'g');
              if(scenario==='subtask'){
                assert.equal(saved.parentId,'plan');
                assert.equal(saved.groupId,'g');
                assert.equal(saved.time,'17:00');
              }
            }
          }
          if(del||move){
            const before=async()=>{
              const list=(await read()).tasks;
              assert.equal(list.length,1);
              assert.equal(list[0].date,target.date);
              assert.equal(list[0].time,target.time);
              assert.equal(list[0].skipDates?.length??0,0);
            };
            await before();
            if(scenario==='moveBlocked'){
              assert.equal(await btn('Перенести').count(),0);
            }else if(scenario==='moveCancel'){
              await page.keyboard.press('Escape');
              await txt(title).waitFor({state:'hidden'});
              await before();
            }else {
              if(['moveOnce','moveEdit'].includes(scenario)){
                await btn('Изменить · Купить билеты').click();
                await btn('Сохранить').waitFor();
                await snap('edit-'+scenario);
                await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
                await before();
                await btn('Сохранить').click();
                await btn('Сохранить').waitFor({state:'hidden'});
                await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
                await before();
                await page.keyboard.press('Escape');
                await txt('Закрыть без сохранения?').waitFor();
                await btn('Продолжить редактирование').click();
              }
              if(scenario==='deleteSeries') await role('radio','Вся серия').click();
              const confirm=move?'Перенести':!repeat?'Удалить дело':scenario==='deleteSeries'?'Удалить всю серию':'Удалить один раз';
              await btn(confirm).click();
              await btn('Вернуть').waitFor();
              await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
              const after=await read();
              assert.equal(new URL(page.url()).pathname,'/home');
              if(move){
                const moved=after.tasks.find(t=>t.date===date2);
                assert.equal(moved?.time,'19:00');
                assert.equal(moved.title,target.title);
                assert.equal(after.tasks.length,repeat?2:1);
              }else if(scenario!=='deleteOnce'){
                assert.equal(after.tasks.length,0);
                assert.ok(JSON.stringify(after.trash).includes(target.title));
              }
              if(repeat&&scenario!=='deleteSeries') assert.deepEqual(after.tasks.find(t=>t.id===target.id)?.skipDates,[date]);
              await btn('Вернуть').click();
              await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
              await before();
              assert.equal((await read()).trash.length,0);
            }
          }
          if(agenda){
            const week=scenario==='showWeek';
            if(!week){
              if(scenario==='emptyDay') await txt('Сегодня дел нет.').waitFor();
              else {
                const rows=await page.locator('body').innerText();
                assert.ok(rows.includes('Сегодня · 10:00 · Друзья'));
                assert.ok(rows.includes('Сегодня · 15:30 · Команда'));
                assert.ok(rows.includes('Сегодня · 20:30 · Друзья'));
                assert.equal((rows.match(/Сегодня · /g)??[]).length,4);
              }
            }
            await btn(week?'Открыть неделю':'Открыть день').click();
            await page.waitForTimeout(450);
            await snap('calendar-'+scenario);
            const tab=role('tab',week?'Неделя':'День');
            assert.equal(await tab.getAttribute('aria-selected'),'true');
            if(!week) await txt('20').waitFor();
          }
          if(isTask){
            const cb=role('checkbox',/Забрать книгу/);
            await cb.waitFor();
            assert.equal(await cb.getAttribute('aria-checked'),String(scenario!=='duplicate'));
            if(scenario==='duplicate'){
              assert.ok(await btn('Выберите дело').isDisabled());
              await cb.click();
            }
            if(scenario==='pair'){
              await btn('Верный разбор').click();
              await txt('Оценка принята').waitFor();
              assert.ok((await page.locator('body').innerText()).includes('2 551 токен'));
            }
            if(scenario==='exhaust') assert.ok(await btn('Записать заново').isDisabled());
            if(['pair','edit','rerecord','retryFail'].includes(scenario)){
              await btn('Сохранить 2 дела').waitFor();
              await cb.click();
              await btn('Сохранить дело').waitFor();
              if(scenario==='rerecord'||scenario==='retryFail'){
                await btn('Записать заново').click();
                await txt('Говорите').waitFor();
                if(scenario==='retryFail'){
                  await txt('00:01').waitFor();
                  await btn('Разобрать').click();
                  await btn('К результату').click();
                }else await btn('Отмена').click();
                await btn('Сохранить дело').waitFor();
                assert.equal(await cb.getAttribute('aria-checked'),'false');
              }
              if(scenario==='edit'){
                await btn('Изменить · Отнести куртку в химчистку').click();
                await page.waitForTimeout(600);
                await snap('editor');
                await btn('Сохранить').click();
                await btn('Сохранить дело').waitFor();
                assert.equal(await cb.getAttribute('aria-checked'),'false');
                await page.keyboard.press('Escape');
                await txt('Закрыть без сохранения?').waitFor();
                await snap('guard');
                await btn('Продолжить редактирование').click();
              }
            }
            const both=scenario==='both';
            await btn(both?'Сохранить 2 дела':'Сохранить дело').click();
            await txt(both?'Сохранено 2 дела':'Дело сохранено').waitFor();
            await page.waitForTimeout(230);
            const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kstati:kstati-state')).state);
            const saved=(await state()).tasks.filter(t=>t.id!=='existing');
            assert.equal(saved.length,both?2:1);
            assert.equal(saved[0].groupId,uploads[0].groupId);
            if(both) assert.deepEqual(saved.map(t=>t.title).sort(),['Забрать книгу','Отнести куртку в химчистку']);
            else assert.equal(saved[0].title,['pair','edit','rerecord','retryFail'].includes(scenario)?'Отнести куртку в химчистку':'Забрать книгу');
            if(scenario==='solo') assert.equal(saved[0].only,true);
            else assert.deepEqual(saved[0].share,{g:group!=='other',other:group==='other'});
            assert.equal((await state()).currentGroupId,group);
            await btn('Вернуть').click();
            await page.waitForTimeout(270);
            assert.equal((await state()).tasks.filter(t=>t.id!=='existing').length,0);
          }
          if(scenario==='retry'){
            await btn('Записать снова').click();
            await txt('Говорите').waitFor();
            await btn('Отмена').click();
          }
        }
      }
    }
    assert.deepEqual(errors,[]);
    console.log('OK',width,theme,scenario,group);
  }catch(e){
    console.log((await page.locator('body').innerText()).slice(-350),errors,uploads);
    await snap('failure');throw e;
  }finally{await page.close()}
}

const cases = [
  [390,"light","silent"],
  [320,"dark","hold"],
  [390,"dark","holdShort"],
  [320,"light","holdLeft"],
  [390,"dark","holdUp"],
  [390,"light","holdRestart"],
  [320,"dark","holdRelease"],
  [390,"dark","holdArming"],
  [390,"light","holdAgain"],
  [320,"dark","holdAgain"],
  [320,"light","blocked"],
  [390,"dark","spent"],
  [320,"light","last"],
  [390,"dark","server"],
  [320,"light","retry"],
  [390,"dark","cancel"],
  [320,"light","drop"],
  [390,"light","pair"],
  [320,"dark","duplicate"],
  [390,"dark","solo"],
  [320,"light","task","other"],
  [390,"light","rerecord"],
  [320,"dark","exhaust"],
  [390,"dark","offline"],
  [390,"light","edit"],
  [320,"light","rerecord"],
  [320,"light","retryFail"],
  [390,"dark","both"],
  [390,"light","move"],
  [390,"light","delete"],
  [320,"dark","moveOnce"],
  [320,"light","deleteOnce"],
  [390,"dark","deleteSeries"],
  [320,"dark","moveBlocked"],
  [320,"light","moveEdit"],
  [390,"dark","moveCancel"],
  [390,"light","showCurrent"],
  [320,"dark","show"],
  [390,"dark","emptyDay"],
  [320,"light","showWeek"],
  [390,"light","note"],
  [390,"light","wish"],
  [320,"dark","film"],
  [320,"light","subtask"],
  [390,"dark","filmSolo"],
  [320,"dark","noteTopic"]
];
const only = process.argv.slice(3);
try {
  const selected = only.length ? cases.filter(([, , name]) => only.includes(name)) : cases;
  assert.ok(selected.length, 'Нет такого сценария');
  for(const args of selected) await check(...args);
} finally {
  await browser.close();
}
