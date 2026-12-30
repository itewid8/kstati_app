// Снимки приложения для сверки с макетами: по сцене на каждый макет, 320 и 390, обе темы.
// EXPO_PUBLIC_API_URL=https://fixture.test npx expo export -p web --output-dir dist-web
// SHOTS=<папка> node scripts/ui-pairs.mjs [dist-web] [id…]. Данные вымышленные, сеть перехвачена.
import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { holdRow } from './hold-row.mjs';

const [arg, ...only] = process.argv.slice(2);
const dir = path.resolve(arg || 'dist-web');
const origin = 'https://layout.test';
const out = process.env.SHOTS;
const today = '2026-12-20';
const at = (t, d = today) => `${d}T${t}:00+03:00`;
const createdAt = at('08:00');
const me = { id: 'me', name: 'Саня', nick: 'sasha', email: 'sasha@example.com', hasPassword: true, color: 'blue', gender: 'm' };
const users = [me, { id: 'l', name: 'Лена', gender: 'f', color: 'pink' }, { id: 'o', name: 'Олег', gender: 'm', color: 'green' },
  { id: 'k', name: 'Кирилл', gender: 'm', color: 'teal' }, { id: 'a', name: 'Аня', gender: 'f', color: 'orange' }, { id: 'm', name: 'Маша', gender: 'f', color: 'violet' }];
const group = (id, name, memberIds, extra = {}) => ({ id, name, category: 'friends', inviteCode: 'KST426', memberIds, ownerId: 'me', adminIds: [], ...extra });
const groups = [group('g', 'Друзья', ['me', 'l', 'o']),
  group('b', 'Книжный клуб', ['me', 'a', 'm', 'k'], { category: 'other', ownerId: 'a', adminIds: ['me', 'm'], selectOnly: ['me'] })];
const task = (id, title, date, time, endTime, extra = {}) => ({ id, title, groupId: 'g', in: ['g'], createdBy: 'me', date, time, endTime, createdAt, doneAt: null, people: ['me'], ...extra });
const day = n => '2026-12-' + String(n).padStart(2, '0');
const done = { doneAt: createdAt };
const homeTasks = [
  task('order', 'Забрать заказ', today, '10:00', null, { note: 'Пункт выдачи', ...done }),
  task('meet', 'Встреча в кофейне', today, '15:30', null, { note: 'Покровка, 12', people: ['me', 'l'], groupId: 'b', in: ['b'] }),
  task('rink', 'Каток в парке', today, '18:30', null, { note: 'Взять перчатки' }),
  task('tickets', 'Купить билеты', today, '20:30', null, { note: 'На утренний сеанс' }),
  task('dent', 'Стоматолог', day(21), '11:30', null, { note: 'Библиотека' }),
];
const week = [
  task('trip', 'Поездка в Казань', day(21), null, null, { endDate: day(23), people: ['me', 'l'] }),
  task('ski', 'Прокат лыж', day(24), null, null, { people: ['o'], createdBy: 'o', endDate: day(25) }),
  task('gifts', 'Выбрать подарки', day(26), null, null),
  task('night', 'Ночной поезд', day(27), '23:30', '07:15', { endDate: day(28) }),
  task('w1', 'Билеты на поезд', day(21), '09:00', '09:45', done), task('w2', 'Записаться к врачу', day(21), '10:00', '11:00'),
  task('w3', 'Казанский кремль', day(22), '10:45', '11:15'), task('w4', 'Кофе', day(23), '10:00', '11:30'),
  task('w5', 'Звонок', day(23), '10:00', '10:30', { people: ['l'], createdBy: 'l' }), task('w6', 'Курьер', day(23), '10:15', '11:15', { people: ['o'], createdBy: 'o' }),
  task('w7', 'Зал', day(24), '08:30', '10:30', { people: ['l'], createdBy: 'l' }), task('w8', 'Почта', day(25), '10:00', '11:30'),
  task('w9', 'Каток', day(26), '09:30', '11:30', { people: ['me', 'l'] }), task('w10', 'Парк', day(27), '11:00', '13:00', { people: ['o'], createdBy: 'o' }),
  task('w11', 'Банк', day(24), '12:10', '13:25'), task('w12', 'Обед', day(22), '13:15', '14:30', { people: ['l'], createdBy: 'l' }),
];
const agenda = [
  task('order', 'Забрать заказ', today, '09:30', null, done), task('meet', 'Встреча в кофейне', today, '12:30', null, { people: ['me', 'l'] }),
  task('tickets', 'Купить билеты', today, '16:00', null, { people: ['o'], createdBy: 'o' }),
  task('class', 'Английский', day(13), '18:00', null, { repeat: { freq: 'week', every: 1 }, doneDates: [day(13)] }),
  task('books', 'Вернуть книги', null, null, null, { people: ['l'], createdBy: 'l' }), task('passport', 'Заказать новый паспорт', null, null, null),
  task('dent', 'Стоматолог', day(21), '11:30', null), task('bank', 'Банк', day(21), '15:00', null),
  task('x1', 'Почта', day(17), '10:00', null), task('x2', 'Аптека', day(18), '10:00', null), task('x3', 'Ужин', day(19), '19:00', null),
];
const month = Array.from({ length: 26 }, (_, i) => task('m' + i, ['Отчёт', 'Съёмка', 'Банк', 'Дача', 'Йога', 'Ужин', 'Каток', 'Кино'][i % 8], day(1 + (i * 7) % 31), i % 5 ? '1' + (i % 9) + ':00' : null, null,
  { ...(i % 4 ? {} : done), people: [['me', 'l', 'o'][i % 3]], createdBy: ['me', 'l', 'o'][i % 3] }))
  .concat(Array.from({ length: 6 }, (_, i) => task('d' + i, ['Подарок Лене', 'Стоматолог', 'Созвон', 'Обед', 'Йога', 'Кино'][i], today, i ? 9 + i * 2 < 10 ? '09:30' : 9 + i * 2 + ':00' : null, null, i === 1 ? done : {})));
const dayTasks = [
  task('d0', 'Подарок Лене', today, null, null), task('d1', 'Стоматолог', today, '09:30', '10:30', { note: 'Клиника на Мира, каб. 4', ...done }),
  task('d2', 'Созвон с Олегом', today, '13:00', '13:30'), task('d3', 'Забрать посылку', today, '13:00', '14:00', { people: ['l'], createdBy: 'l' }),
  task('d4', 'Йога', today, '19:00', '20:00', { people: ['l'], createdBy: 'l' }),
];
const plan = [
  task('plan', 'Поездка в Казань', day(16), null, null, { endDate: day(18), people: ['me', 'l'], kind: 'trip' }),
  ...[['Поезд в Казань', 16, '09:00', '12:15', 'me', 1], ['Заселиться в отель', 16, '14:00', '15:00', 'l', 1], ['Казанский кремль', 17, '10:00', '12:15', 'me'],
    ['Ужин с друзьями', 17, '18:30', '20:30', 'l'], ['Поезд домой', 18, '13:00', '15:30', 'me'], ['Выбрать подарки', null, null, null, 'me'], ['Разобрать фотографии', 19, '12:00', '13:00', 'l']]
    .map(([t, d, a, b, p, ok], i) => task('p' + i, t, d && day(d), a, b, { parentId: 'plan', people: [p], createdBy: p, ...(ok ? done : {}) })),
];
const english = [task('eng', 'Английский', day(16), '18:00', '19:00', { repeat: { freq: 'day', every: 1, count: 5 }, doneDates: [day(16)] })];
const wish = (id, ownerId, title, note, extra = {}) => ({ id, ownerId, title, note, link: '', receivedAt: null, createdAt, ...extra });
const wishes = [
  wish('phones', 'me', 'Наушники с шумоподавлением', 'Sony WH-1000XM5, чёрные. Важно, чтобы чехол был в комплекте. https://sony.co.uk/b', { link: 'https://ozon.ru/a' }),
  wish('plaid', 'l', 'Шерстяной плед', 'Серый, 140 × 200 см, без бахромы.'),
  wish('grinder', 'o', 'Ручная кофемолка', 'Timemore C2, графит. Лучше с чехлом. https://timemore.com/d', { link: 'https://ozon.ru/c' }),
  wish('nut', 'l', 'Билеты на «Щелкунчика»', 'Декабрь · на двоих', { giftedBy: 'o', giftedAt: createdAt }),
  wish('book', 'o', 'Книга о кофе', 'Джеймс Хоффман, в твёрдом переплёте.'),
  wish('film', 'me', 'Плёночный фотоаппарат', 'Компактный, на плёнку 35 мм.'), wish('vinyl', 'me', 'Виниловая пластинка', 'Для проигрывателя'),
  wish('thermos', 'me', 'Термос', 'Поездка в Карелию · 750 мл'), wish('lamp', 'me', 'Настольная лампа', 'Тёплый свет'),
  wish('bag', 'me', 'Дорожный рюкзак', 'Для поездок на выходные, до 30 литров.', { receivedAt: createdAt, giftedBy: 'o', giftedAt: createdAt }),
].map((w, i) => ({ ...w, createdAt: at('07:' + (59 - i)) }));
const film = (id, title, kind, genres, year, extra = {}) => ({ id, groupId: 'b', title, kind, genres, origin: 'foreign', year, addedBy: 'me', watchedAt: null, createdAt, ...extra });
const poster = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 270"><path fill="#1f86c7" d="M0 0h180v270H0z"/><circle cx="121" cy="141" r="25" fill="#ffe59c"/><text x="90" y="65" fill="#fff6d3" font-family="Arial" font-weight="900" font-size="30" text-anchor="middle">PERFECT</text><text x="90" y="97" fill="#fff6d3" font-family="Arial" font-weight="900" font-size="36" text-anchor="middle">DAYS</text></svg>');
const watch = [
  film('sev', 'Разделение', 'series', ['thriller', 'scifi'], 2022),
  film('days', 'Идеальные дни', 'movie', ['drama'], 2023, { rating: 7.8, kpId: 5283168, poster, description: 'Хираяма убирает общественные туалеты в Токио. По дороге на работу он слушает старые кассеты, а в обед фотографирует свет в кронах деревьев. Однажды к нему без предупреждения приезжает племянница.' }),
  film('sher', 'Шерлок', 'series', ['detective', 'drama'], 2010, { description: 'В современном Лондоне военный врач Джон Ватсон ищет соседа по квартире.' }),
  film('dogs', 'Остров собак', 'cartoon', ['adventure', 'comedy'], 2018), film('north', 'Северный рейс', 'movie', ['adventure', 'drama'], 2025, { rating: 7.6, origin: 'ru' }),
  film('bear', 'Медведь', 'series', ['drama', 'comedy'], 2022), film('pat', 'Патерсон', 'movie', ['drama'], 2016, { groupId: 'g' }),
  film('italy', 'Поездка в Италию', 'movie', ['comedy'], 2014, { groupId: 'g' }), film('col', 'Коломбо', 'series', ['detective'], 1971), film('ari', 'Ариэтти', 'cartoon', ['adventure'], 2010), film('luna', 'Луна', 'movie', ['scifi'], 2009),
  film('s1', 'Амели', 'movie', ['comedy'], 2001, { watchedAt: createdAt }), film('s2', 'Дюна', 'movie', ['scifi'], 2021, { watchedAt: createdAt }),
].map((w, i) => ({ ...w, createdAt: at('07:' + (59 - i)) }));
const photo = 'PHOTO';
const topic = (id, title, extra = {}) => ({ id, ownerId: 'me', title, groupIds: [], createdAt, ...extra });
const topics = [topic('travel', 'Путешествия', { body: 'Карелия, 3–6 января. Едем на машине через Сортавалу.' }), topic('bookt', 'Книги', { groupIds: ['b'] }), topic('house', 'Для дома'),
  topic('wk', 'Выходные', { ownerId: 'l', groupIds: ['g'] }), topic('rec', 'Рецепты', { ownerId: 'o', groupIds: ['g'] }), topic('old', 'Ремонт', { archivedAt: createdAt })];
