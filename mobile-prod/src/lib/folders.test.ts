import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeFolders, compareFolderItems, type FolderChange } from './folders';
import { noteTopicBlock } from './noteTopic';
import { removedEntries, restore, trashKey } from './trash';
import type { Topic, Idea } from './types';

const now = '2026-12-26T12:00:00Z';
const original = { ownerId:'me', createdAt:'2023-01-01T10:00:00Z' };
const folder: Topic = { ...original, id:'a', title:'Старые записи', body:'**Мой текст**', groupIds:['g'] };
const promoted: Topic = { ...original, id:'nt-n-x', title:'Планы', groupIds:[] };
const main: Idea = { ...original, id:'n', topicId:promoted.id, text:'# Заголовок\n- [ ] план', photos:['photo'], updatedAt:original.createdAt };
const inside: Idea = { ...main, id:'i', topicId:'a' };
const loose: Idea = { ...main, id:'l', topicId:null };
const old = { topics:[folder, promoted], ideas:[main, inside, loose] };
const nested = { ...old, topics:[folder, {...promoted,parentId:'a'}] };
function run(state: {topics:Topic[];ideas:Idea[]}, change:FolderChange) {
  let seq = 0;
  return changeFolders(state,'me',change,()=> 'new' + ++seq,now);
}

test('прежняя тема с текстом, основная заметка и фотографии сохраняются при переносе дерева', () => {
  const moved = run(old, {kind:'move', ids:['a','l'],to:promoted.id});
  assert.deepEqual(moved.topics[0], {...folder,parentId:promoted.id,updatedAt:now,sortOrder:null});
  assert.equal(moved.ideas[0],main);
  assert.equal(moved.ideas[1],inside);
  assert.equal(moved.ideas[2]?.topicId,promoted.id);
  const back = run(moved, {kind:'move',ids:['a','l'],to:null});
  assert.equal(back.topics[0]?.parentId,null);
  assert.equal(back.ideas[2]?.topicId,null);
  assert.equal(back.ideas[1],inside);
  assert.equal(old.ideas[2]?.topicId,null);
});

test('изменение структуры не допускает циклов, потери подпапки и перезаписи одноимённой папки', () => {
  for (const to of ['a',promoted.id]) assert.throws(()=>run(nested,{kind:'move',ids:['a'],to}));
  assert.throws(()=>run(nested,{kind:'move',ids:['a'],to:null}));
  assert.throws(()=>run(nested,{kind:'create',title:folder.title,to:null}));
  const made = run(old,{kind:'create',title:'Новая',to:promoted.id});
  assert.match(noteTopicBlock(made,'me','n')!,/вложенные/);
  assert.equal(run(made,{kind:'rename',id:made.id!,title:'  Другая '}).topics[2]?.title,'Другая');
});

test('копируется всё дерево один раз, без прав оригинала, с отдельными id и фотографиями', () => {
  const copy = run(nested,{kind:'copy',ids:['a',promoted.id,'i'],to:null});
  assert.equal(copy.topics.length,4);
  assert.equal(copy.ideas.length,5);
  assert.equal(copy.topics[2]?.title,folder.title+' (2)');
  assert.equal(copy.topics[2]?.body,folder.body);
  assert.deepEqual(copy.topics[2]?.groupIds,[]);
  assert.equal(copy.topics[3]?.parentId,copy.id);
  const note = copy.ideas.find(i => i.topicId === copy.topics[3]?.id)!;
  assert.notEqual(note.id,main.id);
  assert.deepEqual(note.photos,main.photos);
  assert.notEqual(note.photos,main.photos);
});

test('ручной порядок и архив не меняют родство папок и содержимое заметок', () => {
  const sorted = run(old,{kind:'move',ids:[promoted.id],before:'a',to:null});
  assert.equal([...sorted.topics].sort(compareFolderItems)[0]?.id,promoted.id);
  const archived = run(nested,{kind:'archive',ids:['a'],archived:true});
  assert.equal(archived.topics[0]?.archivedAt,now);
  assert.equal(archived.topics[1],nested.topics[1]);
  assert.equal(archived.ideas,nested.ideas);
  assert.equal(run(archived,{kind:'archive',ids:['a'],archived:false}).topics[0]?.archivedAt,null);
});

test('удаление и восстановление дерева при совпадении id с чужими записями', () => {
  const theirs = {...folder,ownerId:'other'};
  const otherNote = {...inside,ownerId:'other'};
  const state = {topics:[theirs,...nested.topics],ideas:[otherNote,...nested.ideas]};
  const deleted = run(state,{kind:'delete',ids:['a']});
  assert.deepEqual(deleted.topics,[theirs]);
  assert.deepEqual(deleted.ideas,[otherNote,loose]);
  const lists = {...deleted,tasks:[],watch:[],wishes:[]};
  const trash = removedEntries(state,lists,now,'batch');
  assert.equal(trash.length,4);
  const restored = restore(lists,trash,new Set([trashKey(trash.find(e=>e.item.id==='a')!)]));
  assert.equal(restored.count,4);
  assert.deepEqual(restored.lists.topics,state.topics);
  assert.ok(restored.lists.ideas.includes(main) && restored.lists.ideas.includes(inside));
  const child = restore(lists,trash,new Set([trashKey(trash.find(e=>e.item.id===promoted.id)!)]));
  assert.equal(child.lists.topics[1]?.parentId,null);
  assert.equal(child.count,2);
});

test('общий порядок заметок и папок сохраняется при переносе и копировании между типами', () => {
  const foreign = { ...folder, id:'foreign', ownerId:'other', sortOrder:1 };
  const rootIds = (s: {topics:Topic[];ideas:Idea[]}) =>
    [...s.topics.filter(t=>t.ownerId==='me' && !t.parentId), ...s.ideas.filter(i=>!i.topicId)]
      .sort(compareFolderItems).map(x=>x.id);
  const mixed = run({...old, topics:[...old.topics,foreign]}, {kind:'move',ids:['l'],after:'a',to:null});
  assert.deepEqual(rootIds(mixed), ['a','l',promoted.id]);
  assert.equal(mixed.topics[2],foreign);
  assert.equal(mixed.ideas[1],inside);
  const reordered = run(mixed,{kind:'move',ids:[promoted.id,'a'],after:'l',to:null});
  assert.deepEqual(rootIds(reordered), ['l',promoted.id,'a']);
  const copy = run(reordered,{kind:'copy',ids:['a'],before:'l',to:null});
  assert.deepEqual(rootIds(copy), [copy.id,'l',promoted.id,'a']);
  assert.equal(copy.ideas.find(x=>x.topicId===copy.id)?.text,inside.text);
});
