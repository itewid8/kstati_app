import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Activity } from './types';

const at = '2026-12-20T09:00:00.000Z';
const event = (id: string, scope: string, actor = 'other'): Activity => ({
  id, scope, actor, at, kind: 'task.add', groupId: scope, title: 'Проверка', itemId: 't1',
});