const karelia = '# Поездка в Карелию\nВыезжаем в субботу в 7:30. По дороге заедем в Приозерск на завтрак, а к обеду будем в Сортавале.\n## Взять с собой\n- [x] Паспорта и билеты\n- [x] Термос с чаем\n- [ ] Фотоаппарат и запасная плёнка на 36 кадров\n- [ ] Зарядка и пауэрбанк\n- [ ] Тёплые носки\n## Маршрут\n1. Погулять по набережной\n2. Съездить в горный парк Рускеала\n3. Встретить закат на Ладоге\n## Домик у озера\nЗаселение после 15:00. За час до приезда позвонить хозяину и уточнить, где забрать ключи.\n### В воскресенье\n- Забрать с собой калитки из пекарни.\n- Зайти в книжную лавку.';
const note = (id, topicId, text, updatedAt = at('10:24'), extra = {}) => ({ id, ownerId: 'me', topicId, text, createdAt: updatedAt, updatedAt, ...extra });
const ideas = [note('karelia', 'travel', karelia), note('route', 'travel', '# Маршрут по Карелии\nСортавала, Рускеала и Ладожские шхеры', at('14:04', day(19))), note('tula', 'travel', '# Поездка в Тулу\nМузей самоваров, кремль и набережная.', at('12:00', day(11))),
  note('jan', 'bookt', '# Книги на январь\nПатерсон'), note('club', 'bookt', '# Следующая встреча клуба\nОбсудить план'), note('kitchen', 'house', '# Замеры для кухни\n2,4 м'), note('party', null, '# Идеи на праздники\nСписок'), note('misc', null, '# Разное\nСписок'),
  note('swap', 'wk', '# Обмен подарками\nСписок', at('10:00'), { ownerId: 'l' }), note('sled', 'wk', '# Лыжная прогулка\nОбщий маршрут', at('10:00'), { ownerId: 'l' }), note('picnic', 'rec', '# Меню на пикник\nСписок', at('10:00'), { ownerId: 'o' })];
const legacyNotes = {
  topics: [
    topic('trip-text','Маршрут',{body:'Встретиться на вокзале в пятницу.',sortOrder:0}),
    topic('trip','Поездка',{sortOrder:1}),
    topic('empty','Архив поездок',{body:'   ',sortOrder:3}),
    topic('shared-text','Гид',{body:'Список музеев',groupIds:['g'],sortOrder:4}),
    topic('friend-text','Расписание',{ownerId:'l',groupIds:['g'],body:'Встреча у моста',sortOrder:5}),
  ],
  ideas:[
    note('buy',null,'# Покупки\nЧай и яблоки',at('10:24'),{sortOrder:2}),
    note('file1','trip','# Жильё'),note('file2','trip','# Карта'),note('file3','trip','# Билеты'),
  ],
};
const link = (id, type, x, owner = 'me') => ({ id: 'ln' + id, ownerId: 'me', a: { type: 'task', id: 'meet', owner: 'me' }, b: { type, id: x, owner }, createdAt });
const links = [link(1, 'note', 'jan'), link(2, 'watch', 'sher', 'b')];
const activity = [
  ['14:11', 'l', 'task.edit', 'g', 'rink', 'Каток в парке', { date: today, time: '18:30', previousTime: '18:00', fields: ['time'] }], ['14:04', 'me', 'idea.edit', 'self:me', 'route'],
  ['13:52', 'k', 'watch.add', 'b', 'sher', 'Шерлок'], ['12:18', 'a', 'task.add', 'b', 'meet', 'Встреча в кофейне', { date: today, time: '15:30' }], ['11:24', 'me', 'wish.add', 'u:me', 'film', 'Плёночный фотоаппарат'],
  ['18:55', 'l', 'idea.edit', 'g', 'sled'], ['16:32', 'l', 'watch.delete', 'g', 'gone', 'Однажды в августе'], ['12:59', 'me', 'task.add', 'g', 'tickets', 'Купить билеты', { date: today, time: '20:30' }],
].map(([t, actor, kind, scope, itemId, title, more], i) => ({ id: String(99 - i), at: at(t, i < 5 ? today : day(19)), actor, kind, scope, itemId, title, groupId: /^[gb]$/.test(scope) ? scope : undefined, ...more }));
const base = { session: { token: 'local-only' }, me, users, groups, currentGroupId: '@me', wishPersonId: 'all', tasks: homeTasks, wishes, watch, topics, ideas, links, activity, activitySeen: '97', activitySynced: true, compactLists: true, bugButton: true };
const quota = { left: 18, limit: 30, used: 12 };
const spend = { days: [11, 6, 24, 0, 14, 9, 12].map((charged, i) => ({ day: day(14 + i), n: charged + (i === 2 ? 3 : 0), charged, missed: i === 2 ? 3 : 0, tokens: charged * 1200, kop: charged * 8, sttSec: charged * 4, rules: 0, src: { voice: { n: charged, tokens: charged * 1200, kop: charged * 8 } } })),
  recent: [['14:02', 'Просмотр расписания', 1253, true], ['13:40', 'Перенести каток на 18:30', 1840, true], ['11:15', 'Команда не распознана', 0, false]].map(([t, text, tokens, charged], i) => ({ id: 'c' + i, ts: at(t), src: 'voice', path: 'compact', calls: 1, tokens, kop: 8, sttSec: 4, text, result: 'ok', charged })) };

