import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNoteTopic } from '@/lib/noteTopic';
import { type Idea, type Topic } from '@/lib/types';
import { ideasFixture } from '@/screens/fixtures/lists/ideas';
import { CLOCK, snapshot } from '../common/fixture';
import { colorMap } from '../common/people';
import { ALL_IDEAS, ideasProps } from './ideas';

const topic = (id: string, ownerId: string, title: string, extra: Partial<Topic> = {}): Topic => ({
  id,
  ownerId,
  title,
  groupIds: [],
  createdAt: '2026-08-01T09:00:00.000Z',
  ...extra,
});

/** n идей темы: последняя — text в день day, остальные раньше */
function ideas(topicId: string | null, ownerId: string, n: number, text: string, day: string): Idea[] {
  return Array.from({ length: n }, (_, i) => {
    const at = i === 0 ? `${day}T09:00:00.000Z` : `2026-08-${String(10 + i).padStart(2, '0')}T09:00:00.000Z`;
    return { id: `${topicId ?? 'inbox'}-${i}`, ownerId, topicId, text: i === 0 ? text : `Идея ${i}`, createdAt: at, updatedAt: at };
  });
}

/** Данные макета C-Ideas: мои темы, «Без темы», тема Карины, открытая группе, и архив */
const TOPICS: Topic[] = [
  topic('i1', 's', 'Идеи для приложения', { groupIds: ['g1'] }),
  topic('i2', 's', 'Подарки'),
  topic('i3', 's', 'Поздравления'),
  topic('i5', 'k', 'Куда поехать летом', { groupIds: ['g1'] }),
  topic('a1', 's', 'Свадьба Ани: что подарить', { archivedAt: '2026-09-20T09:00:00.000Z' }),
  topic('a2', 's', 'Ремонт в ванной', { archivedAt: '2026-08-20T09:00:00.000Z' }),
  topic('a3', 's', 'Отпуск в Грузии', { archivedAt: '2026-07-20T09:00:00.000Z' }),
];
const IDEAS: Idea[] = [
  ...ideas('i1', 's', 12, 'В виджете показывать погоду на выходные', '2026-10-04'),
  ...ideas('i2', 's', 5, 'Лене — сертификат на мастер-класс по керамике', '2026-10-02'),
  ...ideas('i3', 's', 4, 'Маме: стих про осень и дачу', '2026-09-28'),
  ...ideas(null, 's', 3, 'Позвонить в автосервис насчёт резины', '2026-10-05'),
  ...ideas('i5', 'k', 7, 'Алтай, Чуйский тракт — 10 дней на машине', '2026-10-03'),
  // Идеи тем в архиве в «31 запись» не входят
  ...ideas('a1', 's', 2, 'Сервиз', '2026-09-10'),
];

const s = snapshot({ topics: TOPICS, ideas: IDEAS });
const colors = colorMap(s);

test('При смене группы остаются личные темы, фильтруются чужие темы, архив и вкладки', () => {
  const state = snapshot({
    topics: [...TOPICS, topic('x', 'd', 'Закрытый архив', { groupIds: ['g2'], archivedAt: '2026-09-20T09:00:00.000Z' }),
      topic('y', 'k', 'Владелец вышел', { groupIds: ['g2'] })],
    ideas: [...IDEAS, ...ideas('i2','k',1,'Чужой текст','2026-10-09')],
  });
  const view = (groupId: string) => ideasProps(state, colors, CLOCK, { personId: ALL_IDEAS, collapsed: [], groupId });
  assert.deepEqual(view('g2').topics.filter(t => !t.standalone).map(t => t.id), ['i2','i3']);
  assert.equal(view('g2').topics.filter(t => t.standalone).length, 3);
  assert.equal(view('g1').topics.find(t => t.id === 'i2')?.count, '05');
  assert.equal(view('g1').archive.some(t => t.id === 'x'), false);
  assert.equal(view('g2').archive.some(t => t.id === 'x'), true);
  assert.equal(view('g2').people.some(t => t.id === 'k'), false);
  assert.equal(view('@me').topics.some(t => t.id === 'i5'), true);
  assert.equal(view('@me').topics.some(t => t.id === 'y'), false);
  assert.deepEqual(view('closed').topics.filter(t => !t.standalone).map(t => t.id), ['i2','i3']);
});

