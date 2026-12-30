// EXPO_PUBLIC_API_URL=https://fixture.test npx expo export -p web --output-dir dist-web
// node scripts/ui-calendar.mjs [dist-web]. Только тестовые данные, запросы за пределы браузера не уходят.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = path.resolve(process.argv[2] || 'dist-web');
const origin = 'https://layout.test';
const browser = await chromium.launch({ channel: 'chrome' });
const date = '2026-12-27';
async function check(width, theme, uiScale, gestures = false) {
  const me = { id:'me', name:'Тест', color:'blue' };
  const users = [me, { id:'two', name:'Коллега', color:'green' }];
  const groups = [{ id:'g', name:'Команда', category:'other', ownerId:'me', adminIds:[], memberIds:['me','two'] }];
  const task = (id, title, d, time, endTime, extra={}) => ({
    id, title, groupId:'g', createdBy:'me', date:'2026-12-'+d, time, endTime,
    createdAt:'2026-12-20T08:00:00+03:00', people:['me'], ...extra,
  });
  const tasks = [
    task('first','Билеты на поезд',21,'08:45','09:30'),
    task('next','Записаться к врачу',21,'10:00','11:00'),
    task('evening','Смена',22,'19:00','00:00',{endDate:'2026-12-23'}),
    task('during','Перерыв',22,'20:00',null),
    task('overlap','Кофе',23,'10:00','11:30'),
    task('call','Звонок',23,'10:00','10:30',{people:['two']}),
    task('third','Курьер',23,'10:15','11:15'),
    task('gym','Зал',24,'08:30','10:30'),
    task('post','Почта',25,'10:00','11:30'),
    task('ice','Каток',26,'09:30','11:30',{people:['two']}),
    task('gift','Выбрать подарки',26,null,null),
    task('park','Парк',27,'11:00','13:00',{people:['two']}),
    task('dinner','Ужин',27,'20:15','21:30',{people:['me','two']}),
    task('night','Ночной поезд',27,'23:30','07:15',{endDate:'2026-12-28'}),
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
    if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'cal-'+tag+'-'+width+'-'+theme+'-'+uiScale+'.png')});
  };
  const view = async name => {
    const tab = role('tab',name);
    if (await tab.getAttribute('aria-selected')!=='true') await tab.tap();
    await page.getByRole('tab',{name,exact:true,selected:true}).waitFor();
  };
  try {
    await page.goto(origin+'/home');
    // Общие кнопки и поле группы сохраняют размеры и координаты даже в компактном масштабе.
    const bar = () => btn('Поиск').evaluate(el => Array.from(el.parentElement.querySelectorAll(':scope > [role="button"]'), button => {
      const {x,y,width,height} = button.getBoundingClientRect();
      return [x,y,width,height];
    }));
    await btn('Поиск').waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Координаты самой надписи, а не только окружающей её кнопки.
    const groupText = () => btn('Поиск').evaluate(search => {
      const button = search.parentElement.querySelector(':scope > [role=button]');
      const label = Array.from(button.querySelectorAll('*')).find(el => el.firstChild?.nodeType === 3 && el.textContent.trim());
      const style = getComputedStyle(label);
      const range = document.createRange();
      range.selectNodeContents(label);
      const { x, y, width, height } = range.getBoundingClientRect();
      return [label.textContent,style.fontFamily,style.fontSize,style.lineHeight,style.letterSpacing,x,y,width,height];
    });
    const initialName = await groupText();
    assert.equal(initialName[0],groups[0].name);
    const home = await bar();
    assert.equal(home.length,4);
    const navBoxes = () => role('tab','Домой').evaluate(el => Array.from(
      el.parentElement.querySelectorAll('[role="tab"], [role="button"]'), item => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return [x,y,width,height];
      }
    ));
    const homeNav = await navBoxes();
    assert.equal(homeNav.length,7);
    for(const tab of ['Хочу','Смотреть','Заметки']){
      await view(tab);
      assert.deepEqual(await bar(),home,tab);
      assert.deepEqual(await groupText(),initialName,tab+' · надпись группы');
      assert.deepEqual(await navBoxes(),homeNav,tab+' · нижняя панель');
    }
    await view('Дела');
    await view('Неделя');
    await btn('Следующая неделя').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await snap(gestures?'gestures':'week');
    assert.deepEqual(await bar(),home,'Дела');
    assert.deepEqual(await groupText(),initialName,'Дела · надпись группы');
    assert.deepEqual(await navBoxes(),homeNav,'Дела · нижняя панель');
    const snowman = () => role('tab','Неделя').locator('..').locator('[data-winter="sprite"]').boundingBox();
    const initial = await snowman();
    assert.ok(initial && Math.abs(initial.x+initial.width/2-width/2)<1);
    if (gestures) {
      const cdp=await page.context().newCDPSession(page);
      const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{
        type,touchPoints:points.map(([x,y],id)=>({x,y,id})),
      });
      const gesture=async (start,end,wait=0,hold=0)=>{
        await touch('touchStart',start);
        if(wait) await page.waitForTimeout(wait);
        for(let i=1;i<=10;i++){
          await touch('touchMove',start.map(([x,y],j)=>[x+(end[j][0]-x)*i/10,y+(end[j][1]-y)*i/10]));
          await page.waitForTimeout(15);
        }
        if(hold) await page.waitForTimeout(hold);
        await touch('touchEnd',[]);
        await page.waitForTimeout(600);
      };
      await gesture([[width*.72,440]],[[width*.19,440]]);
      await btn(/^Пн, 28 декабря/).waitFor();
      assert.deepEqual(await snowman(),initial);
      await btn('Сегодня').tap();
      await btn(/^Пн, 21 декабря/).waitFor();
      const pinch = async (out,name) => {
        const center = width/2;
        const pair = dx => [[center-dx,355],[center+dx,355]];
        await gesture(pair(out?34:90),pair(out?106:26));
        await page.getByRole('tab',{name,exact:true,selected:true}).waitFor();
      };
      await pinch(false,'Месяц');
      await pinch(false,'Год');
      await pinch(true,'Месяц');
      await pinch(true,'Неделя');
      await pinch(true,'День');
      await pinch(false,'Неделя');
      await btn('Сегодня').tap();
      await page.waitForTimeout(450);
      const read = async () => page.evaluate(()=>JSON.parse(localStorage.getItem('kstati:kstati-state')).state.tasks.find(t=>t.id==='first'));
      const throughEdge = async () => {
        const box=await btn(/^Билеты на поезд,/).boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        await gesture([[x,y]],[[width-6,y]],550,720);
      };
      await throughEdge();
      await snap('edge-week');
      assert.equal((await read()).date,'2026-12-28');
      assert.equal((await read()).time,'08:45');
      await btn(/^Пн, 28 декабря/).tap();
      await page.waitForTimeout(500);
      await throughEdge();
      await snap('edge-day');
      assert.equal((await read()).date,'2026-12-29');
      assert.equal((await read()).time,'08:45');
      await btn('Сегодня').tap();
      await page.waitForTimeout(500);
      const park=await btn(/^Парк,/).boundingBox();
      const step=(await page.getByTestId('calendar-hour').nth(1).boundingBox()).y-(await page.getByTestId('calendar-hour').first().boundingBox()).y;
      await page.touchscreen.tap(width/2,park.y-step*.5);
      await snap('new');
      const target = new URL(page.url());
      assert.equal(target.pathname,'/edit/task/new');
      assert.equal(target.searchParams.get('date'),date);
      assert.equal(target.searchParams.get('time'),'10:30');
      assert.deepEqual(errors,[]);
      console.log(width,theme,uiScale,'gestures OK');
      return;
    }
    const expectFont = async (node, size, weight) => {
      const [family,px] = await node.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.fontFamily,parseFloat(style.fontSize)];
      });
      assert.match(family,new RegExp('Geist(Mono)?_'+weight));
      assert.equal(px,Math.round(size*uiScale/10)/10);
    };
    const weekFont = width >= 390 ? 34 : width >= 360 ? (uiScale > 100 ? 25 : 34) : (uiScale > 100 ? 20 : 25);
    await expectFont(txt('21—27'),weekFont,700);
    await expectFont(txt('Почта'),8,600);
    const taskTitle = name => btn(name).evaluate(button => {
      const label = Array.from(button.querySelectorAll('*')).find(el => el.firstChild?.nodeType === 3 && el.textContent.trim());
      const {fontFamily,fontSize,lineHeight,letterSpacing} = getComputedStyle(label);
      const box = label.getBoundingClientRect(), cell = button.getBoundingClientRect();
      return [fontFamily,fontSize,lineHeight,letterSpacing,Math.round(box.x-cell.x),Math.round(box.y-cell.y)];
    });
    assert.deepEqual(await taskTitle(/^Выбрать подарки/),await taskTitle(/^Почта,/),'Подписи дел недели');
    await expectFont(btn(/^Вс, 27/).getByText('27',{exact:true}),15,600);
    const buttonBox = async name => {
      const box = await btn(name).boundingBox();
      assert.ok(box && box.width > 0 && box.height > 0,String(name));
      return box;
    };
    const active = name => page.getByRole('tab',{name,exact:true,selected:true}).waitFor();
    const pos = await role('tab','Неделя').boundingBox();
    const checkSwitch = async () => {
      const box = await role('tab','Неделя').boundingBox();
      assert.ok(Math.abs(pos.y-box.y)<1 && Math.abs(pos.x-box.x)<1);
    };
    const hourly = page.getByTestId('calendar-hour');
    const halves = page.getByTestId('calendar-half-hour');
    assert.ok(await hourly.count()>2);
    assert.equal(await hourly.count(),await halves.count());
    const hour = (await hourly.nth(1).boundingBox()).y - (await hourly.first().boundingBox()).y;
    assert.ok(Math.abs((await halves.first().boundingBox()).y - (await hourly.first().boundingBox()).y - hour/2)<1);
    // При наложении у одной карточки несколько областей нажатия. Родитель задаёт весь интервал.
    const shiftBlock = btn(/^Смена,/).locator('..');
    const shift = await shiftBlock.boundingBox();
    const pause = await buttonBox(/^Перерыв,/);
    assert.ok(Math.abs(shift.height+2-5*hour)<1,'Смена длится до полуночи');
    assert.ok(Math.abs(pause.y-shift.y-hour)<1,'Перерыв начинается в 20:00');
    assert.ok(shift.width > (width-52)/7-3 && pause.width > shift.width*0.8,'Карточки на ширину дня');
    assert.ok(pause.x > shift.x && Math.abs(pause.x+pause.width-shift.x-shift.width)<1);
    const a = await buttonBox(/^Кофе,/);
    const b = await buttonBox(/^Звонок,/);
    const c = await buttonBox(/^Курьер,/);
    assert.ok(Math.abs(a.y-b.y)<1 && Math.abs(c.y-a.y-hour/4)<1);
    assert.ok(a.x+a.width <= b.x+1 || b.x+b.width <= a.x+1);
    assert.equal((await buttonBox(/^Почта,/)).y,a.y);
    // Меньше суток — в сетке, даже через полночь: отрезок до конца дня на высоту своей длительности
    const night = btn(/^Ночной поезд,/);
    const checkNight = async () => {
      const box = await night.boundingBox();
      const step = (await hourly.nth(1).boundingBox()).y - (await hourly.first().boundingBox()).y;
      assert.ok(Math.abs(box.height - step/2) < 6,'Полчаса до полуночи — полчаса сетки: '+box.height+' из '+step);
    };
    await checkNight();
    const allDay = await buttonBox(/^Выбрать подарки/);
    assert.ok(allDay.y + allDay.height <= (await hourly.first().boundingBox()).y + 1);
    await snap('bars');
    await shiftBlock.scrollIntoViewIfNeeded();
    await snap('evening');
    const resumed = await shiftBlock.boundingBox();
    const middle = resumed.x + resumed.width / 2;
    const hitTitle = (x,y) => page.evaluate(([x,y]) => {
      const area = document.elementFromPoint(x,y)?.closest('[role=button]');
      return area?.getAttribute('aria-label') ?? area?.parentElement?.querySelector('[aria-label]')?.getAttribute('aria-label');
    },[x,y]);
    assert.match(await hitTitle(middle,resumed.y+hour/2),/^Смена,/);
    assert.match(await hitTitle(middle,resumed.y+hour+pause.height/2),/^Перерыв,/);
    assert.match(await hitTitle(middle,resumed.y+4.5*hour),/^Смена,/);
    const beforeArrow = await buttonBox('Следующая неделя');
    await btn('Следующая неделя').tap();
    await btn(/^Пн, 28 декабря/).waitFor();
    await snap('newyear');
    assert.deepEqual(await buttonBox('Следующая неделя'),beforeArrow);
    assert.ok(await txt('28—03').evaluate(el => el.scrollWidth <= el.clientWidth + 1),'Обрезан диапазон на стыке месяцев');
    assert.deepEqual(await snowman(),initial,'Неделя на стыке месяцев');

    await btn('Предыдущая неделя').tap();
    await btn(/^Пн, 21 декабря/).waitFor();
    assert.deepEqual(await snowman(),initial,'Возврат на исходную неделю');
    await btn(/^Сб, 26 декабря/).tap();
    await active('День');
    await snap('day-captions');
    assert.deepEqual((await taskTitle(/^Выбрать подарки/)).slice(0,5),(await taskTitle(/^Каток,/)).slice(0,5),'Подписи дел дня');
    await view('Неделя');
    await btn(/^Пн, 21 декабря/).tap();
    await active('День');
    await btn('Предыдущий день').tap();
    await btn(/^Вс, 20 декабря/).waitFor();
    await btn('Сегодня').tap();
    await btn(/^Вс, 27 декабря/).waitFor();
    await snap('day');
    await checkSwitch();
    assert.equal(await halves.count(),0);
    await expectFont(txt(/^декабря\s+2026$/),10,400);
    await checkNight();
    await expectFont(txt('Парк'),12,600);
    await view('Месяц');
    await snap('month');
    await expectFont(txt('Декабрь'),width>=360?34:25,700);
    await expectFont(txt('Зал'),6.5,600);
    await checkSwitch();
    const dinner = await buttonBox(/20:15 Ужин/);
    const nav = await role('tab','Дела').boundingBox();
    assert.ok(dinner.y+dinner.height<=nav.y,'Вторая строка панели целиком над навигацией');
    await btn(/^Развернуть дела за/).tap();
    await txt(/^до 13:00/).waitFor();
    const check = role('checkbox','Выполнено: Парк');
    await check.tap();
    await page.getByRole('checkbox',{name:'Выполнено: Парк',checked:true}).waitFor();
    await snap('expanded');
    await check.tap();
    await btn(/^Свернуть дела за/).tap();
    await btn('26 декабря').tap();
    await btn(/^Открыть день: .*26 декабря/).tap();
    await active('День');
    await page.getByRole('button',{name:/^Сб, 26 декабря/}).and(page.locator('[aria-selected="true"]')).waitFor();
    await view('Месяц');
    await btn(/Декабрь 2026, открыть год/).tap();
    await active('Год');
    await snap('year');
    await checkSwitch();
    assert.equal(await page.getByRole('button',{name:/^[А-Я][а-я]+, \d+ дел/}).count(),12);
    await role('checkbox','Коллега').tap();
    await page.getByRole('checkbox',{name:'Коллега',checked:false}).waitFor();
    await role('checkbox','Коллега').tap();
    await btn('Следующий год').tap();
    await txt('2027').waitFor();
    await btn('Сегодня').tap();
    await btn(/^Декабрь, /).tap();
    await active('Месяц');
    await btn('Следующий месяц').tap();
    await btn(/^Январь 2027/).waitFor();
    await btn('Сегодня').tap();
    await view('Неделя');
    await btn(/^Звонок,/).tap();
    await page.waitForURL('**/edit/task/call');
    await btn('Выполнить').waitFor();
    await btn('Завтра').tap();
    await btn('+1 час').tap();
    await txt('11:30').waitFor();
    assert.equal(new URL(page.url()).pathname,'/edit/task/call');
    await btn('Сохранить').tap();
    await page.waitForFunction(()=>{
      const task=JSON.parse(localStorage.getItem('kstati:kstati-state')).state.tasks.find(t=>t.id==='call');
      return task?.date==='2026-12-28' && task.time==='11:00' && task.endTime==='11:30';
    });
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
  // Первая ширина с полным кеглем диапазона. Здесь заголовок и два месяца должны помещаться вместе.
  await check(360,'light',100);
  for(const width of [390,320]){
    await Promise.all([
      check(width,'light',100),
      check(width,'dark',width===390?75:110),
      check(width,width===390?'light':'dark',100,true),
    ]);
  }
} finally {
  await browser.close();
}
