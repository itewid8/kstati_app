import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTopicRoot, makeNoteTopic, noteDestinations, noteTopicBlock, revertNoteTopic, topicSheets } from './noteTopic';
import type { Idea, Topic } from './types';

const note: Idea = { ownerId: 'a', id: 'n', text: '# Горы\n- [x] **Билеты**', photos: ['demo'], topicId: null, createdAt: 'at', updatedAt: 'at' };
const state = { ideas: [note], topics: [] };
test('превращение в личную тему сохраняет идентификатор, фото, разметку и дату заметки', () => {
  const p = makeNoteTopic(state, 'a', 'n', 'test', 'now')!;
  assert.equal(p.topic.title, 'Горы');
  assert.deepEqual(p.topic.groupIds, []);
  assert.deepEqual(p.ideas, [{ ...note, topicId: p.topic.id, updatedAt: 'now' }]);
  assert.equal(note.topicId, null);
  assert.ok(isTopicRoot(p.ideas[0]!, p.topic));
  assert.ok(!isTopicRoot({ ...p.ideas[0]!, id: 'other' }, p.topic));
  assert.ok(!isTopicRoot(note, p.topic));
  assert.equal(makeNoteTopic({ topics: [p.topic], ideas: p.ideas }, 'a', 'n', 'again', 'now'), null);
});
test('пустая тема возвращается в заметку без потерь', () => {
  const p = makeNoteTopic(state, 'a', 'n', 'test', 'now')!;
  const other = { ...p.topic, id: 'other' };
  const r = revertNoteTopic({ ideas: p.ideas, topics: [p.topic, other], links: [] }, 'a', 'n', 'later')!;
  assert.deepEqual(r.ideas, [{ ...note, updatedAt: 'later' }]);
  assert.deepEqual(r.topics, [other]);
});
test('тема с записями, доступом, содержимым или связями не удаляется', () => {
  const p = makeNoteTopic(state, 'a', 'n', 'test', 'now')!;
  const s = { ideas: p.ideas, topics: [p.topic] };
  const blocked = [
    { ...s, ideas: [...p.ideas, { ...note, id: 'm', ownerId: 'b', topicId: p.topic.id }] },
    { ...s, topics: [{ ...p.topic, groupIds: ['g'] }] },
    { ...s, topics: [Object.assign({}, p.topic, { body: 'Текст' })] },
    { ...s, links: [{ from: p.topic.id, to: 'x' }] },
    { ...s, topics: [] },
  ];
  for (const b of blocked) {
    assert.ok(noteTopicBlock(b, 'a', 'n'));
    assert.equal(revertNoteTopic(b, 'a', 'n', 'later'), null);
  }
  assert.equal(revertNoteTopic(s, 'b', 'n', 'later'), null);
  assert.equal(revertNoteTopic(state, 'a', 'n', 'later'), null);
});
test('лента, очередь, названия и ссылка на саму заметку не мешают вернуть тему', () => {
  const p = makeNoteTopic(state, 'a', 'n', 'test', 'now')!;
  const id = p.topic.id;
  const other = { ...p.topic, id: 'other', title: id };
  const task = { type: 'task', id: 't', owner: 'a' };
  const link = { id: 'l', ownerId: 'a', a: { type: 'note', id: 'n', owner: 'a' }, b: task, createdAt: 'at' };
  const full = {
    ideas: p.ideas,
    topics: [p.topic, other],
    links: [link],
    activity: [{ scope: 'self:a', id: 'e', at: 'now', actor: 'a', kind: 'topic.share', itemId: id, title: p.topic.title }],
    queue: [{ op: 'put', path: '/topics/' + id, body: p.topic }],
  };
  const before = JSON.parse(JSON.stringify(full));
  assert.equal(noteTopicBlock(full, 'a', 'n'), null);
  const r = revertNoteTopic(full, 'a', 'n', 'later')!;
  assert.deepEqual(r, { ideas: [{ ...note, updatedAt: 'later' }], topics: [other] });
  assert.deepEqual(full, before);
  assert.ok(makeNoteTopic(r, 'a', 'n', 'again', 'now'));
  for (const end of ['a', 'b']) {
    const toTopic = { ...link, [end]: { type: 'note', id, owner: 'a' } };
    const linked = { ...full, links: [link, toTopic] };
    assert.ok(noteTopicBlock(linked, 'a', 'n'));
    assert.equal(revertNoteTopic(linked, 'a', 'n', 'later'), null);
  }
});
test('чужие и удалённые заметки не превращаются в темы', () => {
  assert.equal(makeNoteTopic(state, 'b', 'n', 'test', 'now'), null);
  assert.equal(makeNoteTopic(state, 'a', 'missing', 'test', 'now'), null);
});
test('длинные заголовки и идентификаторы помещаются в поля сервера', () => {
  const n = { ...note, id: 'n'.repeat(64), text: 'я'.repeat(79) + '🌲' };
  const p = makeNoteTopic({ topics: [], ideas: [n] }, 'a', n.id, 'x'.repeat(18), 'now')!;
  assert.ok(p.topic.id.length <= 64);
  assert.equal(p.topic.title, 'я'.repeat(79));
});

test('темы только с текстом открываются как заметки, пустая папка, папка с фото и вложенные остаются папками', () => {
  const topic = (id: string, extra: Partial<Topic> = {}): Topic => ({
    id, ownerId:'a', groupIds:[], createdAt:'at', body:'# Маршрут\n- [x] Билеты', title:id, ...extra,
  });
  const topics = [
    topic('single', {groupIds:['g']}), topic('blank', {body:'  '}), topic('empty', {body:undefined}),
    topic('mixed'), topic('parent'), topic('child',{parentId:'parent'}), topic('archive',{archivedAt:'at'}),
    topic('hiddenParent'), topic('archChild',{parentId:'hiddenParent', archivedAt:'at'}),
    topic('single',{ownerId:'b'}), topic('parent',{ownerId:'c'}),
  ];
  const snapshot = {topics, ideas:[
    {...note,text:'',topicId:'mixed'}, {...note,ownerId:'b',topicId:'single'},
  ]};
  const original = JSON.stringify(snapshot);
  assert.deepEqual([...topicSheets(snapshot)].map(t => [t.ownerId,t.id]), [
    ['a','single'], ['a','child'], ['a','archive'], ['a','archChild'], ['c','parent'],
  ]);
  assert.deepEqual(noteDestinations(snapshot, 'a').map(t => t.id), ['blank','empty','mixed','parent','hiddenParent']);
  assert.equal(JSON.stringify(snapshot), original);
});
