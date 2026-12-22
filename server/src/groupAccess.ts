import { isDeepStrictEqual } from 'node:util';
import { HttpError } from './auth.js';
import type { Store, Task, Group } from './store/types.js';
import { ownerPart } from './visibility.js';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type GroupStore = Pick<Store, 'listItems' | 'comparePutItem' | 'getGroup' | 'comparePutGroup' | 'addMembership' | 'removeMembership' | 'listMemberships' | 'incrUpTo' | 'deleteCounter'>;

const changed = () => new HttpError(409, 'invite_changed', 'Данные изменились. Откройте приглашение ещё раз.');
const accessChanged = () => new HttpError(409, 'access_changed', 'Доступ изменился. Откройте настройки заново.');

async function ownTasks(s: GroupStore, userId: string): Promise<Task[]> {
  const items = await s.listItems(ownerPart(userId));
  return items.filter((i): i is Task => i.type === 'task' && i.createdBy === userId && !i.only);
}

/** Явная отметка дела для группы; undefined — действует режим группы. */
function ownMark(marks: Record<string, boolean> | undefined, id: string): boolean | undefined {
  return marks && Object.hasOwn(marks, id) ? marks[id] : undefined;
}

function currentMarks(tasks: Task[], groupId: string): Record<string, boolean> {
  const marks: [string, boolean][] = [];
  for (const t of tasks) {
    const mark = ownMark(t.share, groupId) ?? (t.home === groupId ? true : undefined);
    if (mark !== undefined) marks.push([t.id, mark]);
  }
  return Object.fromEntries(marks);
}

/** Дело с выбранной отметкой; null — менять нечего. */
function withMark(t: Task, groupId: string, choice: AccessChoice, updatedAt: string): Task | null {
  // Старый клиент считает домашнее дело видимым, поэтому запрет записываем явно.
  const mark = ownMark(choice.marks, t.id) ?? (choice.selectOnly && t.home === groupId ? false : undefined);
  if (mark === ownMark(t.share, groupId)) return null;
  const share = { ...t.share };
  if (mark === undefined) delete share[groupId];
  else share[groupId] = mark;
  return { ...t, share, updatedAt };
}

export async function previewAccess(s: GroupStore, g: Group, userId: string) {
  const marks = currentMarks(await ownTasks(s, userId), g.id);
  const member = g.memberIds.includes(userId);
  return {
    id: g.id,
    name: g.name,
    category: g.category,
    count: g.memberIds.length,
    member,
    selectOnly: member ? (g.selectOnly ?? []).includes(userId) : true,
    marks,
  };
}

/** Сохраняет настройки видимости участника; previous — снимок до редактирования. */
export async function editAccess(
  s: GroupStore, group: Group, userId: string, previous: AccessChoice, choice: AccessChoice,
): Promise<Group> {
  const lock = `admit:${group.id}:${userId}`;
  if ((await s.incrUpTo(lock, 1, 120)) === null) {
    throw new HttpError(409, 'access_busy', 'Доступ уже сохраняется. Повторите чуть позже.');
  }
  try {
    const current = await s.getGroup(group.id);
    if (!current || !current.memberIds.includes(userId)) {
      throw new HttpError(403, 'not_member', 'Вы не состоите в этой группе.');
    }
    const tasks = await ownTasks(s, userId);
    const wasSelectOnly = (current.selectOnly ?? []).includes(userId);
    const modeChanged = wasSelectOnly !== choice.selectOnly;
    const updatedAt = new Date().toISOString();
    const edits: { old: Task; next: Task }[] = [];
    for (const old of tasks) {
      const next = withMark(old, group.id, choice, updatedAt);
      if (next) edits.push({ old, next });
    }
    // Повтор уже применённого выбора.
    if (!modeChanged && edits.length === 0) return current;
    if (previous.selectOnly !== wasSelectOnly
      || !isDeepStrictEqual({ ...previous.marks }, currentMarks(tasks, group.id))) throw accessChanged();

    const others = (current.selectOnly ?? []).filter((id) => id !== userId);
    const nextGroup: Group = modeChanged
      ? { ...current, selectOnly: choice.selectOnly ? [...others, userId] : others }
      : current;

    // Отмечаем до записи: при сетевой ошибке она могла примениться. Явный отказ CAS отметку снимает.
    let groupWritten = false;
    const written: { old: Task; next: Task }[] = [];

    const writeGroup = async () => {
      groupWritten = modeChanged;
      let ok: boolean;
      try {
        ok = await s.comparePutGroup(nextGroup, current);
      } catch (e) {
        const saved = await s.getGroup(group.id).catch(() => null);
        if (!isDeepStrictEqual(saved, nextGroup)) throw e;
        ok = true;
      }
      if (!ok) {
        groupWritten = false;
        throw accessChanged();
      }
    };

    const rollback = async () => {
      // Открытый режим сужаем раньше, чем снимаем добавленные запреты.
      if (groupWritten && !choice.selectOnly) await s.comparePutGroup(current, nextGroup).catch(() => false);
      const now = await s.getGroup(group.id).catch(() => null);
      const nowSelectOnly = (now?.selectOnly ?? []).includes(userId);
      for (const { old, next } of written.reverse()) {
        // Без отметки дело было скрыто режимом; если режим уже не скрывает, запрет оставляем.
        if (wasSelectOnly && !nowSelectOnly && ownMark(old.share, group.id) === undefined) continue;
        await s.comparePutItem(old, next).catch(() => false);
      }
      if (!groupWritten || !choice.selectOnly) return;
      // Режим «Все» возвращаем, только если он не раскроет ничего нового.
      const before = new Map(tasks.map((t) => [t.id, ownMark(t.share, group.id)] as const));
      const safe = (await ownTasks(s, userId)).every((t) => ownMark(t.share, group.id) === false
        || (before.has(t.id) && before.get(t.id) !== false));
      if (safe) await s.comparePutGroup(current, nextGroup);
    };

    try {
      if (choice.selectOnly) await writeGroup();
      for (const edit of edits) {
        written.push(edit);
        if (!(await s.comparePutItem(edit.next, edit.old))) {
          written.pop();
          throw accessChanged();
        }
      }
      if (!choice.selectOnly) await writeGroup();
      return nextGroup;
    } catch (e) {
      await rollback().catch(() => {});
      throw e;
    }
  } finally {
    await s.deleteCounter(lock).catch(() => {});
  }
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
      const next = withMark(t, group.id, choice, updatedAt);
      if (!next) continue;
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
