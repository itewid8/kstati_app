import { isDeepStrictEqual } from 'node:util';
import { HttpError } from './auth.js';
import type { Store, Task, Group } from './store/types.js';
import { ownerPart } from './visibility.js';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type GroupStore = Pick<Store, 'listItems' | 'comparePutItem' | 'getGroup' | 'comparePutGroup' | 'addMembership' | 'removeMembership' | 'listMemberships' | 'incrUpTo' | 'deleteCounter'>;

const changed = () => new HttpError(409, 'invite_changed', 'Данные изменились. Откройте приглашение ещё раз.');

async function ownTasks(s: GroupStore, userId: string): Promise<Task[]> {
  const items = await s.listItems(ownerPart(userId));
  return items.filter((i): i is Task => i.type === 'task' && i.createdBy === userId && !i.only);
}

/** Явная отметка дела для группы; undefined — действует режим группы. */
function ownMark(marks: Record<string, boolean> | undefined, id: string): boolean | undefined {
  return marks && Object.hasOwn(marks, id) ? marks[id] : undefined;
}

export async function previewAccess(s: GroupStore, g: Group, userId: string) {
  const marks: [string, boolean][] = [];
  for (const t of await ownTasks(s, userId)) {
    const mark = ownMark(t.share, g.id) ?? (t.home === g.id ? true : undefined);
    if (mark !== undefined) marks.push([t.id, mark]);
  }
  const member = g.memberIds.includes(userId);
  return {
    id: g.id,
    name: g.name,
    category: g.category,
    count: g.memberIds.length,
    member,
    selectOnly: member ? (g.selectOnly ?? []).includes(userId) : true,
    marks: Object.fromEntries(marks) as Record<string, boolean>,
  };
}

export async function admit(
  s: GroupStore, group: Group, userId: string, choice: AccessChoice, creating: boolean,
): Promise<Group> {
  const lock = `admit:${group.id}:${userId}`;
  if ((await s.incrUpTo(lock, 1, 120)) === null) {
    throw new HttpError(409, 'join_busy', 'Вступление уже выполняется. Повторите чуть позже.');
  }
  const undo: (() => Promise<unknown>)[] = [];
  try {
    const current = await s.getGroup(group.id);
    if (current?.memberIds.includes(userId)) return current;
    if (!isDeepStrictEqual(current, creating ? null : group)) throw changed();

    const updatedAt = new Date().toISOString();
    for (const t of await ownTasks(s, userId)) {
      // Старый клиент считает домашнее дело видимым, поэтому запрет записываем явно.
      const mark = ownMark(choice.marks, t.id) ?? (choice.selectOnly && t.home === group.id ? false : undefined);
      if (mark === ownMark(t.share, group.id)) continue;
      const share = { ...t.share };
      if (mark === undefined) delete share[group.id];
      else share[group.id] = mark;
      const next: Task = { ...t, share, updatedAt };
      // Откат регистрируем до записи: при сетевой ошибке она могла примениться.
      undo.push(() => s.comparePutItem(t, next));
      if (!(await s.comparePutItem(next, t))) throw changed();
    }

    if (!(await s.listMemberships(userId)).includes(group.id)) {
      undo.push(() => s.removeMembership(userId, group.id));
      await s.addMembership(userId, group.id);
    }

    const base = current ?? group;
    const others = (ids: string[] = []) => ids.filter((id) => id !== userId);
    const next: Group = {
      ...base,
      memberIds: [...others(base.memberIds), userId],
      selectOnly: [...others(base.selectOnly), ...(choice.selectOnly ? [userId] : [])],
    };
    let ok: boolean;
    try {
      ok = await s.comparePutGroup(next, current);
    } catch (e) {
      let saved: Group | null;
      try {
        saved = await s.getGroup(group.id);
      } catch {
        // Исход неизвестен: откат мог бы сломать уже состоявшееся вступление.
        undo.length = 0;
        throw e;
      }
      if (saved?.memberIds.includes(userId)) return saved;
      throw e;
    }
    if (!ok) throw changed();
    return next;
  } catch (e) {
    for (const step of undo.reverse()) await step().catch(() => {});
    throw e;
  } finally {
    await s.deleteCounter(lock).catch(() => {});
  }
}
