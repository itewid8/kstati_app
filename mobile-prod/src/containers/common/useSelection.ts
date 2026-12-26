/**
 * Режим выбора на любом экране списка: null — выбора нет; удержание строки — start(id), она сразу выбрана;
 * [] — всё снято, но режим остаётся. selectAll — все доступные (pickable), второй раз — снять; группа (день,
 * раздел) — toggleMany. «Отмена» и «Назад» Android выходят из выбора.
 * Ставшее недоступным выпадает из выбора; смена resetKey или пустой набор доступного завершают режим.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import type { ID } from '@/lib/types';

export type Selection = {
  selected: ID[] | null;
  /** Тип выбранного (kindOf первого id); помнится и после снятия всех, до выхода из режима */
  kind: string | null;
  start: (id: ID) => void;
  cancel: () => void;
  toggle: (id: ID) => void;
  toggleMany: (ids: readonly ID[]) => void;
  selectAll: () => void;
  allSelected: boolean;
};

export type SelectionOptions = {
  /** Какой список показан: сменился — выбор отменяется */
  resetKey?: string;
  /** Тип строки, если разные типы нельзя выбирать вместе */
  kindOf?: (id: ID) => string;
};

type State = { ids: ID[]; kind: string | null; key: string | undefined };

export function useSelection(pickable: readonly ID[], { resetKey, kindOf }: SelectionOptions = {}): Selection {
  const [state, setState] = useState<State | null>(null);
  const can = useMemo(() => new Set(pickable), [pickable]);
  const kindFor = useCallback((id: ID): string | null => (kindOf ? kindOf(id) : null), [kindOf]);
  const stateKind = state ? state.kind : null;
  const available = useMemo(() => pickable.filter((id) => kindFor(id) === stateKind), [pickable, kindFor, stateKind]);

  // Правка состояния прямо в рендере: устаревший выбор не попадает на экран ни на кадр.
  // Сходится за один проход: после правки оба условия ложны.
  let current = state;
  if (state) {
    if (state.key !== resetKey || !available.length) current = null;
    else if (state.ids.some((id) => !can.has(id))) current = { ...state, ids: state.ids.filter((id) => can.has(id)) };
    if (current !== state) setState(current);
  }
  const selected = current ? current.ids : null;

  const start = useCallback(
    (id: ID) => {
      if (!can.has(id)) return;
      const kind = kindFor(id);
      setState((cur) => {
        if (!cur) return { ids: [id], kind, key: resetKey };
        // Удержание уже в режиме выбора не сбрасывает выбранное
        return cur.kind !== kind || cur.ids.includes(id) ? cur : { ...cur, ids: [...cur.ids, id] };
      });
    },
    [can, kindFor, resetKey],
  );
  const cancel = useCallback(() => setState(null), []);
  const toggle = useCallback(
    (id: ID) => {
      if (!can.has(id)) return;
      const kind = kindFor(id);
      setState((cur) => {
        if (!cur || cur.kind !== kind) return cur;
        return { ...cur, ids: cur.ids.includes(id) ? cur.ids.filter((x) => x !== id) : [...cur.ids, id] };
      });
    },
    [can, kindFor],
  );
  const toggleMany = useCallback(
    (ids: readonly ID[]) => {
      const allowed = ids.filter((id) => can.has(id));
      const first = allowed[0];
      if (first === undefined) return;
      setState((cur) => {
        const base: State = cur ?? { ids: [], kind: kindFor(first), key: resetKey };
        const list = allowed.filter((id) => kindFor(id) === base.kind);
        if (!list.length) return cur;
        const set = new Set(base.ids);
        const all = list.every((id) => set.has(id));
        list.forEach((id) => (all ? set.delete(id) : set.add(id)));
        return { ...base, ids: [...set] };
      });
    },
    [can, kindFor, resetKey],
  );
  const allSelected = useMemo(() => {
    if (!selected || !available.length) return false;
    const set = new Set(selected);
    return available.every((id) => set.has(id));
  }, [selected, available]);
  const selectAll = useCallback(() => {
    setState((cur) => {
      if (!cur) return cur;
      const all = pickable.filter((id) => kindFor(id) === cur.kind);
      const set = new Set(cur.ids);
      return { ...cur, ids: all.every((id) => set.has(id)) ? [] : all };
    });
  }, [pickable, kindFor]);
  const active = selected !== null;
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, [active, cancel]);
  return { selected, kind: current ? current.kind : null, start, cancel, toggle, toggleMany, selectAll, allSelected };
}