// Сцена: состояние, адрес, шаги. same — последнее решение по макету, который потом заменили.
const home = { path: '/home' };
const cal = (tasks, view, extra = {}) => ({ state: { tasks, ...extra.state }, path: '/home', run: async h => { await h.tab('Дела'); await h.view(view); if (extra.date) await h.pickDay(extra.date); await extra.run?.(h); }, now: extra.now });
// Подзадачи плана: «1/4» в его полосе
const weekTasks = week.map(t => /^(Билеты на поезд|Казанский кремль|Заселит|Обед)/.test(t.title) ? { ...t, parentId: 'trip' } : t);
const weekNext = cal(weekTasks.concat(plan.slice(0, 1).map(t => ({ ...t, id: 'q', date: day(1), endDate: day(1) }))), 'Неделя', { now: at('10:15', day(27)) });
const quick = extra => ({ ...home, ...extra, run: async h => { await h.btn(/^15:30|^Встреча в кофейне/).tap(); await extra?.run?.(h); } });
const voicePair = { ...home, run: async h => { await h.btn('Голосовая команда').click(); await h.txt('Говорите').waitFor(); await h.wait(1200); await h.btn('Разобрать').click(); await h.txt('Новые дела').waitFor({ timeout: 9000 }); } };
const everyone = async h => { await h.role('tab', 'Все').tap(); await h.wait(250); };
const noteOpen = { path: '/note/karelia' };
export const scenes = {
  mobile: { same: 'garland-live' }, 'mobile-flow': home, style: { same: 'garland-live' }, unified: { same: 'icon-dock' },
  auth: { state: null, path: '/login' }, welcome: { state: { groups: [], currentGroupId: '@me', tasks: [], wishes: [], watch: [], topics: [], ideas: [], links: [], activity: [], users: [me] }, path: '/home' },
  'first-group': { same: 'welcome' }, 'first-steps': { same: 'welcome' },
  panel: { same: 'home-activity' }, home: { same: 'home-activity' }, 'home-tab': { same: 'home-activity' }, 'home-activity': home, activity: { path: '/activity' },
  'add-actions': { same: 'icon-dock' }, 'even-dock': { same: 'icon-dock' }, 'icon-dock': { ...home, run: async h => { await h.btn(/^Добавить( вручную| запись|$)/).tap(); await h.txt('Что добавить?').waitFor(); } },
  'winter-week': { same: 'garland-live' }, garland: { same: 'garland-live' }, 'garland-live': weekNext,
  'calendar-compact': cal(month, 'Месяц'), 'calendar-flow': weekNext, 'day-month': cal(dayTasks, 'День', { now: at('17:52') }), 'agenda-year': cal(agenda, 'Список'),
  'week-direct': { same: 'week-type' }, 'week-check': { same: 'week-type' }, 'week-crossing': { same: 'week-type' }, 'week-compact-night': { same: 'week-type' }, 'week-type': weekNext,
  'calendar-drag': { same: 'week-type' }, 'calendar-gestures': weekNext, 'calendar-touch': weekNext,
  editor: { path: '/edit/task/meet', run: h => h.btn(/^Когда/).tap() }, 'editor-return': { path: '/edit/task/meet' }, 'task-completion': { same: 'links' }, 'task-access': quick({ state: { groups: groups.map(g => g.id === 'b' ? { ...g, ownerId: 'a', adminIds: ['a'], selectOnly: [] } : g), tasks: homeTasks.map(t => t.id === 'meet' ? { ...t, createdBy: 'a' } : t),
    quarantine: [{ op: { op: 'task.put', task: { ...homeTasks[1], createdBy: 'a', note: 'Покровка, 12. Встречаемся у входа, беру книгу.' } }, code: 'invalid', at: at('14:10'), state: 'done' }] } }),
  repeats: { state: { tasks: english }, now: at('14:15', day(17)), path: '/home', run: async h => { await h.tab('Дела'); await h.view('Список'); await h.btn(/^Английский/).tap(); await h.btn('+1 час').tap(); } },
  plans: { state: { tasks: plan }, path: '/tasks/plan/plan' },
  lists: { path: '/wishes', run: everyone }, 'wish-watch': { path: '/wishes', run: everyone }, 'wishes-shared': { path: '/wishes', run: everyone }, 'steady-lists': { path: '/wishes', run: everyone },
  gifts: { path: '/wishes', run: async h => { await everyone(h); await h.btn(/^Наушники/).tap(); } }, 'watch-queue': { path: '/watch' }, 'watch-film': { path: '/watch', run: h => h.btn(/^Идеальные дни/).tap() },
  'notes-ios': { same: 'notes-paper' }, 'notes-paper': noteOpen, 'notes-compact': noteOpen, 'notes-selection': { path: '/ideas/travel' },
  'notes-photo': { ...noteOpen, state: { ideas: ideas.map(n => n.id === 'karelia' ? { ...n, photos: [photo], text: n.text } : n) } }, 'notes-topics': { path: '/ideas' }, 'scale-and-notes': { path: '/settings/options?section=scale' },
  'group-neutral': { same: 'welcome' }, 'group-access': { state: { groups: [], currentGroupId: '@me', users: [me] }, path: '/home',
    api: (p, r) => p.endsWith('/ops') && { results: r.postDataJSON().ops.map(o => o.op === 'group.preview' ? { ok: true, preview: { id: 'g', name: 'Выходные', category: 'friends', count: 3, member: false, selectOnly: true, marks: {} } } : { ok: true }) },
    run: async h => { await h.txt('Вступить по коду').click(); await h.role('textbox', 'Код приглашения').fill('K7PM4X'); await h.btn('Проверить код').click(); await h.txt('Приглашение').waitFor(); } }, 'group-return': { path: '/group/b' }, 'group-arrow': { path: '/group/b' }, personal: { path: '/settings/details' },
  'profile-settings': { path: '/settings' }, 'settings-complete': { path: '/settings/app' }, 'settings-tokens': { path: '/settings/usage' }, 'reminders-widget': { path: '/settings/reminders' },
  'voice-input': voicePair, press: home, wave: { path: '/settings/app', run: h => h.page.setContent('<body style="margin:0;display:grid;place-items:center;height:100vh;background:#f7f6f1"><img width=162 style="border-radius:22.5%" src="/icons/icon-512.png">') }, 'voice-quota': { path: '/settings', quota: { limit: 3, used: 1, left: 2 } }, 'voice-usage': voicePair,
  search: { path: '/search', state: { tasks: [...homeTasks, task('kazan', 'Поезд в Казань', day(23), '09:25', null), task('rail', 'Купить билеты на поезд', day(17), '15:10', null, done)] }, run: h => h.page.locator('input').last().fill('поезд') }, links: quick(), connection: quick({ state: { links: [] }, run: async h => { await h.btn('Связать с записью').tap(); await h.page.locator('input').last().fill('сон'); } }),
  'shared-edits': { path: '/edit/task/meet', state: { activity: [{ id: '100', at: at('14:12'), actor: 'l', kind: 'task.edit', scope: 'b', itemId: 'meet', title: 'Встреча в кофейне', groupId: 'b', date: today, time: '17:30', previousTime: '15:30', fields: ['time'] }, ...activity] },
    sync: n => n > 1 && { tasks: homeTasks.map(t => t.id === 'meet' ? { ...t, time: '17:30' } : t), revs: { b: 2 } },
    run: async h => { await h.btn('+1 час').tap(); await h.page.evaluate(() => window.dispatchEvent(new Event('online'))); await h.btn(/Сравнить/).tap(); await h.wait(300); } }, recovery: quick(), 'screen-recovery': { path: '/home', crash: true, run: async h => { await h.page.evaluate(() => { const old = Array.prototype.flatMap; Array.prototype.flatMap = function (...a) { if (this[0]?.createdBy) throw new Error('test'); return old.apply(this, a); }; }); await h.role('tab', 'Дела').tap(); await h.txt('Экран не открылся').waitFor(); } },
  import: { path: '/settings/phone-import' }, feedback: { ...home, run: async h => { await h.btn(/ошибк|Обратная связь/i).tap(); await h.wait(900); } },
};
// Состояния внутри экранов: на начальном виде макета их не видно
Object.assign(scenes, {
  's-year': cal(agenda, 'Год'), 's-month': cal(week, 'Месяц', { now: at('10:15', day(27)) }), 's-day': cal(week, 'День', { now: at('10:15', day(27)) }),
  's-list-select': cal(agenda, 'Список', { run: h => holdRow(h.page,h.btn(/^Встреча в кофейне/)) }),
  's-notes-select': { path: '/ideas/travel', run: h => checkSelection(h, /^Маршрут по Карелии/, 3) },
  's-note-fold': { ...noteOpen, run: async h => { const b = await h.page.locator('.tiptap h2').first().boundingBox(); await h.page.touchscreen.tap(b.x + b.width - 9, b.y + b.height / 2); } },
  's-plan-grid': { ...scenes.plans, run: h => h.view('Сетка') },
  's-watch-select': { path: '/watch', run: h => checkSelection(h, /^Разделение/, 11) },
  's-wish-other': { path: '/wishes', run: async h => { await everyone(h); await h.btn(/^Ручная кофемолка/).tap(); } },
  's-group-invite': { ...scenes['group-arrow'], run: h => h.btn(/^Пригласить/).tap() }, 's-group-edit': { ...scenes['group-arrow'], run: h => h.btn(/^Название и тип/).tap() },
  's-group-scope': { ...scenes['group-arrow'], run: h => h.btn(/^Видимость моих дел/).tap() },
  's-activity-all': { ...home, run: h => h.btn(/^Вся лента/).tap() },
  's-register': { ...scenes.auth, run: h => h.btn(/^Создать аккаунт/).tap() }, 's-forgot': { ...scenes.auth, run: h => h.btn(/^Забыли пароль/).tap() },
  's-create-group': { ...scenes.welcome, run: h => h.btn(/^Создать группу/).tap() },
  's-widget': { path: '/settings/widget' }, 's-widget-look': { path: '/settings/widget', run: h => h.tab('Оформление') },
  's-widget-tone': { path: '/settings/widget', run: async h => { await h.tab('Оформление'); await h.btn('Цвет фона').tap(); } },
  's-search-empty': { ...scenes.search, run: h => h.page.locator('input').last().fill('щщщ') },
});