describe('ideasProps (C-Ideas)', () => {
  test('личные заметки доступны напрямую, темы и архив сохранены', () => {
    const fx = ideasFixture('light');
    const got = ideasProps(s, colors, CLOCK, { personId: ALL_IDEAS, collapsed: [] });
    assert.equal(got.caption, fx.caption);
    assert.deepEqual(got.me, fx.me);
    assert.deepEqual(got.people.map(({ id: _, ...p }) => p), fx.people.map(({ id: _, ...p }) => p));
    assert.equal(got.selectedPersonId, fx.selectedPersonId);
    assert.deepEqual(got.topics.filter(t => !t.standalone).map(({ id: _, readOnly: _ro, owner: _own, ...t }) => t),
      fx.topics.filter(t => t.title !== 'Без темы').map(({ id: _, ...t }) => t));
    assert.equal(got.topics.find(t => t.id === 'i5')?.owner?.name, 'Карина', 'чужая тема — имя владельца');
    assert.equal(got.topics.find(t => t.id === 'i5')?.owner?.color, 'pink');
    assert.equal(got.topics.find(t => t.id === 'i1')?.owner?.color, undefined, 'своя общая тема — название группы без цвета');
    assert.equal(got.topics.find(t => t.id === 'i2')?.owner, undefined, 'личная тема без подписи');
    assert.equal(got.topics[0]?.id, 'inbox-0');
    assert.equal(got.topics.filter(t => t.standalone).length, 3);
    assert.equal(got.topics.find(t => t.id === 'i5')?.readOnly, true);
    assert.deepEqual(got.archive.map(({ id: _, ...a }) => a), fx.archive.map(({ id: _, ...a }) => a));
    assert.deepEqual([got.topicsOpen, got.archiveOpen], [fx.topicsOpen, fx.archiveOpen]);
    assert.equal(ideasProps(s, colors, CLOCK, { personId: ALL_IDEAS, collapsed: ['ideas.archive'] }).archiveOpen, ideasFixture('dark').archiveOpen);
  });

  test('вкладки людей: я — мои темы и «Без темы», Карина — её темы; подпись блокнота не меняется', () => {
    const mine = ideasProps(s, colors, CLOCK, { personId: 's', collapsed: [] });
    assert.deepEqual(mine.topics.filter(t => !t.standalone).map((t) => t.id), ['i1', 'i2', 'i3']);
    assert.equal(mine.archive.length, 3);
    const karina = ideasProps(s, colors, CLOCK, { personId: 'k', collapsed: [] });
    assert.deepEqual(karina.topics.map((t) => t.id), ['i5']);
    assert.deepEqual(karina.archive, []);
    assert.equal(karina.caption, 'Блокнот · 31 запись');
    // Человека больше нет во вкладках — снова ВСЕ
    assert.equal(ideasProps(s, colors, CLOCK, { personId: 'o', collapsed: [] }).selectedPersonId, ALL_IDEAS);
  });

  test('тема без идей — время создания и «—»; без идей без темы строки «Без темы» нет', () => {
    const got = ideasProps(snapshot({ topics: [topic('e', 's', 'Пусто', { createdAt: '2026-10-04T09:00:00.000Z' })], ideas: [] }), colors, CLOCK, {
      personId: ALL_IDEAS,
      collapsed: [],
    });
    assert.deepEqual(got.topics.map((t) => [t.id, t.updated, t.last, t.count]), [['e', 'Вчера', '—', '00']]);
    assert.equal(got.caption, 'Блокнот · 0 записей');
    assert.deepEqual(got.people.map((p) => p.label), ['Я']);
  });

  test('основная заметка открывается из списка напрямую и не входит в счётчик вложенных', () => {
    const notes = ideas(null, 's', 1, 'Путешествие\nПлан', '2026-10-01');
    const root = makeNoteTopic({ topics: [], ideas: notes }, 's', 'inbox-0', 'abc', '2026-10-02T10:00:00.000Z')!;
    const state = snapshot({
      topics: [root.topic, topic('foreign', 'k', 'Чужая', { archivedAt: '2026-10-01T10:00:00.000Z' })],
      ideas: [...root.ideas, ...ideas(root.topic.id, 's', 1, 'Билеты', '2026-10-02')],
    });
    const got = ideasProps(state, colors, CLOCK, { personId: ALL_IDEAS, collapsed: [] });
    assert.deepEqual(got.topics.map(t => [t.rootId, t.title, t.last, t.count]), [['inbox-0', 'Путешествие', 'План', '01']]);
    assert.equal(got.archive[0]?.readOnly, true);
  });
});

test('без папки видны все свои записи без родителя, включая потерянную ссылку и прежний inbox', () => {
  const loose = (id: string, parent: string | null, owner = 's') => ({
    ...IDEAS[0]!, id, topicId: parent, ownerId: owner, text: id,
  });
  const state = snapshot({
    topics: TOPICS,
    ideas: [
      loose('plain', null), loose('old', 'inbox'), loose('missing', 'removed'),
      loose('other-parent', 'i5'), loose('foreign', null, 'k'), loose('shared', 'i1'),
      loose('archived', 'a1'), loose('inside', 'i2'),
    ],
  });
  const visible = (personId: string, groupId: string) => ideasProps(state, colors, CLOCK, {
    personId, groupId, collapsed: [],
  }).topics.filter(t => t.standalone).map(t => t.id);
  for (const group of ['@me', 'g1', 'g2']) {
    for (const person of [ALL_IDEAS, 's']) {
      assert.deepEqual(visible(person, group), ['plain', 'old', 'missing', 'other-parent']);
    }
  }
  assert.deepEqual(visible('k', 'g1'), []);
});
