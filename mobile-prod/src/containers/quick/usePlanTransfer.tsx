import { useCallback, useEffect, useMemo, useState } from 'react';
import { transferOptions, transferTask, type PlanTransfer } from '@/lib/planTransfer';
import { useStore } from '@/lib/store';
import type { ID, Task } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';
import { withUndo } from './actions';
import { PlanTransferSheet } from './PlanTransferSheet';

type Request = PlanTransfer & {
  owner: ID;
  meId: ID;
  onCreate: () => void;
  onMoved?: (planId: ID) => void;
};

function currentSource(request: Request, state: ReturnType<typeof useStore.getState>) {
  const task = state.tasks.find((t) => t.id === request.id);
  if (!task || state.me?.id !== request.meId || task.createdBy !== request.owner ||
      task.repeat || task.occ || task.parentId || !canEditTask(task, state.groups, request.meId)) return;
  if (request.mode === 'pickPlan' && state.tasks.some((t) => t.parentId === task.id)) return;
  return task;
}

const unavailable = () => useStore.getState().notice('Дело или план изменились. Откройте их заново.');

function Picker({ request, close }: { request: Request; close: () => void }) {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const source = useStore((s) => currentSource(request, s));
  const options = useMemo(() => transferOptions({ tasks, groups, meId: request.meId }, request), [tasks, groups, request]);
  useEffect(() => {
    if (!source) close();
  }, [source, close]);
  if (!source) return null;

  const move = (choice: Task) => {
    const st = useStore.getState();
    close();
    const anchor = currentSource(request, st);
    if (!anchor) return unavailable();
    const [task, plan] = request.mode === 'pickPlan' ? [anchor, choice] : [choice, anchor];
    // Повторно проверяем права и состав плана после синхронизации, пока открыт выбор.
    const next = transferTask({ tasks: st.tasks, groups: st.groups, meId: request.meId }, task.id, plan.id);
    if (!next) return unavailable();
    withUndo(`Перенесено в «${plan.title}»`, () => useStore.setState({ tasks: next }));
    request.onMoved?.(plan.id);
  };
  const create = () => {
    close();
    if (!currentSource(request, useStore.getState())) return unavailable();
    request.onCreate();
  };
  return <PlanTransferSheet mode={request.mode} source={source} options={options} onMove={move} onCreate={create} onClose={close} />;
}

export function usePlanTransfer() {
  const [request, setRequest] = useState<Request | null>(null);
  const close = useCallback(() => setRequest(null), []);
  const choose = useCallback((mode: PlanTransfer['mode'], id: ID, onCreate: Request['onCreate'], onMoved?: Request['onMoved']) => {
    const st = useStore.getState();
    const task = st.tasks.find((t) => t.id === id);
    if (!task || !st.me) return unavailable();
    const next = { mode, id, owner: task.createdBy, meId: st.me.id, onCreate, onMoved };
    if (!currentSource(next, st)) return unavailable();
    setRequest(next);
  }, []);
  return { choose, transferSheet: request ? <Picker request={request} close={close} /> : null };
}