// Открытие истории не должно скрывать первый список. Заголовки закреплены рядом.
async function bothLists(h, top, bottom, first, last, total) {
  const a = h.btn(top), b = h.btn(bottom);
  const shown = async (main, history) => {
    await h.wait(320);
    assert.equal(await h.btn(first).count(), Number(main), top);
    assert.equal(await h.btn(last).count(), Number(history), bottom);
    for (const [btn,open] of [[a, main],[b, history]]) assert.equal(await btn.getAttribute('aria-expanded'), String(open));
    const [x,y] = await Promise.all([a.boundingBox(),b.boundingBox()]);
    assert.ok(Math.abs(x.y-y.y)<1 && x.x+x.width<=y.x && Math.abs(x.width-y.width)<1);
  };
  await b.tap();
  await shown(true, true);
  const recent = await h.btn(last).boundingBox();
  assert.ok(recent.y > (await a.boundingBox()).y + 70 && recent.y + recent.height < h.page.viewportSize().height - 65,
    'При двух открытых списках короткая история и часть основного списка видны вместе');
  await a.tap();
  await shown(false, true);
  await b.tap();
  await shown(false, false);
  await a.tap();
  await shown(true, false);
  await b.tap();
  await shown(true, true);
  await checkSelection(h, last, total);
}
// После удержания и отпускания выбрана ровно эта строка. Проверяем также смену команды и выход.
async function checkSelection(h, row, total) {
  const button = name => h.page.getByRole('button', {name, exact: true});
  const selected = () => h.page.getByRole('checkbox', {checked: true});
  const all = button('Выделить всё'), clear = button('Снять выделение'), cancel = button('Отменить выбор');
  for (const b of [button('Выбрать'), all, clear, cancel]) assert.equal(await b.count(), 0);
  const hold = () => holdRow(h.page, h.btn(row));
  await hold();
  await cancel.waitFor();
  assert.equal(await selected().count(), 1, 'После удержания');
  if (total !== 1) {
    assert.equal(await clear.count(), 0);
    await all.tap();
  }
  await clear.waitFor();
  assert.equal(await all.count(), 0);
  if (total) assert.equal(await selected().count(), total, 'После выбора всех');
  await clear.tap();
  await all.waitFor();
  assert.equal(await selected().count(), 0, 'После снятия');
  assert.equal(await clear.count(), 0);
  await cancel.tap();
  await cancel.waitFor({state:'hidden'});
  await hold();
  await cancel.waitFor();
}
Object.assign(scenes, {
  's-open-watch': { path:'/watch', run:h => h.btn('Посмотрели').tap() },
  's-open-wishes': { path:'/wishes', run:async h => {await everyone(h); await h.btn('Подарено').tap();} },
  's-both-wishes': { path:'/wishes', run:async h => {await everyone(h); await bothLists(h, 'Хочу', 'Подарено', /^Наушники/, /^Дорожный рюкзак/, 6);} },
  's-both-watch': { path:'/watch', run:h => bothLists(h, 'В очереди', 'Посмотрели', /^Разделение/, /^Амели/, 13) },
  's-wish-select': { path:'/wishes', run:async h => {await everyone(h); await checkSelection(h, /^Наушники/, 5);} },
  's-gifted-select': { path:'/wishes', run:async h => {await everyone(h); await h.btn('Подарено').tap(); await h.btn('Хочу').tap(); await checkSelection(h, /^Дорожный рюкзак/, 1);} },
  's-watched-select': { path:'/watch', run:async h => {await h.btn('Посмотрели').tap(); await h.btn('В очереди').tap(); await checkSelection(h, /^Амели/, 2);} },
  's-desktop-swipe': {path:'/ideas', state:{
    topics:[topic('folder', 'Одна папка', {sortOrder:1})],
    ideas:Array.from({length:31},(_,i)=>note('n'+i, null, '# Лист '+i, at('10:24'), {sortOrder:i===0?0:i+1})),
  },run:async h=>{
    const create = h.btn('Создать'), first = h.btn('Лист 0'), folder = h.btn(/^Папка Одна папка/);
    const row = await Promise.all([create, first, folder, h.btn('Лист 1')].map(x=>x.boundingBox()));
    const width = h.page.viewportSize().width;
    for (const [i,b] of row.entries()) {
      assert.ok(Math.abs(b.width-row[0].width)<1 && Math.abs(b.y-row[0].y)<1 && b.x+b.width<=width);
      if (i) assert.ok(row[i-1].x+row[i-1].width<=b.x+1);
    }
    const cdp = await h.page.context().newCDPSession(h.page);
    const swipe = async forward => {
      for(let i=0;i<=10;i++) {
        const x = width*(0.85-0.07*(forward?i:10-i));
        await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y:row[1].y+42}]});
        await h.wait(20);
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await h.wait(700);
      assert.equal(await h.btn('Отменить выбор').count(),0);
    };
    try {
      await swipe(true);
      assert.ok((await first.boundingBox()).x < -10);
      await swipe(false);
      assert.ok(Math.abs((await first.boundingBox()).x-row[1].x)<1);
    } finally { await cdp.detach(); }
  }},
  's-folders-list': { path:'/ideas', run:async h => {
    await h.btn('Показать списком').tap();
    await h.btn('Показать ярлыками').waitFor();
    await h.page.reload();
    await h.btn(/^Папка Путешествия/).waitFor();
    await h.btn('Показать ярлыками').waitFor();
  } },
  's-folder-system-back': {path:'/home',run:async h=>{
    await h.tab('Заметки');
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn(/^Назад: Заметки/).waitFor();
    await h.page.goBack();
    await h.wait(450);
    assert.equal(await h.btn(/^Папка Путешествия,/).isVisible(),true,'Ожидался рабочий стол заметок');
    await h.tab('Домой');
    await h.tab('Заметки');
    await h.btn(/^Папка Путешествия,/).waitFor();
  }},
  's-folder-levels': {path:'/ideas',state:{
    topics:[topic('top','Поездка'),topic('inside','Город',{parentId:'top'})],ideas:[note('route','inside','# Набережная')],
  },run:async h=>{
    const top = h.btn(/^Папка Поездка,/), inside = h.btn(/^Папка Город,/);
    await top.tap();
    await inside.tap();
    await h.btn('Набережная').tap();
    await h.page.locator('[contenteditable=true]').last().waitFor();
    await h.page.goBack();
    await h.btn('Набережная').waitFor();
    await h.page.goBack();
    await inside.waitFor();
    await h.page.goForward();
    await h.btn('Набережная').waitFor();
    await h.btn('Назад: Поездка').tap();
    await inside.waitFor();
    await h.page.goBack();
    await top.waitFor();
    await top.tap();
    await inside.tap();
    await h.btn('Назад: Поездка').waitFor();
    await h.btn('Заметки').tap();
    await top.waitFor();
  }},
  's-folder-return-tab': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn('Назад: Заметки').waitFor();
    await h.tab('Домой');
    await h.tab('Заметки');
    await h.btn(/^Папка Путешествия,/).waitFor();
  }},
  's-folder-root-back': {path:'/home',run:async h=>{
    await h.tab('Заметки');
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn('Назад: Заметки').tap();
    await h.btn(/^Папка Путешествия,/).waitFor();
    await h.page.goBack();
    await h.page.waitForURL('**/home');
    await h.tab('Заметки');
    await h.btn(/^Папка Путешествия,/).waitFor();
  }},
  's-folder-filter-back': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn('Назад: Заметки').waitFor();
    await h.tab('Лена');
    await h.btn(/^Папка Выходные,/).waitFor();
    await h.btn(/^Папка Выходные,/).tap();
    await h.btn(/^Лыжная прогулка,/).waitFor();
    await h.page.goBack();
    await h.btn(/^Папка Выходные,/).waitFor();
    assert.equal(await h.btn(/^Папка Путешествия,/).isVisible(),false);
  }},
  's-folder-retap': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Для дома,/).tap();
    await h.btn('Назад: Заметки').waitFor();
    await h.tab('Заметки');
    await h.btn(/^Папка Для дома,/).waitFor();
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn('Назад: Заметки').waitFor();
    await h.page.goBack();
    await h.btn(/^Папка Путешествия,/).waitFor();
  }},
  's-folder-cut': {path:'/ideas',run:async h=>{
    await holdRow(h.page,h.btn('Идеи на праздники'));
    await h.btn('Ещё').tap();
    await h.btn('Вырезать').tap();
    await h.wait(400);
    await h.btn(/^Папка Для дома,/).tap();
    await h.btn('Назад: Заметки').waitFor();
    await h.btn('Меню').tap();
    await h.btn('Вставить (1)').tap();
    await h.btn('Идеи на праздники').waitFor();
    await h.page.goBack();
    await h.btn(/^Папка Для дома, записей: 2/).waitFor();
  }},
  's-folder-archive-back': {path:'/ideas',run:async h=>{
    await h.btn('Меню').tap();
    await h.btn(/^Архив/).tap();
    await h.btn(/^Папка Ремонт,/).tap();
    await h.btn('Назад: Архив').waitFor();
    await h.page.goBack();
    await h.btn(/^Папка Ремонт,/).waitFor();
    await h.page.goBack();
    await h.btn(/^Папка Путешествия,/).waitFor();
  }},
  's-folder-open': { path:'/ideas', run:async h => {
    await h.btn(/^Папка Путешествия, записей: 4/).tap();
    await h.btn(/^Маршрут по Карелии/).waitFor();
    await h.btn('Путешествия').waitFor();
    assert.equal(await h.txt(topics[0].body).count(),0);
    await h.btn(/^Поездка в Тулу/).waitFor();
  } },
  's-notes-legacy': {path:'/ideas',state:legacyNotes,run:async h=>{
    await h.btn('Создать').waitFor();
    await h.btn(/^Папка Поездка, записей: 3/).waitFor();
    await h.btn(/^Папка Архив поездок, записей: 0/).waitFor();
    await h.btn('Покупки').waitFor();
    assert.equal(await h.btn(/^Папка Маршрут,/).count(),0);
    await h.btn('Маршрут').waitFor();
    await h.btn(/^Гид, Общая/).waitFor();
    const shared = h.btn('Расписание, Лена');
    assert.equal(await shared.innerText(), 'Расписание');
    const height = (await shared.boundingBox()).height;
    await h.tab('Я');
    assert.equal((await h.btn('Маршрут').boundingBox()).height, height);
    await h.tab('Все');
    await shared.waitFor();
  }},
  's-notes-legacy-list': {path:'/ideas',state:legacyNotes,run:async h=>{
    await h.btn('Показать списком').tap();
    assert.match(await h.btn('Маршрут, 08:00').innerText(), /08:00/);
    assert.match(await h.btn('Папка Поездка, записей: 3, 10:24').innerText(), /10:24/);
    await h.txt(legacyNotes.topics[0].body).waitFor();
    assert.ok(!(await h.btn(/^Гид,/).innerText()).includes('Общая'));
    const shared = await h.btn(/^Расписание, Лена/).innerText();
    assert.doesNotMatch(shared, /Лена|·/);
    assert.match(shared, /08:00/);
    await h.btn(/^Папка Поездка, записей: 3/).waitFor();
  }},
  's-notes-legacy-open': {path:'/ideas',state:legacyNotes,run:async h=>{
    await h.btn('Маршрут').tap();
    await h.btn('Поделиться').waitFor();
    const line = h.page.locator('textarea').last();
    await line.waitFor();
    assert.equal(await line.inputValue(),legacyNotes.topics[0].body);
    assert.equal(await h.btn(/^Назад: Заметки/).count(),0);
  }},
  's-notes-legacy-edit': {path:'/ideas',state:legacyNotes,run:async h=>{
    await h.btn(/^Гид, Общая/).tap();
    await h.btn('Поделиться').waitFor();
    const line = h.page.locator('textarea').last();
    await line.tap();
    await h.page.keyboard.press('End');
    await h.page.keyboard.insertText(' и выставок');
    await h.btn('Готово').tap();
    await h.btn('Назад').tap();
    await h.btn(/^Гид, Общая/).waitFor();
    await h.page.reload();
    await h.btn(/^Гид, Общая/).tap();
    await h.btn('Поделиться').waitFor();
    assert.equal(await h.page.locator('textarea').last().inputValue(),'Список музеев и выставок');
    const saved = await h.page.evaluate(() => JSON.parse(localStorage.getItem('kstati:kstati-state')).state);
    assert.equal(saved.topics.length,legacyNotes.topics.length);
    assert.equal(saved.ideas.length,legacyNotes.ideas.length);
    assert.deepEqual(saved.topics.find(t=>t.id==='shared-text').groupIds,['g']);
  }},
  's-notes-legacy-read': {path:'/ideas',state:legacyNotes,run:async h=>{
    await h.btn(/^Расписание,/).tap();
    await h.txt('Встреча у моста').waitFor();
    assert.equal(await h.btn('Поделиться').count(),0);
    assert.equal(await h.page.locator('textarea:visible').count(),0);
  }},
  's-notes-legacy-move': {path:'/ideas',state:legacyNotes,run:async h=>{
    await holdRow(h.page,h.btn('Маршрут'));
    await h.btn('Перенести').tap();
    await h.btn('Поездка').waitFor();
    assert.equal(await h.btn(/^Гид(,|$)/).count(),0);
    await h.btn('Поездка').tap();
    await h.btn('Переместить в «Поездка»').tap();
    await h.wait(450);
    await h.btn(/^Папка Поездка, записей: 4/).tap();
    await h.btn('Маршрут').tap();
    await h.btn('Поделиться').waitFor();
    assert.equal(await h.page.locator('textarea').last().inputValue(), legacyNotes.topics[0].body);
    await h.btn('Назад').tap();
    await h.btn(/^Назад: Заметки/).waitFor();
    await h.btn('Маршрут').waitFor();
  }},
  's-legacy-private': {path:'/ideas',state:{
    ...legacyNotes, topics:[...legacyNotes.topics, topic('shared-dir','Общие планы',{groupIds:['g']})],
  },run:async h=>{
    await holdRow(h.page,h.btn('Маршрут'));
    await h.btn('Перенести').tap();
    await h.btn('Общие планы, Общая').tap();
    await h.txt('У заметок с отдельным доступом права сохранятся.').waitFor();
    await h.btn('Переместить в «Общие планы»').tap();
    await h.wait(450);
    await h.btn(/^Папка Общие планы, записей: 1/).tap();
    await h.btn('Маршрут').tap();
    await h.btn('Кто видит: Только я').waitFor();
    const saved = await h.page.evaluate(() => JSON.parse(localStorage.getItem('kstati:kstati-state')).state);
    const leaf = saved.topics.find(t=>t.id==='trip-text');
    assert.equal(leaf.parentId,'shared-dir');
    assert.deepEqual(leaf.groupIds,[]);
    assert.equal(leaf.body,legacyNotes.topics[0].body);
  }},
  's-folder-sheet-select': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Путешествия,/).tap();
    await checkSelection(h, 'Маршрут по Карелии', 3);
    assert.ok(await h.role('checkbox','Путешествия').isDisabled());
  }},
  's-folder-sheet': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Путешествия,/).tap();
    await h.btn('Путешествия').waitFor();
    await h.btn('Показать списком').tap();
    await h.txt(topics[0].body).waitFor();
    await h.btn(/^Путешествия,/).tap();
    await h.page.waitForURL('**/ideas/travel?sheet=inside');
    const line = h.page.locator('textarea').last();
    await line.waitFor();
    const text = await line.inputValue();
    assert.equal(text,topics[0].body,'Исходная строка '+JSON.stringify(text));
    assert.equal(await h.btn('Поделиться').count(),0,'В листе есть смена доступа папки');
    assert.equal(await h.txt('Поездка в Тулу').isVisible(),false,'Вместе с листом открывается соседняя запись');
    await line.tap();
    await h.page.keyboard.press('End');
    await h.page.keyboard.insertText(' Поезд.');
    await h.btn('Готово').tap();
    await h.btn('Назад').tap();
    await h.txt(topics[0].body+' Поезд.').waitFor();
    await h.btn(/^Поездка в Тулу/).waitFor();
  }},
  's-notes-loose': {path:'/ideas', state:{
    topics:[topic('box','Дела'),topic('away','Архивная папка',{archivedAt:createdAt})],
    ideas:[
      note('plain',null,'# Черновик'),note('detached','gone','# Старинная запись'),
      note('old-id','inbox','# Старый список'),note('arch','away','# Архивная запись'),
      note('file','box','# Внутри'),note('private',null,'# Скрытая',at('10:00'),{ownerId:'l'}),
    ],
  },run:async h=>{
    for(const view of ['icons','list']){
      for(const title of ['Черновик','Старинная запись','Старый список']){
        await h.btn(view==='icons' ? title : new RegExp('^'+title+',')).waitFor();
      }
      assert.equal(await h.btn(/^(Скрытая|Архивная запись|Внутри)(,|$)/).count(),0);
      if (view==='icons') await h.btn('Показать списком').tap();
    }
    await h.btn(/^Старинная запись,/).tap();
    await h.page.waitForURL('**/note/detached');
    await h.page.locator('[contenteditable=true]').last().waitFor();
  }},
  's-folder-promoted': { path:'/ideas', state: {
    topics:[topic('nt-jan-x', 'Прежняя тема')], ideas:[note('jan','nt-jan-x','# Сохранённая заметка')]
  }, run:async h => {
    await h.btn(/^Папка Прежняя тема/).tap();
    await h.btn(/^Сохранённая заметка/).waitFor();
  } },
  's-folders-move': { path:'/ideas', run:async h => {
    await holdRow(h.page, h.btn(/^Папка Для дома/));
    await h.btn('Перенести').tap();
    await h.btn('Путешествия').tap();
    await h.btn('Переместить в «Путешествия»').tap();
    await h.wait(450);
    await h.btn(/^Папка Путешествия, записей: 5/).tap();
    await h.btn(/^Папка Для дома/).tap();
    await h.btn(/^Замеры для кухни/).waitFor();
    await h.btn(/^Назад: Путешествия/).tap();
    await holdRow(h.page, h.btn(/^Папка Для дома/));
    await h.btn('Перенести').tap();
    await h.btn('Переместить в «Заметки»').tap();
    await h.wait(450);
    await h.btn(/^Назад: Заметки/).tap();
    await h.btn(/^Папка Для дома, записей: 1/).waitFor();
  } },
  's-folders-picker': { path:'/ideas', run:async h => {
    await holdRow(h.page, h.btn(/^Идеи на праздники/));
    await h.btn('Перенести').tap();
    await h.btn(/^Книги, Общая/).tap();
    await h.btn('Переместить в «Книги»').waitFor();
    await h.txt('Группа увидит заметки. Для подпапок доступ настраивается отдельно.').waitFor();
  } },
  's-picker-long': {path:'/ideas', state:{uiScale:110,
    topics:[topic('long','Очень длинное название папки для заметок и важных документов на следующий год')],
    ideas:[note('draft',null,'# Черновик')],
  },run:async h=>{
    await holdRow(h.page,h.btn(/^Черновик/));
    await h.btn('Перенести').tap();
    await h.btn(/^Очень длинное/).tap();
    const b = h.btn(/^Переместить в «Очень длинное.*год»$/);
    const rect = await b.boundingBox();
    assert.ok(rect.width <= h.page.viewportSize().width && rect.height < 60);
  }},
  's-folders-empty': {path:'/ideas',state:{topics:[], ideas:[]}},
  's-folders-drag': {path:'/ideas',run:async h=>{
    const drag = async (from, to, edge = 0.5) => {
      const a = await h.btn(from).boundingBox(), b = await h.btn(to).boundingBox();
      const cdp = await h.page.context().newCDPSession(h.page);
      const point = (type,t) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:
        type==='touchEnd'?[]:[{x:(a.x+a.width/2)*(1-t)+(b.x+b.width*edge)*t,y:(a.y+a.height/2)*(1-t)+(b.y+b.height/2)*t}]});
      try {
        await point('touchStart',0);
        await h.wait(550);
        for(let n=1;n<=16;n++){await point('touchMove',n/16);await h.wait(32);}
        await point('touchEnd',1);
        await h.wait(250);
      } finally { await cdp.detach(); }
    };
    // Любой тип можно поставить перед папкой. После перезагрузки порядок тот же.
    await drag(/^Идеи на праздники/, /^Папка Для дома/, 0.12);
    await h.page.reload();
    await h.btn(/^Папка Для дома/).waitFor();
    await h.wait(350);
    const order = await h.page.locator('[aria-label]').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')).filter(x=>/^(Идеи на праздники|Папка )/.test(x)));
    const idx = order.findIndex(x=>x.startsWith('Папка Для дома'));
    assert.match(order[idx-1] ?? '', /^Идеи на праздники/);
    await drag(/^Папка Для дома/,/^Папка Путешествия/);
    await h.btn(/^Папка Путешествия, записей: 5/).tap();
    await h.wait(300);
    await drag(/^Папка Для дома/,/^Назад: Заметки/);
    await h.btn(/^Назад: Заметки/).tap();
    await h.btn(/^Папка Для дома, записей: 1/).waitFor();
  }},
  's-folders-create': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Путешествия/).tap();
    await h.btn('Создать').tap();
    await h.btn('Папку').tap();
    await h.page.getByRole('textbox').last().fill('Подробный маршрут на зимние каникулы');
    await h.btn('Создать').tap();
    await h.wait(400);
    await h.btn(/^Папка Подробный маршрут/).tap();
    await h.btn('Создать').tap();
    await h.btn('Заметку').tap();
    await h.page.locator('[contenteditable=true]').last().waitFor();
    assert.match(h.page.url(),/topic=/);
  }},
  's-folders-copy': {path:'/ideas',run:async h=>{
    await holdRow(h.page, h.btn(/^Папка Для дома/));
    await h.btn('Копировать').tap();
    await h.btn('Копировать в «Заметки»').tap();
    await h.wait(450);
    await h.btn(/^Папка Для дома \(2\)/).tap();
    await h.btn(/^Замеры для кухни/).waitFor();
  }},
  's-folder-owner': {path:'/ideas',run:async h=>{
    await h.tab('Лена');
    const folder = h.btn(/^Папка Выходные, записей: 2, Лена/);
    assert.doesNotMatch(await folder.innerText(), /Лена/);
    await folder.tap();
    const notes = [h.btn(/^Лыжная прогулка, Лена/), h.btn(/^Обмен подарками, Лена/)];
    for (const note of notes) assert.doesNotMatch(await note.innerText(), /Лена|10:00/);
    await h.btn('Показать списком').tap();
    for (const note of notes) {
      const text = await note.innerText();
      assert.doesNotMatch(text, /Лена|·/);
      assert.match(text, /10:00/);
    }
    await h.btn('Показать ярлыками').tap();
    await h.btn('Назад: Заметки').waitFor();
  }},
  's-folders-read': {path:'/ideas',run:async h=>{
    await h.btn(/^Папка Выходные/).tap();
    assert.equal(await h.btn('Создать').count(),0);
    assert.equal(await h.role('checkbox',/.*/).count(),0);
    await h.btn(/^Назад: Заметки/).waitFor();
  }},
  's-topic-select': { path:'/ideas', run:h => checkSelection(h, /^Папка Путешествия/, 5) },
  's-note-select': { path:'/ideas', run:h => checkSelection(h, /^Идеи на праздники/, 5) },
  's-archive-select': { path:'/ideas', run:async h => {await h.btn('Меню').tap(); await h.btn(/^Архив/).tap(); await h.wait(400); await checkSelection(h, /^Папка Ремонт/, 1);} },
});

