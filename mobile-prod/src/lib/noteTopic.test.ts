import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTopicRoot, makeNoteTopic } from './noteTopic';
import type { Idea } from './types';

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
