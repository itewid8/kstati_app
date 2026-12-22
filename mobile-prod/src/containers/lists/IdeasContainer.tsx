import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { ALL_IDEAS, IDEAS_SECTIONS, ideasProps, type IdeasSnapshot } from '@/adapters/lists/ideas';
import { plural } from '@/adapters/common/ru';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { noteImportRoute } from '@/components/ShareHost';
import { deleteTopicsAsk } from '@/lib/ideas';
import type { SelectAction } from '@/ui';
import { holdIdea } from '../quick/quickStore';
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
/** Дополнительное меню: пустая тема или импорт */
const more = () =>
  openMenu({
    title: 'Заметки',
    actions: [
      { label: 'Новая тема', onPress: newTopic },
      { label: 'Перенести из других приложений', onPress: () => router.push(noteImportRoute) },
    ],
  });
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
  // У заметок и тем разные групповые действия. Первый выбор задаёт тип.
  const [selected, setSelected] = useState<ID[] | null>(null);
  const canPick = useCallback((id: ID) => {
    const st = useStore.getState();
    return st.topics.some((t) => t.id === id && t.ownerId === st.me?.id)
      || st.ideas.some(i => i.id === id && i.ownerId === st.me?.id && !i.topicId);
  }, []);
  const longPress = useCallback((id: ID) => {
    if (canPick(id)) setSelected([id]);
  }, [canPick]);
  const isNote = useCallback((id: ID) => s.ideas.some(i => i.id === id && !i.topicId), [s.ideas]);
  const toggleSelect = useCallback(
    (id: ID) => {
      if (!canPick(id)) return;
      setSelected((cur) => {
        if (!cur) return cur;
        if (cur[0] && isNote(cur[0]) !== isNote(id)) return cur;
        return cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
      });
    },
    [canPick, isNote],
  );
  const cancelSelect = useCallback(() => setSelected(null), []);
  useEffect(cancelSelect, [groupId, cancelSelect]);
  // Редактор заметок — заранее, пока человек смотрит список
  useEffect(() => {
    preloadNote().catch(() => {});
  }, []);
  // «Назад» Android в режиме выбора — выйти из выбора, а не с экрана
  useEffect(() => {
    if (!selected) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(null);
      return true;
    });
    return () => sub.remove();
  }, [selected]);
  const deleteSelected = useCallback(() => {
    if (!selected?.length) return;
    const ids = selected.filter(canPick);
    if (isNote(selected[0]!)) {
      const n = ids.length;
      openConfirm({
        title: `Удалить ${n} ${plural(n, 'заметку', 'заметки', 'заметок')}?`,
        action: 'Удалить',
        onConfirm: () => {
          useStore.getState().deleteIdeas(ids.filter(canPick));
          setSelected(null);
        },
      });
    } else deleteTopicsAsk(ids, () => setSelected(null));
  }, [selected, canPick, isNote]);
  const data = useMemo(() => ideasProps(s, colors, { today }, { personId, collapsed, groupId }), [s, colors, today, personId, collapsed, groupId]);
  const startSelect = useCallback(() => setSelected([]), []);
  const selectingNotes = selected?.[0] ? isNote(selected[0]) : undefined;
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
        setSelected(null);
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
  // Только видимое: свёрнутые разделы и чужие записи не выбираются
  const selectMore = () => {
    const rows = data.topicsOpen ? data.topics.filter(t => !t.readOnly) : [];
    const notes = rows.filter(t => t.standalone).map(t => t.id).filter(canPick);
    const topics = [
      ...rows.filter(t => !t.standalone).map(t => t.id),
      ...(data.archiveOpen ? data.archive.filter(a => !a.readOnly).map(a => a.id) : []),
    ].filter(canPick);
    const actions = [
      ...(selectingNotes !== false && notes.length ? [{ label: 'Выбрать все заметки', onPress: () => setSelected(notes) }] : []),
      ...(selectingNotes !== true && topics.length ? [{ label: 'Выбрать все темы', onPress: () => setSelected(topics) }] : []),
      ...(selected?.length ? [{ label: 'Снять выбор', onPress: () => setSelected([]) }] : []),
    ];
    if (actions.length) openMenu({ title: 'Выбор', actions });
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
    { label: 'Копировать', n: selected.length, onPress: () => { copyIdeasMany(selected); setSelected(null); } },
    { label: 'Удалить', n: selected.length, danger: true, onPress: deleteSelected },
  ] : [
    active.length || !archived.length
      ? { label: 'В архив', n: active.length, onPress: () => (archiveTopicsMany(active, true), setSelected(null)) }
      : { label: 'Из архива', n: archived.length, onPress: () => (archiveTopicsMany(archived, false), setSelected(null)) },
    { label: 'Удалить', n: selected?.length ?? 0, danger: true, onPress: deleteSelected },
  ];

  return (
    <IdeasScreen
      {...data}
      insets={insets}
      onSelectPerson={id => { setPersonId(id); setSelected(null); }}
      onToggleArchive={toggleArchive}
      onOpenTopic={openTopic}
      onLongPressTopic={longPress}
      selected={selected}
      onToggleSelect={toggleSelect}
      onCancelSelect={cancelSelect}
      onDeleteSelected={deleteSelected}
      onStartSelect={startSelect}
      selectingNotes={selectingNotes}
      selectActions={selectActions}
      onToggleSection={toggleSection}
      onNewNote={addNote}
      onMore={more}
      onNewTopic={newTopic}
      onSelectMore={selectMore}
      onOpenNote={openNote}
      onHoldNote={holdIdea}
      groupLabel={groupLabel} onPickGroup={onPickGroup} onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
    />
  );
});