for (const uiScale of [100,110,75]) {
  scenes['s-board-compact'+(uiScale===100?'':'-'+uiScale)] = {path:'/ideas', state:{
    uiScale,topics:[
      topic('t1','План поездки',{body:'Текст',sortOrder:0}),
      topic('t2','Рабочие материалы',{groupIds:['g'],body:'Текст',sortOrder:1,updatedAt:at('16:32',day(11))}),
      topic('t3','Книги',{groupIds:['g'],body:'Текст',sortOrder:2,updatedAt:at('10:42',day(12))}),
      topic('t4','Билеты',{groupIds:['g'],sortOrder:3,updatedAt:at('20:08',day(19))}),
    ],ideas:[note('t5','t4','Билет')],
  },run:async h=>{
    const labels = ['План поездки', 'Рабочие материалы, Общая', 'Книги, Общая', 'Папка Билеты, записей: 1, Общая'];
    const checkIcons = async () => {
      for (const label of labels) {
        const text = await h.btn(label).innerText();
        assert.doesNotMatch(text, /Общая|\d{1,2}[:.]\d{2}|дек/);
      }
    };
    await checkIcons();
    const start=await h.btn('Создать').boundingBox(), next=await h.btn(labels[3]).boundingBox();
    const step=next.y-start.y;
    assert.ok(step<=85 && step===start.height,'Шаг '+step);
    await h.btn('Показать списком').tap();
    assert.match(await h.btn(/^Рабочие материалы,/).innerText(), /11 дек, 16:32/);
    assert.match(await h.btn(/^Папка Билеты,/).innerText(), /10:24/);
    await h.btn('Показать ярлыками').tap();
    await checkIcons();
  }};
}

