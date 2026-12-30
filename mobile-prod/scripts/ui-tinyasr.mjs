// Запускается из mobile-prod после Expo export с EXPO_PUBLIC_API_URL=https://fixture.test.
// node scripts/ui-tinyasr.mjs path/to/test.wav [каталог сборки] — синтетический WAV «Завтра в пять вечера купить молоко».
// Микрофон имитируется, все сетевые обращения перехвачены. TinyASR и запись MediaRecorder настоящие.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const wav = readFileSync(process.argv[2]).toString('base64');
const root = path.resolve(process.argv[3] || 'dist-web');
const origin = 'https://layout.test';
const me = {id:'me',name:'Тест',color:'blue',hasPassword:true};
const groups = [{id:'g',name:'Друзья',category:'other',ownerId:'me',adminIds:[],memberIds:['me']}];
const quota = {used:12,left:18,limit:30};
const browser = await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const errors=[];
try {
  const page = await browser.newPage({viewport:{width:390,height:760},isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/135 Mobile Safari/537.36',serviceWorkers:'block',locale:'ru-RU'});
  page.setDefaultTimeout(12500);
  page.on('pageerror',e=>errors.push(e.message));
  const requests=[],assets=[];
  let unavailable=false, releaseModel;
  const gate=new Promise(resolve=>{releaseModel=resolve});
  await page.context().route('**/*', async route=>{
    const r=route.request(),u=new URL(r.url()),url=u.pathname;
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'*, Authorization'};
    const json=value=>route.fulfill({headers,json:value});
    if (r.method()==='OPTIONS')return route.fulfill({headers,status:204});
    if (url.endsWith('/voice/quota'))return json(quota);
    if (url.endsWith('/sync'))return json({me,users:[me],groups,items:{},tasks:[],wishes:{},prefs:{reminders:null,overrides:{}},revs:{groups:{},owners:{me:1}}});
    if (url.endsWith('/activity'))return json({events:[]});
    if (url.endsWith('/ops'))return json({results:[]});
    if (/\/(?:voice|voice\/text|feedback\/voice)$/.test(url)){
      requests.push({url,body:r.postDataJSON()});
      return json({result:{type:'unknown'},left:17,transcript:'Тест'});
    }
    if (u.origin!==origin)return route.abort();
    if (url.startsWith('/tinyasr/'))assets.push(url);
    if (unavailable&&url.endsWith('tinyasr.wasm'))return route.abort();
    if (url.endsWith('.tzf.gz'))await gate;
    const file=path.resolve(root,'.'+(['/home','/settings/feedback'].includes(url)?'/index.html':url));
    return file.startsWith(root+path.sep)?route.fulfill({path:file}):route.abort();
  });
  await page.addInitScript(({me,groups,wav})=>{
    window.micCalls=0;
    localStorage.setItem('kstati:kstati-state',JSON.stringify({version:6,state:{session:{token:'local-only'},me,users:[me],groups,currentGroupId:'@me',voiceLang:'ru-RU',micMode:'tap',bugButton:true}}));
    navigator.mediaDevices.getUserMedia=async()=>{
      window.micCalls++;
      const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination(),src=ctx.createBufferSource();
      src.buffer=await ctx.decodeAudioData(Uint8Array.from(atob(wav),c=>c.charCodeAt(0)).buffer);
      src.connect(dest);
      await ctx.resume();
      src.start();
      return dest.stream;
    };
  },{me,groups,wav});
  const button=name=>page.getByRole('button',{name,exact:true}).last();
  const download=button('Скачать'), later=button('Позже');
  const noMic=async()=>assert.equal(await page.evaluate(()=>window.micCalls),0);
  async function postpone() {
    await download.waitFor();
    assert((await page.locator('body').innerText()).includes('36 МБ'));
    await later.click();
    await later.waitFor({state:'hidden'});
    await noMic();
    assert.equal(assets.length,0);
  }
  await page.goto(origin+'/home');
  await postpone();
  await button('Голосовая команда').click();
  await postpone();
  await page.setViewportSize({width:320,height:660});
  await page.goto(origin+'/settings/feedback');
  await postpone();
  await button('Надиктовать').click();
  await postpone();
  assert.equal(requests.length,0);
  console.log('Позже, повторный вход и оба микрофона без загрузки и записи OK');
  await page.setViewportSize({width:390,height:760});
  await page.goto(origin+'/home');
  await download.click();
  await button('В фоне').waitFor();
  await noMic();
  await button('В фоне').click();
  await button('В фоне').waitFor({state:'hidden'});
  releaseModel();
  async function cached() {
    return page.evaluate(async()=>{
      const name=(await caches.keys()).find(k=>k.startsWith('kstati-tinyasr-'));
      if(!name)return false;
      const cache=await caches.open(name);
      return (await cache.keys()).length===3;
    });
  }
  async function waitForCache() {
    for(let i=0;i<120;i++) {
      if(await cached())return;
      await page.waitForTimeout(100);
    }
    assert.fail('Файлы модели не попали в кэш');
  }
  await waitForCache();
  await noMic();
  assert.equal(assets.filter(url=>url.endsWith('.tzf.gz')).length,1);
  assert(assets.some(url=>url.endsWith('tinyasr.wasm')));
  console.log('Фоновая загрузка по согласию до включения микрофона OK');
  assets.length=0;
  async function record(mode) {
    if (mode==='legacy')await page.evaluate(()=>localStorage.setItem('kstati.tinyasr','0'));
    // Даже со старой тестовой ссылкой включение TinyASR должно сохраниться.
    await page.goto(origin+'/home'+(mode==='cancel'?'?tinyasr=0':''));
    const rec=button('Голосовая команда');
    await rec.waitFor();
    await page.waitForTimeout(400);
    await rec.click();
    await page.getByText('Говорите',{exact:true}).last().waitFor();
    const started=Date.now();
    if (mode==='live'||mode==='cancel') {
      const words=page.getByText(/завтра|вечера|купить|молоко/iu).last();
      await words.waitFor({timeout:3400});
      const first=await words.innerText();
      assert(await button('Разобрать').isVisible());
      assert.equal(requests.length,0);
      console.log('До остановки через', Date.now()-started, 'мс',first);
      if (mode==='live') {
        await page.getByText(/купить/iu).last().waitFor({timeout:3000});
        assert(await button('Разобрать').isVisible());
        assert.equal(requests.length,0);
      }
    }
    if (mode==='cancel') {
      await button('Отмена').click();
      await rec.waitFor();
      await page.getByText('Говорите',{exact:true}).last().waitFor({state:'hidden'});
      assert(!/купить молоко/iu.test(await page.locator('body').innerText()));
      return;
    }
    await page.waitForTimeout(Math.max(0,3700-(Date.now()-started)));
    if (await button('Разобрать').isVisible())await button('Разобрать').click();
    for(let i=0;!requests.length&&i<100;i++)await page.waitForTimeout(150);
    assert.equal(requests.length,1,JSON.stringify({assets,errors,screen:(await page.locator('body').innerText()).slice(-210)}));
  }
  await record('live');
  const [{body,url}]=requests;
  assert(url.endsWith('/voice/text'),url);
  assert.equal(body.src,'device');
  assert(!Object.hasOwn(body,'audio'));
  assert.match(body.text,/купить молоко/iu);
  assert(!assets.some(url=>/\.(gz|wasm)$/.test(url)),'Повторная загрузка при полном кэше');
  console.log('TinyASR OK',body.text);
  requests.length=0;
  await page.setViewportSize({width:320,height:660});
  await record('cancel');
  assert.equal(requests.length,0);
  await page.goto(origin+'/settings/feedback');
  const field=page.getByLabel('Текст отзыва').last();
  await field.fill('Проверка');
  for (const cancel of [true,false]) {
    await button('Надиктовать').click();
    await page.waitForFunction(()=>/Проверка .*завтра/iu.test(document.querySelector('textarea')?.value),null,{timeout:3400});
    if (!cancel) await page.waitForTimeout(2350);
    await button(cancel?'Отменить запись':'Остановить и распознать').click();
    await button('Надиктовать').waitFor();
    if (cancel)assert.equal(await field.inputValue(),'Проверка');
    else assert.match(await field.inputValue(),/^Проверка завтра [^з]*купить молоко/iu);
  }
  assert.equal(requests.length,0);
  console.log('Диктовка отзыва и отмена OK');
  await page.evaluate(async()=>{
    const name=(await caches.keys()).find(k=>k.startsWith('kstati-tinyasr-'));
    const cache=await caches.open(name);
    await cache.delete((await cache.keys()).find(r=>r.url.endsWith('tinyasr.wasm')));
  });
  assets.length=0;
  unavailable=true;
  await page.goto(origin+'/home');
  await download.waitFor();
  assert.equal(assets.length,0);
  await download.click();
  await button('Повторить').waitFor();
  await noMic();
  assert.equal(requests.length,0);
  console.log('Частичный кэш, сбой загрузки без включения микрофона OK');
  unavailable=false;
  await button('Повторить').click();
  await waitForCache();
  await later.waitFor({state:'hidden'});
  await button('В фоне').waitFor({state:'hidden'});
  await noMic();
  assets.length=0;
  await record('legacy');
  assert(requests[0].url.endsWith('/voice'));
  assert(requests[0].body.audio);
  assert.equal(assets.length,0);
  assert.deepEqual(errors,[]);
  console.log('Cancel and opt-out OK');
} finally {await browser.close()}
