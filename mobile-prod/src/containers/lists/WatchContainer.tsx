import { GroupGate } from '../account/OnboardingContainer';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useSelection } from '../common/useSelection';
import type { SelectAction } from '@/ui';
import { setWatched, watchStates } from './bulk';
import { emptyDraft } from '@/components/CardSheet';
import { FilterSheet, filterLabel, withField, type FilterKey } from '@/components/FilterSheet';
import { PERSONAL } from '@/lib/visibility';
import { historyRow, watchInView, kindsOf, queueRow, segmentOf, watchProps, type WatchSnapshot } from '@/adapters/lists/watch';
import { pinSections } from '@/adapters/lists/wishes';
import { usePin } from './WishesContainer';
import type { Snapshot } from '@/adapters/snapshot';
import { enrichWatch } from '@/lib/api';
import { useStore } from '@/lib/store';
import { syncNow } from '@/lib/sync';
import { emptyFilters, type ID } from '@/lib/types';
import { WatchScreen, type WatchFilter, type WatchSection } from '@/screens/lists/WatchScreen';
import { NO_ME, signedInOnly, useChrome, useClock, useInsets, usePersonColors, type StoreState } from '../common';
import { holdWatch } from '../quick/quickStore';

const FILTER_KEYS: readonly FilterKey[] = ['kind', 'genre', 'origin', 'fresh'];
/** Секциями управляет контейнер, сохранённое сворачивание здесь не нужно */
const NO_COLLAPSED: readonly string[] = [];

const resetFilters = () => useStore.getState().setWatchFilters(emptyFilters);
const removeFilter = (key: FilterKey, value: string) => {
  const st = useStore.getState();
  const cur: readonly string[] = st.watchFilters[key];
  st.setWatchFilters(withField(st.watchFilters, key, cur.filter((v) => v !== value)));
};

const changeFilter = (segment: WatchFilter) => {
  const st = useStore.getState();
  st.setWatchFilters({ ...st.watchFilters, kind: kindsOf(segment) });
};

const toggleWatched = (id: ID, watched: boolean) => {
  const st = useStore.getState();
  const item = st.watch.find((w) => w.id === id);
  if (item && !!item.watchedAt !== watched) st.toggleWatched(id);
};

/** Правка в старой карточке (и из быстрых действий — ИЗМЕНИТЬ) */
export const openItem = (id: ID) => {
  const st = useStore.getState();
  const w = st.watch.find((x) => x.id === id);
  // Без групп фильмы недоступны — не открываем карточку из быстрых действий
  if (!w || !st.groups.length) return;
  st.setCard({
    source: 'edit',
    editing: true,
    items: [{ key: w.id, id: w.id, type: 'watch', data: { title: w.title, kind: w.kind, genres: w.genres, origin: w.origin, year: w.year } }],
  });
};

/** Только то, что нужно «Смотреть» (и цветам людей): дела, хотелки и идеи экран не перерисовывают */
const pickWatch = (s: StoreState): WatchSnapshot & Pick<Snapshot, 'users'> => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  currentGroupId: s.currentGroupId,
  watch: s.watch,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

/**
 * Старые фильмы группы — дополнить рейтингом и описанием (сервер ищет в ПоискКино по 8 за раз).
 * Раз за запуск приложения на группу; что-то дополнилось — забрать с сервера
 */
const enriched = new Set<ID>();
async function enrichGroup(groupId: ID) {
  if (enriched.has(groupId)) return;
  enriched.add(groupId);
  for (let i = 0; i < 5; i++) {
    const r = await enrichWatch(groupId);
    if (!r) return enriched.delete(groupId);
    if (r.updated) void syncNow();
    if (!r.updated || !r.left) return;
  }
}

/** Новая запись; при единственном фильтре вида — сразу этого вида */
const addItem = () => {
  const st = useStore.getState();
  const draft = emptyDraft('watch');
  const kinds = st.watchFilters.kind;
  const kind = kinds.length === 1 ? kinds[0] : undefined;
  const item = kind && draft.type === 'watch' ? { ...draft, data: { ...draft.data, kind } } : draft;
  st.setCard({ source: 'manual', items: [item], editing: true });
};