for (const used of [0, 60, 120, 125]) {
  const limit = 120, left = Math.max(0, limit - used);
  scenes['s-quota-' + used] = { path: '/settings', quota: { used, limit, left }, run: async h => {
    await h.txt(used + ' / ' + limit).waitFor();
    await h.txt('осталось ' + left).waitFor();
    const track = h.page.getByTestId('voice-quota-meter').last();
    const [width, fill] = await track.evaluate(el => [
      el.getBoundingClientRect().width,
      el.childElementCount === 1 ? el.firstElementChild.getBoundingClientRect().width : -10,
    ]);
    assert.ok(width > 0 && Math.abs(fill - width * Math.min(1, used / limit)) < 1, 'Доля расхода ' + fill + '/' + width);
  } };
}


const existingTask = task('tickets','Купить билеты',today,'15:30','16:00',{note:'Два места рядом'});
const trip = task('kazan','Поездка в Казань',today,null,null,{endDate:day(23),kind:'trip'});
const existingPlan = [trip,task('luggage','Собрать вещи',today,'18:30',null,{parentId:trip.id})];
const example = {tasks:[existingTask,...existingPlan],links:[]};
const openActions= async h => {
  await h.btn(/Купить билеты/).tap();await h.btn('Ещё').tap();await h.btn('В план').waitFor();await h.wait(400);
};

const planPicker = async h => {
  await openActions(h);
  await h.btn('В план').tap();
  await h.role('radio', /^Поездка в Казань/).waitFor();
};
const stepPicker = async h => {
  await h.btn('Добавить подзадачу').tap();
  await h.role('radio', /^Купить билеты/).waitFor();
};
const checkTransfer = async (h, moved = true) => {
  await h.wait(400);
  const tasks = await h.page.evaluate(() => JSON.parse(localStorage.getItem('kstati:kstati-state')).state.tasks);
  const copies = tasks.filter(t => t.id === 'tickets');
  const t = copies[0];
  if (copies.length !== 1 || t.note !== existingTask.note || t.time !== '15:30' || t.endTime !== '16:00' ||
      t.date !== today || (t.parentId ?? null) !== (moved ? trip.id : null)) throw Error('Дело потеряно, изменено или осталось в прежнем месте');
};
const confirmTransfer = async (h, name) => {
  await h.role('radio',name).tap();
  await h.btn('Перенести').tap();
  await checkTransfer(h);
  await h.page.locator('[aria-label="Сделано 0 из 2"]').last().waitFor();
};
const fromTask = {path:'/home',state:example,run:planPicker};
const fromPlan = {path:'/tasks/plan/kazan',state:example,run:stepPicker};
scenes['s-pick-plan'] = fromTask;
scenes['s-pick-step'] = fromPlan;
scenes['s-into-plan'] = {...fromTask,run:async h=>{
  await planPicker(h);
  await confirmTransfer(h,/^Поездка/);
}};
scenes['s-add-existing'] = {...fromPlan,run:async h=>{
  await stepPicker(h);
  await confirmTransfer(h,/^Купить/);
  await h.page.reload();
  await h.page.locator('[aria-label="Сделано 0 из 2"]').last().waitFor();
  await checkTransfer(h);
}};
scenes['s-first-step'] = {...fromTask,state:{...example,tasks:[existingTask,trip]},run:async h=>{
  await planPicker(h);
  await h.role('radio',/^Поездка/).tap();
  await h.btn('Перенести').tap();
  await checkTransfer(h);
  await h.page.locator('[aria-label="Сделано 0 из 1"]').last().waitFor();
  await h.btn('Вернуть').tap();
  await checkTransfer(h,false);
}};
scenes['s-task-menu-plan'] = {path:'/edit/task/tickets',state:example,run:async h=>{
  await h.btn('Ещё').tap();
  await h.btn('В план').tap();
  await confirmTransfer(h,/^Поездка/);
}};
scenes['s-step-cancel'] = {...fromPlan,run:async h=>{
  await stepPicker(h);
  await h.role('radio',/^Купить/).tap();
  await h.btn('Отмена').tap();
  await checkTransfer(h,false);
  await stepPicker(h);
  await h.btn('Новая подзадача').tap();
  await h.page.waitForURL(/task\/new.*parentId=kazan/);
}};
scenes['s-step-search'] = {...fromPlan,state:{tasks:[...Array.from({length:25},(_,i)=>task('long-'+i,'Запасной вариант для выходных '+i,today,null,null)),...example.tasks]},run:async h=>{
  await h.btn('Добавить подзадачу').tap();
  await h.role('textbox','Поиск по названию').fill('БИЛЕТЫ');
  await confirmTransfer(h,/^Купить/);
}};



