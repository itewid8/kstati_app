import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ALL_IDEAS, IDEAS_SECTIONS, ideasProps, type IdeasSnapshot } from '@/adapters/lists/ideas';
import { plural } from '@/adapters/common/ru';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { deleteTopicsAsk } from '@/lib/ideas';
import type { SelectAction } from '@/ui';
import { useSelection } from '../common/useSelection';
import { archiveTopicsMany, moveIdeasMany, copyIdeasMany } from './bulk';
import { preloadNote } from './noteLoader';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { IdeasScreen, type IdeasSection } from '@/screens/lists/IdeasScreen';
import { NEW_NOTE, NO_ME, nav, signedInOnly, useChrome, useClock, useInsets, usePersonColors, type StoreState } from '../common';

/** В архив и обратно — только свои темы; чужие и «Без темы» — без действия */
function toggleArchive(id: ID, archived: boolean) {
  const st = useStore.getState();
  const topic = st.topics.find((t) => t.id === id);
  if (topic && topic.ownerId === st.me?.id) st.archiveTopic(id, archived);
}

const openNote = (id: ID) => router.push(nav.note(id));
const openTopic = (id: ID) => router.push(nav.topic(id));
/** Новая тема — сразу экран темы: пишется название и текст, тема появляется с первым словом */
const newTopic = () => router.push(nav.topic(NEW_NOTE));
const toggleSection = (section: IdeasSection) => useStore.getState().toggleSection(IDEAS_SECTIONS[section]);

/** Только то, что нужно блокноту (и цветам людей): дела, хотелки и «Смотреть» экран не перерисовывают */
const pickIdeas = (s: StoreState): IdeasSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  topics: s.topics,
  ideas: s.ideas,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

/** C-Ideas: блокнот тем; вкладка человека — состояние экрана */
export const IdeasContainer = signedInOnly(function Ideas() {
  const s = useStore(useShallow(pickIdeas));
  const groupId = useStore((state) => state.currentGroupId);
  const { today } = useClock();
  const insets = useInsets();
  const { groupLabel, onPickGroup, onOpenFeed, onOpenSettings, onNavigate, onRec } = useChrome('ideas');
  const collapsed = useStore((st) => st.collapsedSections);
  const [personId, setPersonId] = useState<ID>(ALL_IDEAS);
  const colors = usePersonColors(s);
  const canPick = useCallback((id: ID) => {
    const st = useStore.getState();
    return st.topics.some((t) => t.id === id && t.ownerId === st.me?.id)
      || st.ideas.some(i => i.id === id && i.ownerId === st.me?.id && !i.topicId);
  }, []);
  const data = useMemo(() => ideasProps(s, colors, { today }, { personId, collapsed, groupId }), [s, colors, today, personId, collapsed, groupId]);
  // Только видимое: свёрнутые разделы и чужие записи не выбираются
  const pickable = useMemo(
    () =>
      [
        ...(data.topicsOpen ? data.topics.filter((t) => !t.readOnly).map((t) => t.id) : []),
        ...(data.archiveOpen ? data.archive.filter((a) => !a.readOnly).map((a) => a.id) : []),
      ].filter(canPick),
    [data, canPick],
  );
  // У заметок и тем разные групповые действия. Первый выбор задаёт тип.
  const noteIds = useMemo(() => new Set(s.ideas.filter((i) => !i.topicId).map((i) => i.id)), [s.ideas]);
  const kindOf = useCallback((id: ID) => (noteIds.has(id) ? 'note' : 'topic'), [noteIds]);
  const sel = useSelection(pickable, { resetKey: `${s.me.id}|${groupId}|${personId}`, kindOf });
  const { selected, cancel: cancelSelect } = sel;
  const selectingNotes = sel.kind === null ? undefined : sel.kind === 'note';
  // Редактор заметок — заранее, пока человек смотрит список
  useEffect(() => {
    preloadNote().catch(() => {});
  }, []);
  const deleteSelected = useCallback(() => {
    if (!selected?.length) return;
    const ids = selected.filter(canPick);
    if (selectingNotes) {
      const n = ids.length;
      openConfirm({
        title: `Удалить ${n} ${plural(n, 'заметку', 'заметки', 'заметок')}?`,
        action: 'Удалить',
        onConfirm: () => {
          useStore.getState().deleteIdeas(ids.filter(canPick));
          cancelSelect();
        },
      });
    } else deleteTopicsAsk(ids, cancelSelect);
  }, [selected, canPick, selectingNotes, cancelSelect]);
  const movable = s.topics.filter(t => t.ownerId === s.me.id && !t.archivedAt);
  const move = () => {
    if (!selected?.length) return;
    openMenu({
      title: 'Переместить в тему',
      actions: movable.map(t => ({ label: t.title, onPress: () => {
        const run = () => {
        const st = useStore.getState();
        if (st.me?.id === s.me.id && st.topics.some(x => x.id === t.id && x.ownerId === s.me.id)) {
          moveIdeasMany(selected.filter(canPick), t.id);
        }
        cancelSelect();
        };
        const n = selected.length;
        if (useStore.getState().topics.find(x => x.id === t.id)?.groupIds.length) {
          openConfirm({
            title: `Перенести ${n} ${plural(n, 'заметку', 'заметки', 'заметок')} в общую тему «${t.title}»? Содержимое увидят все, кому открыта тема.`,
            action: 'Перенести',
            danger: false,
            onConfirm: run,
          });
        } else run();
      } })),
    });
  };
  const addNote = () => {
    setPersonId(ALL_IDEAS);
    if (!data.topicsOpen) toggleSection('topics');
    openNote(NEW_NOTE);
  };
  // Действия выбранного: в архив (или из архива, если выбраны только архивные), удалить
  const archivedIds = useMemo(() => new Set(data.archive.map((a) => a.id)), [data.archive]);
  const active = (selected ?? []).filter((id) => !archivedIds.has(id));
  const archived = (selected ?? []).filter((id) => archivedIds.has(id));
  const selectActions: SelectAction[] = selectingNotes && selected ? [
    ...(movable.length ? [{ label: 'В тему', n: selected.length, onPress: move }] : []),
    { label: 'Копировать', n: selected.length, onPress: () => { copyIdeasMany(selected); cancelSelect(); } },
    { label: 'Удалить', n: selected.length, danger: true, onPress: deleteSelected },
  ] : [
    active.length || !archived.length
      ? { label: 'В архив', n: active.length, onPress: () => (archiveTopicsMany(active, true), cancelSelect()) }
      : { label: 'Из архива', n: archived.length, onPress: () => (archiveTopicsMany(archived, false), cancelSelect()) },
    { label: 'Удалить', n: selected?.length ?? 0, danger: true, onPress: deleteSelected },
  ];

  return (
    <IdeasScreen
      {...data}
      insets={insets}
      onSelectPerson={id => { setPersonId(id); cancelSelect(); }}
      onToggleArchive={toggleArchive}
      onOpenTopic={openTopic}
      onLongPressTopic={sel.start}
      selected={selected}
      allSelected={sel.allSelected}
      onToggleSelect={sel.toggle}
      onSelectAll={sel.selectAll}
      onCancelSelect={cancelSelect}
      onDeleteSelected={deleteSelected}
      selectingNotes={selectingNotes}
      selectActions={selectActions}
      onToggleSection={toggleSection}
      onNewNote={addNote}
      onNewTopic={newTopic}
      onOpenNote={openNote}
      onHoldNote={sel.start}
      groupLabel={groupLabel} onPickGroup={onPickGroup} onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
    />
  );
});
