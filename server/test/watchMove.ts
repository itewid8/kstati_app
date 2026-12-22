import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memory.js';
import { moveWatch, type MoveFilm } from '../src/watchMove.js';
import type { WatchItem } from '../src/store/index.js';

const now = '2026-12-22T10:00:00.000Z';
const userId = 'test-user';
const base = { id: 'movie-1', groupId: 'first', title: 'Премьера', kind: 'movie', genres: ['drama'], origin: null, year: 2024, watchedAt: null };
const watch = { ...base, groupId: 'second' };
const move = { moveId: 'test-move-1', base, watch };
const original: WatchItem = { ...base, type: 'watch', rating: 7.8, kpId: 1, createdAt: now, updatedAt: now, addedBy: userId };
const prepare: MoveFilm = async (old, fields) => ({ ...old, ...fields });
async function setup() {
  const db = new MemoryStore();
  for (const id of ['first', 'second']) {
    await db.putGroup({ id, name: id, category: 'family', inviteCode: id, ownerId: userId, adminIds: [], memberIds: [userId], createdAt: now });
  }
  await db.putItem(original);
  return db;
}