// Проверяем положение в реальном окне сетки, включая повторный вход в ту же неделю.
const hourGrid = async (h, edge) => h.page.getByTestId('calendar-hour').first().evaluate((line, edge) => {
  const content = line.parentElement;
  let box = content.parentElement;
  while (box && !['scroll','auto'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (!box) throw Error('Нет окна сетки');
  if (edge) box.scrollTop = edge === 'top' ? 0 : box.scrollHeight;
  const rect = box.getBoundingClientRect();
  const now = content.querySelector('[data-testid=calendar-now]')?.getBoundingClientRect();
  const hours = content.querySelectorAll('[data-testid=calendar-hour]');
  const start = hours[0].getBoundingClientRect().y;
  return { count: hours.length, y: box.scrollTop, start, step: hours[1].getBoundingClientRect().y - start,
    top:rect.top, height:rect.height, marker:now ? now.y + 3 - rect.top : null };
},edge);
const checkNow = async (h, minute) => {
  await h.wait(220);
  const g = await hourGrid(h);
  assert.equal(g.count,24);
  assert.ok(g.marker !== null && g.marker >= 0 && g.marker < g.height, JSON.stringify(g));
  assert.ok(Math.abs(g.marker + g.top - g.start - minute / 60 * g.step) < 2, 'Линия времени');
  if (minute > 540 && minute < 1070) assert.ok(Math.abs(g.marker - g.height/3) < 3, JSON.stringify(g));
};
scenes['s-calendar-return'] = cal([], 'Неделя', {now:at('16:47'),run:async h=>{
  await checkNow(h,1007);
  await hourGrid(h,'top');
  await h.wait(220);
  assert.equal((await hourGrid(h)).y,0);
  await h.tab('Домой');
  await h.tab('Дела');
  await checkNow(h,1007);
  await h.btn('Следующая неделя').tap();
  await h.wait(240);
  const other = await hourGrid(h);
  assert.equal(other.count,24);
  assert.equal(other.marker,null);
  await h.view('Год');
  await h.tab('Домой');
  await h.tab('Дела');
  await checkNow(h,1007);
  await h.btn(/20 декабря, сегодня/).waitFor();
}});
for (const [id,view,edge,minute,time] of [['night','Неделя','top',15,'00:15'],['late','Неделя','end',1425,'23:45'],['day-late','День','end',1425,'23:45']]) {
  scenes['s-calendar-'+id] = cal([],view,{now:at(edge==='top'?'00:01':'23:59'),run:async h=>{
    await checkNow(h,edge==='top'?1:1439);
    if (view==='Неделя') await h.btn('Следующая неделя').tap();
    await h.wait(250);
    const g=await hourGrid(h,edge);
    assert.equal(g.count,24);
    await h.wait(220);
    await h.page.touchscreen.tap(48,g.start+g.step*minute/60);
    await h.page.waitForURL(/edit\/task\/new/);
    const url = new URL(h.page.url());
    assert.equal(url.searchParams.get('time'),time);
    assert.equal(url.searchParams.get('date'),view==='Неделя'?day(21):today);
  }});
}
scenes['s-calendar-year'] = cal(agenda,'Год',{state:{uiScale:110},run:async h=>{
  const year = await h.page.getByRole('button',{name:/^[А-Яа-я]+, \d+ дел/}).evaluateAll(els=>els.map(el=>{
    const days = Array.from(el.children[1].querySelectorAll('[dir=auto]')).filter(x=>/^[0-9]+$/.test(x.textContent));
    return {numbers:days.map(x=>Number(x.textContent)), overflow:days.some(x=>x.scrollWidth>x.clientWidth+1 || x.getBoundingClientRect().bottom>el.getBoundingClientRect().bottom+1)};
  }));
  assert.equal(year.length,12);
  year.forEach(({numbers,overflow},i)=>{
    assert.deepEqual(numbers,Array.from({length:new Date(2026,i+1,0).getDate()},(_,k)=>k+1));
    assert.ok(!overflow,'Числа обрезались в месяце '+(i+1));
  });
  await h.btn(/^Декабрь,/).scrollIntoViewIfNeeded();
}});



// В обычном режиме видны промежуточные высоты. При сокращении движения их быть не должно.
async function checkCollapse(h, header, item, reduced = false) {
  const row = h.btn(item);
  await row.evaluate(el => {
    const panel = el.closest('[data-testid="section-body"]');
    if (!panel) throw Error('Нет общей обёртки');
    window.samples = [];
    const t = performance.now();
    function read() {
      window.samples.push(panel.getBoundingClientRect().height);
      if (performance.now() - t < 750) requestAnimationFrame(read);
    }
    read();
  });
  const trigger = h.btn(header);
  await trigger.tap();
  await h.wait(410);
  const heights = await h.page.evaluate(()=>window.samples);
  assert.ok(heights[0] > 20 && heights.at(-1) < 1, JSON.stringify(heights));
  const changes = heights.filter(v=>v>1 && v<heights[0]-1);
  assert.equal(changes.length>0,!reduced,'Высота секции '+JSON.stringify(heights));
  assert.ok(heights.every((n,i)=>i===0 || n<=heights[i-1]+1),'Скачок высоты');
  assert.equal(await row.count(),0);
  // Успеваем дважды поменять направление до конца анимации.
  for(let i=0;i<3;i++){await trigger.tap(); await h.wait(50);}
  await h.wait(510);
  assert.equal(await trigger.getAttribute('aria-expanded'),'true');
  assert.ok(await row.evaluate(el => el.closest('[data-testid="section-body"]').clientHeight >= el.clientHeight));
}
for (const motion of [true,false]) {
  scenes[motion?'s-motion-tasks':'s-reduced-tasks'] = {...cal(agenda,'Список',{run:async h=>{
    await checkCollapse(h,/^Сегодня,/,/^Встреча в кофейне/,!motion);
    await h.btn(/^Ранее,/).tap();
    await h.wait(300);
    assert.ok(await h.btn('Ужин').count());
    await h.btn(/^Ранее,/).tap();
    await h.wait(300);
    await h.btn(/^Без даты,/).tap();
    await h.wait(300);
    assert.equal(await h.btn('Вернуть книги').count(),0);
  }}),motion};
}
scenes['s-motion-wishes'] = {path:'/wishes',motion:true,run:async h=>{
  await everyone(h);
  await checkCollapse(h,'Хочу',/^Наушники/);
  await h.btn('Подарено').tap();
  await h.wait(750);
  assert.ok(await h.btn(/^Наушники/).count());
  assert.ok(await h.btn(/^Дорожный рюкзак/).count());
}};
scenes['s-motion-watch'] = {path:'/watch',motion:true,run:async h=>{
  await checkCollapse(h,'В очереди',/^Разделение/);
  await h.btn('Посмотрели').tap();
  await h.wait(780);
  const recent = await h.btn(/^Амели/).boundingBox();
  assert.ok(recent.y+recent.height < h.page.viewportSize().height-65,'История не видна');
  await h.btn('Посмотрели').tap();
  await h.wait(750);
  assert.equal(await h.btn(/^Амели/).count(),0);
  const first=await h.btn(/^Разделение/).boundingBox();
  assert.ok(first.y > (await h.btn('В очереди').boundingBox()).y, 'Не восстановлена прокрутка');
}};
scenes['s-motion-month'] = {...cal(month,'Месяц',{run:async h=>{
  const toggle=h.btn(/^Развернуть дела за/);
  const y=(await toggle.boundingBox()).y;
  await toggle.tap();
  await h.wait(350);
  const close=h.btn(/^Свернуть дела за/);
  assert.ok((await close.boundingBox()).y < y-60);
  await close.tap();
  await h.wait(350);
  assert.ok(Math.abs((await toggle.boundingBox()).y-y)<1);
}}),motion:true};
scenes['s-plan-editor-add'] = {path:'/edit/plan/kazan',state:example,run:async h=>{
  await h.btn(/^\+ Подзадача/i).tap();
  await h.role('radio',/^Купить/).tap();
  await h.btn('Перенести').tap();
  await checkTransfer(h);
  await h.btn(/^Купить билеты/).waitFor();
}};


scenes['s-plan-back-calendar'] = {...fromPlan,run:async h=>{
  await h.tab('Домой');
  await h.tab('Дела');
  await checkNow(h,855);
}};
scenes['s-calendar-explicit'] = {path:'/home',state:example,run:async h=>{
  await h.btn(/^Все дела на завтра/).tap();
  await h.btn(/21 декабря/).waitFor();
  assert.equal((await hourGrid(h)).marker,null);
  await h.btn('Сегодня').tap();
  await checkNow(h,855);
  await hourGrid(h,'top');
  await h.wait(180);
  const g=await hourGrid(h);
  await h.page.touchscreen.tap(48,g.start+g.step*1.5);
  await h.page.waitForURL(/edit\/task\/new/);
  await h.wait(380);
  await h.page.goBack();
  await h.wait(550);
  assert.ok((await hourGrid(h)).y<3,'Сброс положения после редактора');
}};
scenes['s-motion-steps'] = {...cal(example.tasks,'Список',{run:async h=>{
  const toggle=h.btn('Показать подзадачи');
  await toggle.tap();
  await h.wait(330);
  await h.btn('Свернуть подзадачи').tap();
  await h.wait(330);
  await toggle.waitFor();
}}),motion:true};
scenes['s-motion-quick'] = {...fromTask,motion:true,run:async h=>{
  await openActions(h);
  await h.btn('Ещё').tap();
  await h.wait(350);
  assert.equal(await h.btn('В план').count(),0);
  await h.btn('Ещё').tap();
  await h.wait(340);
  await h.btn('В план').tap();
  await confirmTransfer(h,/^Поездка/);
}};
scenes['s-calendar-leap'] = cal([], 'Год',{now:at('12:00','2028-02-29'),run:async h=>{
  const feb=h.btn(/^Февраль,/);
  const values=await feb.evaluate(el=>el.children[1].innerText.split(/\s+/));
  assert.ok(values.includes('29')&&!values.includes('30'));
  await feb.tap();
  await h.btn(/Февраль 2028/).waitFor();
}});

scenes['s-motion-notes'] = {...noteOpen, motion:true, run:async h=>{
  const heading = h.page.locator('.tiptap h2').first();
  const tapArrow=async()=>{
    const b=await heading.boundingBox();
    await h.page.touchscreen.tap(b.x+b.width-9,b.y+b.height/2);
  };
  const before=await heading.evaluate(el=>{
    const body=el.nextElementSibling;
    const t=performance.now();
    window.noteHeights=[];
    function read(){
      window.noteHeights.push(body.getBoundingClientRect().height);
      if(performance.now()-t<680) requestAnimationFrame(read);
    }
    read();
    return el.parentElement.textContent;
  });
  await tapArrow();
  await h.wait(420);
  const heights=await h.page.evaluate(()=>window.noteHeights);
  assert.ok(heights[0]>20 && heights.at(-1)===0,JSON.stringify(heights));
  assert.ok(heights.some(x=>x>1 && x<heights[0]-1),'Мгновенное закрытие '+JSON.stringify(heights));
  await tapArrow();
  await h.wait(380);
  assert.ok(await heading.evaluate(el=>el.nextElementSibling.getBoundingClientRect().height)>20);
  assert.equal(await heading.evaluate(el=>el.parentElement.textContent),before);
}};
scenes['s-motion-group'] = {...scenes.welcome, motion:true, run:async h=>{
  await h.btn('Кто увидит мои записи?').tap();
  await h.wait(330);
  assert.equal(await h.btn('Кто увидит мои записи?').getAttribute('aria-expanded'),'true');
}};

// Зимняя шапка. Проверяем и промежуточные кадры: исчезновение до onLayout
// не видно на снимке уже открытого периода.
for (const uiScale of [100, 110]) {
  const id = uiScale === 100 ? 's-winter-stable' : 's-winter-large';
  scenes[id] = { motion: true, ...cal(agenda, 'Неделя', {
    now: at('11:30', day(27)), state: { uiScale },
    run: async h => {
      await h.page.evaluate(() => {
        const read = () => {
          const tab = document.querySelector('[role="tab"][aria-label="Неделя"]');
          const svg = tab?.parentElement.querySelector('[data-winter="sprite"] svg');
          if (!svg?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 'нет';
          const { x, y, width, height } = svg.getBoundingClientRect();
          return [x, y, width, height].join(',');
        };
        const frames = window.snowFrames = new Set();
        const sample = () => {
          frames.add(read());
          window.snowFrame = requestAnimationFrame(sample);
        };
        sample();
      });
      const step = async label => {
        await h.btn(label).tap();
        await h.wait(260);
      };
      await step('Следующая неделя');
      await h.txt('28—03').waitFor({ timeout: 1800 });
      await step('Предыдущая неделя');
      await h.txt('21—27').waitFor({ timeout: 1800 });
      const cdp = await h.page.context().newCDPSession(h.page);
      const { width } = h.page.viewportSize();
      for (let i = 0; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: width * (0.72 - i * 0.053), y: 440 }],
        });
        await h.wait(15);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await h.txt('28—03').waitFor({ timeout: 1800 });
      await step('Сегодня');
      await h.txt('21—27').waitFor({ timeout: 1800 });
      for (const [view, next, prev] of [
        ['День', 'Следующий день', 'Предыдущий день'],
        ['Месяц', 'Следующий месяц', 'Предыдущий месяц'],
        ['Год', 'Следующий год', 'Предыдущий год'],
      ]) {
        await h.view(view);
        await step(next);
        await step(prev);
      }
      await h.view('Список');
      await h.view('Неделя');
      const man = h.role('tab', 'Неделя').locator('..').locator('[data-winter="sprite"]');
      const box = await man.boundingBox();
      assert.ok(box && Math.abs(box.x + box.width / 2 - width / 2) < 1, 'Центр переключателя');
      const today = await h.btn('Сегодня').boundingBox();
      assert.ok(Math.abs(box.y - today.y - today.height) <= 1, 'Снеговик у нижнего края кнопки');
      await h.page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await h.wait(300);
      const positions = await h.page.evaluate(() => {
        cancelAnimationFrame(window.snowFrame);
        return Array.from(window.snowFrames);
      });
      assert.ok(positions.length === 1 && positions[0] !== 'нет', 'Снеговик: ' + positions.join(' / '));
    },
  }) };
}


// Проверяем реальную ширину строк: на второй строке под галочкой должен быть текст.
async function titleFlow(card, prefix) {
  return card.evaluate((root, prefix) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let text; (text = walker.nextNode()); ) {
      if (!text.data.replaceAll('\u00ad', '').trim().startsWith(prefix)) continue;
      const range = new Range();
      range.selectNodeContents(text);
      const lines = [...range.getClientRects()].filter(r => r.width > 1);
      const first = lines[0];
      const second = lines.find(r => r.top > first.top + 3);
      return { indent: second ? first.left - second.left : null, top: first?.top, bottom: first?.bottom };
    }
    return null;
  }, prefix);
}

