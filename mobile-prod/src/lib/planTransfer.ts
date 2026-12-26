import type { Group, ID, Task } from './types';
import { canEditTask } from './visibility';
import { syncParent } from './edits';

export type PlanTransfer = { mode: 'pickPlan' | 'pickTask'; id: ID };
export type TransferData = { tasks: readonly Task[]; groups: readonly Group[]; meId: ID };

// Id всех дел, у которых есть шаги. Один проход, чтобы отбор оставался линейным.
function parentIds(tasks: readonly Task[]): Set<ID> {
  const ids = new Set<ID>();
  for (const t of tasks) if (t.parentId) ids.add(t.parentId);
  return ids;
}

function isStandalone(t: Task): boolean {
  return !t.parentId && !t.repeat && !t.occ;
}

// Общая проверка пары для выбора и для самого переноса.
function canTransfer(data: TransferData, parents: ReadonlySet<ID>, task: Task, plan: Task): boolean {
  return (
    task.id !== plan.id &&
    isStandalone(task) &&
    isStandalone(plan) &&
    !parents.has(task.id) &&
    // Сервер ищет план по владельцу, поэтому автор должен совпадать.
    !!task.createdBy &&
    task.createdBy === plan.createdBy &&
    canEditTask(task, data.groups, data.meId) &&
    canEditTask(plan, data.groups, data.meId)
  );
}

// Подходящие назначения (pickPlan) либо самостоятельные дела (pickTask).
export function transferOptions(data: TransferData, request: PlanTransfer): Task[] {
  const anchor = data.tasks.find((t) => t.id === request.id);
  if (!anchor) return [];
  const parents = parentIds(data.tasks);

  if (request.mode === 'pickTask') {
    return data.tasks.filter((t) => canTransfer(data, parents, t, anchor));
  }

  const plans: Task[] = [];
  const singles: Task[] = [];
  for (const t of data.tasks) {
    if (!canTransfer(data, parents, anchor, t)) continue;
    (parents.has(t.id) ? plans : singles).push(t);
  }
  return [...plans, ...singles];
}

// Перепроверить пару в свежих данных. Вернуть новый список либо null.
export function transferTask(data: TransferData, taskId: ID, planId: ID): Task[] | null {
  const task = data.tasks.find((t) => t.id === taskId);
  const plan = data.tasks.find((t) => t.id === planId);
  if (!task || !plan) return null;
  if (!canTransfer(data, parentIds(data.tasks), task, plan)) return null;

  const next = data.tasks.map((t) => (t.id === taskId ? { ...t, parentId: planId } : t));
  return syncParent(next, planId);
}