/** C-Watch: «Смотреть» текущей группы; все фильтры — в общем окне FilterSheet */
export const WatchContainer = signedInOnly(function Watch() {
  const s = useStore(useShallow(pickWatch));
  const { today } = useClock();
  const insets = useInsets();
  const { groupLabel, onPickGroup, onOpenFeed, onOpenSettings, onNavigate, onRec } = useChrome('watch');
  const filters = useStore((st) => st.watchFilters);
  const colors = usePersonColors(s);
  const data = useMemo(() => watchProps(s, colors, { today }, { filters, collapsed: NO_COLLAPSED }), [s, colors, today, filters]);
  const year = Number(today.slice(0, 4));
  const groupItems = useMemo(() => watchInView(s), [s]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Секции независимы. Новая группа — снова только очередь; новый фильтр открывает непустой раздел, если иначе ничего не видно
  const group = s.currentGroupId;
  const filterKey = JSON.stringify(filters);
  const listKey = `${group}|${filterKey}`;
  const [section, setSection] = useState({ queue: true, history: false, group, filterKey });
  let queueOpen = section.queue;
  let historyOpen = section.history;
  if (section.group !== group || section.filterKey !== filterKey) {
    if (section.group !== group) {
      queueOpen = true;
      historyOpen = false;
    }
    if (section.filterKey !== filterKey) {
      const visible = (queueOpen ? data.queue.length : 0) + (historyOpen ? data.watched.length : 0);
      if (!visible) {
        if (data.queue.length) queueOpen = true;
        else if (data.watched.length) historyOpen = true;
      }
    }
    setSection({ queue: queueOpen, history: historyOpen, group, filterKey });
  }
  const onToggleSection = useCallback(
    (next: WatchSection) =>
      setSection((v) => (next === 'watched' ? { ...v, history: !v.history } : { ...v, queue: !v.queue })),
    [],
  );
  useEffect(() => {
    if (s.currentGroupId && s.currentGroupId !== PERSONAL) void enrichGroup(s.currentGroupId);
  }, [s.currentGroupId]);

  const onOpenFilters = useCallback(() => setFiltersOpen(true), []);
  const onCloseFilters = useCallback(() => setFiltersOpen(false), []);
  // Отметки не двигают строки до переключения секции, смены пользователя, группы или фильтров
  const pin = usePin(`${s.me.id}|${listKey}`, data.queue, data.watched, historyOpen, true, queueOpen);
  const layout = useMemo(() => {
    const find = (id: ID) => s.watch.find((w) => w.id === id);
    return pinSections(
      data.queue,
      data.watched,
      pin,
      (id) => {
        const w = find(id);
        return w && queueRow(w, colors);
      },
      (id) => {
        const w = find(id);
        return w && historyRow(w);
      },
    );
  }, [data.queue, data.watched, pin, s.watch, colors]);
  // Выбор и «все» — только по видимым строкам
  const pickable = useMemo(
    () => [...(queueOpen ? layout.top.map((q) => q.id) : []), ...(historyOpen ? layout.bottom.map((w) => w.id) : [])],
    [queueOpen, historyOpen, layout],
  );
  const sel = useSelection(pickable);
  const { cancel } = sel;
  useEffect(() => {
    cancel();
  }, [listKey, queueOpen, historyOpen, cancel]);
  const selected = sel.selected;
  const picked = selected ?? [];
  const deleteSelected = () => {
    if (picked.length) useStore.getState().deleteWatchMany(picked);
    sel.cancel();
  };
  const ws = watchStates(picked);
  const selectActions: SelectAction[] = [
    // Смешанный выбор — нужны оба действия; без выбора — действия открытых разделов
    ...(ws.queue.length || (!ws.watched.length && queueOpen)
      ? [{ label: 'Посмотрели', n: ws.queue.length, onPress: () => (setWatched(ws.queue, true), sel.cancel()) }]
      : []),
    ...(ws.watched.length || (!ws.queue.length && historyOpen)
      ? [{ label: 'В очередь', n: ws.watched.length, onPress: () => (setWatched(ws.watched, false), sel.cancel()) }]
      : []),
    { label: 'Удалить', n: picked.length, danger: true, onPress: deleteSelected },
  ];
  const setFilters = useStore((st) => st.setWatchFilters);
  // Вид, уже показанный быстрым сегментом, тегом не повторяем
  const filterTags = useMemo(
    () =>
      FILTER_KEYS.filter((k) => k !== 'kind' || segmentOf(filters.kind) === 'all').flatMap((k) => {
        const values: readonly string[] = filters[k];
        return values.map((v) => ({ key: `${k}:${v}`, label: filterLabel(k, v, year), onPress: () => removeFilter(k, v) }));
      }),
    [filters, year],
  );

  if (!s.groups.length) return <GroupGate tab="watch" />;

  return (
    <View style={styles.screen}>
      <WatchScreen
        {...data}
        groupLabel={groupLabel}
        insets={insets}
        queue={layout.top}
        watched={layout.bottom}
        queueCount={data.queue.length}
        watchedCount={data.watched.length}
        queueOpen={queueOpen}
        watchedOpen={historyOpen}
        filterTags={filterTags}
        onResetFilters={resetFilters}
        listKey={listKey}
        onPickGroup={onPickGroup}
        onChangeFilter={changeFilter}
        onOpenFilters={onOpenFilters}
        onToggleWatched={toggleWatched}
        onOpenItem={holdWatch}
        onLongPressItem={sel.start}
        onToggleSection={onToggleSection}
        onAdd={addItem}
        onOpenFeed={onOpenFeed}
        onOpenSettings={onOpenSettings}
        onNavigate={onNavigate}
        onRec={onRec}
        selected={selected}
        allSelected={sel.allSelected}
        onToggleSelect={sel.toggle}
        onSelectAll={sel.selectAll}
        onCancelSelect={sel.cancel}
        onDeleteSelected={deleteSelected}
        selectActions={selectActions}
      />
      <FilterSheet visible={filtersOpen} filters={filters} items={groupItems} year={year} onApply={setFilters} onClose={onCloseFilters} />
    </View>
  );
});

const styles = StyleSheet.create({ screen: { flex: 1 } });