const checkedCards = [
  task('report', 'На почту за посылкой и купить открытки на праздник', day(23), '10:00', '12:00', done),
  task('other', 'Билеты в театр', day(22), '10:00', '12:00', done),
  task('bar', 'До дома за ключами', day(23), null, null, done),
];
for (const [id, view, scale] of [
  ['week', 'Неделя', 100], ['day', 'День', 100], ['large', 'Неделя', 110], ['small', 'Неделя', 75],
]) {
  scenes['s-now-' + id] = cal(checkedCards, view, {
    now: at('10:12', day(23)), state: { uiScale: scale }, run: async h => {
      await checkNow(h, 612);
      const card = h.btn(/^На почту/);
      const flow = await titleFlow(card, 'На');
      if (view === 'Неделя') {
        const neighbor = h.btn(/^Билеты в театр/);
        const other = await titleFlow(neighbor, 'Билеты');
        const mark = await neighbor.locator('svg').first().boundingBox();
        assert.ok(other && mark && other.top < mark.y + mark.height && other.bottom > mark.y, 'Первое слово ушло под галочку');
      }
      const layers = await card.evaluate(el => {
        const dot = document.querySelector('[data-testid="calendar-now"]');
        const rect = el.getBoundingClientRect();
        const y = dot.getBoundingClientRect().top + 3;
        const color = getComputedStyle(dot).backgroundColor;
        const outer = el.parentElement;
        const strokes = [...outer.querySelectorAll('div')].filter(node => {
          const r = node.getBoundingClientRect();
          return r.width >= rect.width - 2 && Math.abs(r.top - y) < 0.6 && r.height > 0 &&
            r.height <= 2 && getComputedStyle(node).backgroundColor === color;
        });
        const title = [...el.querySelectorAll('[dir=auto]')].find(t => t.textContent.includes('На'));
        return {
          underText: strokes.some(s => (s.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            getComputedStyle(s).pointerEvents === 'none'),
          tappable: el.contains(document.elementFromPoint(rect.left + rect.width / 2, y + 0.5)),
        };
      });
      assert.ok(layers.underText && layers.tappable && flow?.indent > 5, JSON.stringify({ layers, flow }));
    },
  });
}
scenes['s-now-bar'] = cal(checkedCards, 'Неделя', { now: at('01:00', day(23)), run: async h => {
  await hourGrid(h, 'top');
  await h.wait(200);
  const flow = await titleFlow(h.btn(/^До дома/), 'До');
  assert.ok(flow?.indent > 5, JSON.stringify(flow));
} });


// Одновременные дела. Тап в месте пересечения с линией открывает именно выбранное дело.
for (const [id, view] of [['week','Неделя'], ['day','День']]) {
  scenes['s-now-tap-' + id] = cal([
    task('left', 'Каток', day(23), '10:00', '12:00'),
    task('right', 'Встреча', day(23), '10:00', '12:00', { people: ['o'] }),
  ], view, {now: at('11:05', day(23)), run: async h => {
    await checkNow(h, 665);
    const dot = await h.page.getByTestId('calendar-now').boundingBox();
    const card = await h.btn(/^Встреча/).boundingBox();
    const y = dot.y + 3.5;
    assert.ok(card.y < y && y < card.y + card.height);
    await h.page.touchscreen.tap(card.x + card.width / 2, y);
    await h.page.waitForURL('**/edit/task/right');
  }});
}
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let bad = 0;
// Данные сайтов для карточек «Хочу»: картинка нарисована здесь, сеть не нужна
const previews = {
  'https://ozon.ru/a': { title: 'Наушники Sony WH-1000XM5', description: 'Предложения на Ozon', image: 'https://img.test/a.svg' },
  'https://sony.co.uk/b': { title: 'Характеристики WH-1000XM5', description: 'Официальный сайт Sony', image: null },
  'https://ozon.ru/c': { title: 'Кофемолка Timemore C2', description: 'Предложения на Ozon', image: null },
};
const headphones = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#efede8"/><path d="M24 58V46a24 24 0 0 1 48 0v12" fill="none" stroke="#222" stroke-width="6"/><rect x="16" y="50" width="17" height="28" rx="8" fill="#222"/><rect x="63" y="50" width="17" height="28" rx="8" fill="#222"/></svg>';
const jpeg = await (async () => { const p = await browser.newPage(); const data = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d');
  g.fillStyle = '#bcd3e6'; g.fillRect(0, 0, 320, 130); g.fillStyle = '#5f7f6e'; g.beginPath(); g.moveTo(0, 130); g.lineTo(90, 60); g.lineTo(180, 125); g.lineTo(250, 80); g.lineTo(320, 130); g.fill(); g.fillStyle = '#7fa3bd'; g.fillRect(0, 130, 320, 110); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }); await p.close(); return data; })();
async function shoot(id, scene, width, theme) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 640 }, isMobile: true, hasTouch: true, reducedMotion: scene.motion ? 'no-preference' : 'reduce', colorScheme: theme, timezoneId: 'Europe/Moscow', locale: 'ru-RU', serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36' });
  await page.addInitScript(() => localStorage.setItem('kstati.tinyasr', '0')); // Диалог загрузки проверяет ui-tinyasr
  page.setDefaultTimeout(3500);
  const errors = [];
  if (scene === voicePair) await page.addInitScript(() => {
    // Стенд подменяет звук и ответ POST /voice. Настоящий TinyASR проверяет ui-tinyasr.
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const stream = ctx.createMediaStreamDestination();
      const tone = ctx.createOscillator();
      tone.connect(stream);
      tone.start();
      return stream.stream;
    };
  });
  let syncs = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setSystemTime(new Date(scene.now ?? at('14:15')));
  const state = scene.state === null ? null : JSON.parse(JSON.stringify({ ...base, ...scene.state }).replaceAll('"PHOTO"', JSON.stringify(jpeg)));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': '*, Authorization' };
    const json = json => route.fulfill({ headers, json });
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    const p = url.pathname;
    if (url.origin === 'https://img.test') return route.fulfill({ headers, contentType: 'image/svg+xml', body: headphones });
    if (url.origin !== origin) {
      if (scene.api) { const r = scene.api(p, route.request()); if (r) return json(r); }
      if (p.endsWith('/ops')) return json({ results: route.request().postDataJSON().ops.map(() => ({ ok: true })) });
      if (p.endsWith('/voice/quota')) return json(scene.quota ?? quota);
      if (p.endsWith('/stats/spend')) return json(spend);
      if (p.endsWith('/voice')) return json({ cmdId: 'c', left: 17, transcript: 'Сегодня в час дня забрать книгу, а завтра в девять отнести куртку в химчистку', spend: { tokens: 2551, rub: 0, charged: true, limit: 30, left: 17 },
        result: { type: 'items', items: [{ key: 'a', type: 'task', data: { title: 'Забрать книгу', date: today, time: '13:00', people: ['me'] } }, { key: 'b', type: 'task', data: { title: 'Отнести куртку в химчистку', date: day(21), time: '09:00', people: ['me'] } }] } });
      if (p.endsWith('/link/preview')) return json({ preview: previews[route.request().postDataJSON().url] ?? null });
      if (p.endsWith('/activity')) return json({ events: state?.activity ?? [] });
      if (p.endsWith('/sync') && state) { const more = scene.sync?.(++syncs) || {}; return json({ me, users: state.users, groups: state.groups, items: {}, ...(more.tasks && { tasks: more.tasks }), wishes: {}, prefs: { reminders: null, overrides: {} }, revs: { groups: { g: 1, b: 1, ...more.revs }, owners: { me: 1, l: 1, o: 1, k: 1, a: 1, m: 1 } } }); }
      return route.abort();
    }
    const file = path.resolve(dir, '.' + (route.request().isNavigationRequest() ? '/index.html' : decodeURIComponent(p)));
    return file.startsWith(dir + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  if (state) await page.addInitScript(s => { if (!localStorage.getItem('kstati:kstati-state')) localStorage.setItem('kstati:kstati-state', JSON.stringify({ version: 6, state: s })); }, state);
  const role = (kind, name) => page.getByRole(kind, { name, exact: typeof name === 'string' }).last();
  const h = { page, role, btn: n => role('button', n), txt: n => page.getByText(n, { exact: true }).last(), wait: ms => page.waitForTimeout(ms),
    tab: async n => { await role('tab', n).tap(); await h.wait(250); }, view: async n => { const t = role('tab', n); if (await t.getAttribute('aria-selected') !== 'true') await t.tap(); await h.wait(300); } };
  let note = '';
  try {
    await page.goto(origin + scene.path);
    await page.waitForFunction(() => document.body.innerText.trim().length > 20, null, { timeout: 9000 });
    await page.evaluate(() => document.fonts.ready);
    await h.wait(700);
    await scene.run?.(h);
    await h.wait(600);
  } catch (e) { note = e.message.split('\n')[0].slice(0, 160); }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw !== width) note += ' ширина ' + sw;
  if (errors.length && !scene.crash) note += ' ошибка ' + errors.join('|').slice(0, 160);
  if (note) { bad++; console.log('!', id, width, theme, note); }
  if (process.env.GEOMETRY) {
    // Сравнение двух сборок на тех же данных. Сохраняем и порядок, и фактические зоны нажатия.
    const boxes = await page.evaluate(() => {
      const elements = document.querySelectorAll('[role=button],[role=tab],[role=checkbox],[role=switch],[role=radio],input,textarea,[contenteditable=true]');
      return Array.from(elements).filter(el => el.getClientRects().length && !el.closest('[aria-hidden=true]')).map(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [el.getAttribute('role') || el.tagName, el.getAttribute('aria-label') || '', x, y, width, height];
      });
    });
    await writeFile(path.join(process.env.GEOMETRY, `${id}-${width}-${theme}.json`), JSON.stringify(boxes));
  }
  if (out) await page.screenshot({ path: path.join(out, `${id}-${width}-${theme}.png`) });
  await page.close();
}
const jobs = Object.entries(scenes).filter(([id, s]) => !s.same && (!only.length || only.includes(id))).flatMap(([id, s]) => [320, 390].flatMap(w => ['light', 'dark'].map(t => [id, s, w, t])));
const total = jobs.length;
await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) await shoot(...jobs.shift()); }));
await browser.close();
console.log(`Снимков ${total}, с замечаниями ${bad}`);
