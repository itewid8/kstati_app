import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { openConfirm } from '@/components/ActionMenu';
import { useStore } from '@/lib/store';
import { TRASH_LABEL, canRestore, daysLeft, trashKey, trashTitle, type TrashKind } from '@/lib/trash';
import { MONTHS_SHORT } from '@/screens/calendar/format';
import { TrashScreen, type TrashDay } from '@/screens/account/TrashScreen';
import { useInsets } from '../common';

const back = () => (router.canGoBack() ? router.back() : router.replace('/settings/app'));
const FILTERS: { key: 'all' | TrashKind | 'notes'; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'task', label: 'Дела' },
  { key: 'wish', label: 'Хочу' },
  { key: 'watch', label: 'Смотреть' },
  { key: 'notes', label: 'Заметки' },
];
type FilterKey = (typeof FILTERS)[number]['key'];
const inFilter = (e: { kind: TrashKind }, f: FilterKey) => f === 'all' || (f === 'notes' ? e.kind === 'topic' || e.kind === 'idea' : e.kind === f);
const pad = (n: number) => String(n).padStart(2, '0');
const word = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'Запись' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'Записи' : 'Записей');

/** Недавно удалённые: вернуть или удалить навсегда — всё или выбранное */
export function TrashContainer() {
  const insets = useInsets();
  const trash = useStore((s) => s.trash);
  const meId = useStore((s) => s.me?.id);
  const groups = useStore((s) => s.groups);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // у фильтра не осталось записей (вернули последнюю) — назад на «ВСЕ», иначе пустой экран без фишек
  const active: FilterKey = trash.some((e) => inFilter(e, filter)) ? filter : 'all';
  useEffect(() => {
    if (active !== filter) setFilter('all');
  }, [active, filter]);
  const allowed = useCallback((e: (typeof trash)[number]) => canRestore(e, meId, groups), [meId, groups]);
  const titleOf = useCallback((e: (typeof trash)[number]) => (allowed(e) ? trashTitle(e) : 'Запись недоступна'), [allowed]);

  const shown = useMemo(() => trash.filter((e) => inFilter(e, active)), [trash, active]);
  const keys = useMemo(() => shown.map(trashKey), [shown]);
  const chosen = keys.filter((k) => selected.has(k));
  // есть выбор — действуем только по нему, даже если он опустел; пропавшие ключи убираем, чтобы подпись кнопок была честной
  const picking = selected.size > 0;
  useEffect(() => {
    setSelected((cur) => {
      const live = new Set(keys);
      const next = [...cur].filter((k) => live.has(k));
      return next.length === cur.size ? cur : new Set(next);
    });
  }, [keys]);

  const days = useMemo<TrashDay[]>(() => {
    const today = new Date();
    const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const yest = new Date(today.getTime() - 86_400_000);
    const map = new Map<string, TrashDay & { rows: TrashDay['rows'][number][] }>();
    for (const e of shown) {
      const d = new Date(e.deletedAt);
      const k = dayKey(d);
      const title = k === dayKey(today) ? 'Сегодня' : k === dayKey(yest) ? 'Вчера' : `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
      if (!map.has(k)) map.set(k, { key: k, title, rows: [] });
      const left = daysLeft(e);
      map.get(k)!.rows.push({
        key: trashKey(e),
        type: TRASH_LABEL[e.kind],
        title: titleOf(e),
        meta: `${pad(d.getHours())}:${pad(d.getMinutes())} · ${left ? `Осталось ${left} дн.` : 'Удалится сегодня'}${allowed(e) ? '' : ' · нет доступа'}`,
        checked: selected.has(trashKey(e)),
      });
    }
    return [...map.values()];
  }, [shown, selected, allowed, titleOf]);

  const toggle = useCallback((ks: readonly string[]) => {
    setSelected((cur) => {
      const next = new Set(cur);
      const all = ks.every((k) => next.has(k));
      ks.forEach((k) => (all ? next.delete(k) : next.add(k)));
      return next;
    });
  }, []);

  const target = picking ? chosen : keys;
  const targetSet = new Set(target);
  const targetEntries = shown.filter((e) => targetSet.has(trashKey(e)));
  const restoreKeys = targetEntries.filter((e) => allowed(e)).map(trashKey);
  const onRestore = () => {
    if (!restoreKeys.length) return;
    const n = useStore.getState().restoreTrash(restoreKeys);
    useStore.getState().notice(`Возвращено: ${n}`);
    setSelected(new Set());
  };
  const onPurge = () => {
    const n = targetEntries.length;
    if (!n) return;
    const snap = new Map(targetEntries.map((e) => [trashKey(e), { batch: e.batch, deletedAt: e.deletedAt }] as const));
    const names = targetEntries.slice(0, 3).map((e) => `«${titleOf(e)}»`).join(', ');
    const rest = n > 3 ? ` и ещё ${n - 3}` : '';
    openConfirm({
      title: `Удалить навсегда ${n} ${word(n).toLowerCase()}: ${names}${rest}? Вернуть будет нельзя`,
      action: 'Удалить навсегда',
      onConfirm: () => {
        // только те же удаления (тот же batch и deletedAt): вернули и удалили заново, пока открыт диалог, — не трогаем
        const same = useStore
          .getState()
          .trash.filter((e) => {
            const s = snap.get(trashKey(e));
            return !!s && s.batch === e.batch && s.deletedAt === e.deletedAt;
          })
          .map(trashKey);
        if (same.length) useStore.getState().purgeTrash(same);
        setSelected(new Set());
      },
    });
  };

  return (
    <TrashScreen
      filters={FILTERS.filter((f) => f.key === 'all' || trash.some((e) => inFilter(e, f.key))).map((f) => ({ ...f, on: f.key === active }))}
      days={days}
      total={shown.length}
      selected={chosen.length}
      restorable={restoreKeys.length}
      allSelected={!!keys.length && chosen.length === keys.length}
      insets={insets}
      onBack={back}
      onFilter={(k) => {
        setFilter(k as typeof filter);
        setSelected(new Set());
      }}
      onToggleRow={(k) => toggle([k])}
      onToggleDay={(k) => {
        const d = days.find((x) => x.key === k);
        if (d) toggle(d.rows.map((r) => r.key));
      }}
      onSelectAll={() => setSelected(chosen.length === keys.length ? new Set() : new Set(keys))}
      onRestore={onRestore}
      onPurge={onPurge}
    />
  );
}
