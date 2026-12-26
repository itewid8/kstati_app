import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { ALL_IDEAS, ideasProps, type IdeasSnapshot } from '@/adapters/lists/ideas';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { compareFolderItems, type FolderChange } from '@/lib/folders';
import { notePreview } from '@/lib/note';
import { useStore } from '@/lib/store';
import type { ID, Idea, Topic } from '@/lib/types';
import { FolderBoard, type FolderRow } from '@/screens/lists/FolderBoard';
import { FolderPicker } from '@/screens/lists/FolderPicker';
import { IdeasScreen } from '@/screens/lists/IdeasScreen';
import { InputSheet, useTheme, type SelectAction } from '@/ui';
import { NEW_NOTE, NO_ME, nav, signedInOnly, useChrome, useClock, useInsets, usePersonColors, type StoreState } from '../common';
import { useSelection } from '../common/useSelection';
import { preloadNote } from './noteLoader';

type Item = Topic | Idea;
type Place = { before?: string; after?: string };
type MenuAction = { label: string; onPress: () => void };
type Modal =
  | { kind: 'create' }
  | { kind: 'rename'; id: ID; title: string }
  | { kind: 'pick'; ids: string[]; copy: boolean };

/** Псевдопапки уровней: настоящих id с такими именами нет */
const ARCHIVE = '__archive__';
const ROOT = '__root__';
const TITLE_MAX = 80;
const PLAIN_COLOR = '#8E8E93';
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const pickIdeas = (s: StoreState): IdeasSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  topics: s.topics,
  ideas: s.ideas,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

const stampOf = (item: Item): number => Date.parse(item.updatedAt ?? item.createdAt) || 0;

function localTime(stamp: number): string {
  if (!stamp) return '';
  const d = new Date(stamp);
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return clock;
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}, ${clock}`;
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function previewLine(text: string): string {
  if (!text) return '';
  const p = notePreview(text);
  return [p.title, p.line].filter(Boolean).join(' ');
}

/** Папки и заметки: навигация по уровням живёт внутри контроллера */
export const IdeasContainer = signedInOnly(function Ideas() {
  const s = useStore(useShallow(pickIdeas));
  const groupId = useStore((st) => st.currentGroupId);
  const collapsed = useStore((st) => st.collapsedSections);
  const folderView = useStore((st) => st.folderView);
  const setFolderView = useStore((st) => st.setFolderView);
  const folderChange = useStore((st) => st.folderChange);
  const setVoiceTopic = useStore((st) => st.setVoiceTopic);
  const notice = useStore((st) => st.notice);
  const { today } = useClock();
  const insets = useInsets();
  const theme = useTheme();
  const { groupLabel, onPickGroup, onOpenFeed, onOpenSettings, onNavigate, onRec } = useChrome('ideas');
  const [personId, setPersonId] = useState<ID>(ALL_IDEAS);
  const [wanted, setWanted] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [cut, setCut] = useState<string[]>([]);
  const colors = usePersonColors(s);
  const data = useMemo(
    () => ideasProps(s, colors, { today }, { personId, collapsed, groupId }),
    [s, colors, today, personId, collapsed, groupId],
  );
  const me = s.me.id;

  useEffect(() => {
    preloadNote().catch(() => {});
  }, []);

  const tree = useMemo(() => {
    const topics = new Map<string, Topic>();
    // Одинаковый id у разных владельцев: своя запись важнее чужой
    for (const t of s.topics) if (!topics.has(t.id) || t.ownerId === me) topics.set(t.id, t);
    const ideas = new Map<string, Idea>();
    for (const i of s.ideas) if (!ideas.has(i.id) || i.ownerId === me) ideas.set(i.id, i);
    // Строка данных и запись — об одном владельце: обе мои или обе чужие
    const matches = (x: { ownerId: ID }, readOnly?: boolean) => (x.ownerId === me) === !readOnly;

    const known = new Set<string>();
    const loose = new Map<string, Idea>();
    const archiveIds = new Set<string>();
    for (const d of data.topics) {
      const topic = topics.get(d.id);
      if (!d.standalone && topic && matches(topic, d.readOnly)) {
        known.add(d.id);
        continue;
      }
      const idea = [ideas.get(d.id), d.rootId ? ideas.get(d.rootId) : undefined].find(
        (x) => x !== undefined && matches(x, d.readOnly),
      );
      if (idea) loose.set(idea.id, idea);
    }
    for (const a of data.archive) {
      const topic = topics.get(a.id);
      if (!topic || !matches(topic, a.readOnly)) continue;
      archiveIds.add(a.id);
      known.add(a.id);
    }

    // Родитель того же владельца
    const parentTopic = (t: Topic): Topic | undefined => {
      const up = t.parentId ? topics.get(t.parentId) : undefined;
      return up?.ownerId === t.ownerId ? up : undefined;
    };
    // Ни сама папка, ни её предки не относятся к скрытой сейчас группе
    const reachable = (id: string): boolean => {
      const seen = new Set<string>();
      let t = topics.get(id);
      if (!t) return false;
      while (t && !seen.has(t.id)) {
        if (!known.has(t.id) && t.groupIds.length > 0) return false;
        seen.add(t.id);
        t = parentTopic(t);
      }
      return true;
    };

    // Сама папка или любой её предок в архиве
    const hidden = (id: string): boolean => {
      const seen = new Set<string>();
      let t = topics.get(id);
      while (t && !seen.has(t.id)) {
        if (t.archivedAt || archiveIds.has(t.id)) return true;
        seen.add(t.id);
        t = parentTopic(t);
      }
      return false;
    };
    // Видимый родитель; у папок, замкнутых в цикл, родителя нет
    const parentOf = (id: string): string | null => {
      const topic = topics.get(id);
      const parent = topic ? parentTopic(topic) : undefined;
      if (!parent || !known.has(parent.id)) return null;
      const seen = new Set<string>();
      let p: Topic | undefined = parent;
      while (p && !seen.has(p.id)) {
        if (p.id === id) return null;
        seen.add(p.id);
        p = parentTopic(p);
      }
      return parent.id;
    };

    const shown = new Map<string, Item>();
    const kids = new Map<string, Item[]>();
    const levels = new Map<string, string>();
    const put = (level: string, item: Item) => {
      if (!shown.has(item.id)) shown.set(item.id, item);
      const list = kids.get(level);
      if (list) list.push(item);
      else kids.set(level, [item]);
    };
    for (const id of known) {
      const t = topics.get(id);
      if (!t) continue;
      const parent = parentOf(id);
      const level = hidden(id) ? (parent && hidden(parent) ? parent : ARCHIVE) : (parent ?? ROOT);
      levels.set(id, level);
      put(level, t);
    }
    for (const i of s.ideas) {
      // Чужой двойник моей заметки
      if (ideas.get(i.id) !== i) continue;
      if (i.topicId && known.has(i.topicId) && topics.get(i.topicId)?.ownerId === i.ownerId) put(i.topicId, i);
      else if (loose.has(i.id)) put(ROOT, i);
    }
    for (const list of kids.values()) list.sort(compareFolderItems);
    return { topics, ideas, known, shown, hidden, reachable, parentTopic, kids, levels };
  }, [s.topics, s.ideas, data.topics, data.archive, me]);

  // Папку могли удалить или скрыть фильтром — тогда мы в корне
  const at = wanted === null || wanted === ARCHIVE || tree.known.has(wanted) ? wanted : null;
  const current = at !== null && at !== ARCHIVE ? tree.topics.get(at) : undefined;
  const ownCurrent = current?.ownerId === me;
  const ownTab = personId === ALL_IDEAS || personId === me;
  const inArchive = at === ARCHIVE || (current !== undefined && tree.hidden(current.id));
  const writableId = current && ownCurrent && !inArchive ? current.id : null;
  const canCreate = at === null ? ownTab : writableId !== null;

  const context = `${groupId ?? ''}|${personId}`;
  const resetKey = `${context}|${at ?? ROOT}`;
  const live = useRef(resetKey);

  useEffect(() => {
    if (wanted !== at) setWanted(at);
  }, [wanted, at]);
  useEffect(() => {
    setWanted(null);
    setCut([]);
  }, [context]);
  useEffect(() => {
    live.current = resetKey;
    setModal(null);
  }, [resetKey]);

  /** Ответ из меню или подтверждения не действует, если экран уже показывает другое */
  const guard = (fn: () => void) => () => {
    if (live.current === resetKey) fn();
  };

  const items = useMemo(() => tree.kids.get(at ?? ROOT) ?? [], [tree, at]);

  const rows = useMemo<FolderRow[]>(() => {
    const people = new Map<string, { name?: string; color?: string }>();
    for (const d of data.topics) {
      const ownerId = (tree.topics.get(d.id) ?? tree.ideas.get(d.id))?.ownerId;
      // Строка чужого двойника не должна дать моей папке чужие имя и цвет
      if (!ownerId || (ownerId === me) === Boolean(d.readOnly)) continue;
      const known = people.get(ownerId);
      people.set(ownerId, {
        name: known?.name ?? d.owner?.name,
        color: known?.color ?? (d.ownerColor ? theme.person(d.ownerColor) : undefined),
      });
    }
    return items.map((item): FolderRow => {
      const person = people.get(item.ownerId);
      const readOnly = item.ownerId !== me;
      const base = {
        id: item.id,
        color: person?.color ?? PLAIN_COLOR,
        readOnly,
        owner: readOnly ? person?.name : undefined,
      };
      if ('text' in item) {
        const p = notePreview(item.text);
        return {
          ...base,
          title: p.title || (item.photos?.length ? 'Фото' : 'Пустая заметка'),
          folder: false,
          time: localTime(stampOf(item)),
          preview: p.line ?? '',
          count: 0,
        };
      }
      const inside = tree.kids.get(item.id) ?? [];
      return {
        ...base,
        title: item.title || 'Без названия',
        folder: true,
        time: localTime(inside.reduce((max, x) => Math.max(max, stampOf(x)), stampOf(item))),
        preview: previewLine(item.body ?? ''),
        count: inside.length,
        shared: item.groupIds.length > 0,
      };
    });
    // После полуночи data.topics собирается заново (зависит от today), и подписи времени обновляются
  }, [items, tree, data.topics, theme, me]);

  const pickable = useMemo(() => rows.filter((r) => !r.readOnly).map((r) => r.id), [rows]);
  const sel = useSelection(pickable, { resetKey });
  const picked = sel.selected ? sel.selected.filter((id) => pickable.includes(id)) : null;
  const stale = sel.selected?.find((id) => !pickable.includes(id));
  const pickedCount = picked?.length ?? 0;
  const toggleSelect = sel.toggle;
  const cancelSelect = sel.cancel;
  useEffect(() => {
    if (stale === undefined) return;
    if (pickedCount > 0) toggleSelect(stale);
    else cancelSelect();
    // Чистим по одному: после каждого шага stale пересчитывается
  }, [stale, pickedCount, toggleSelect, cancelSelect]);

  const path = useMemo(() => {
    const out: { id: string | null; title: string }[] = [];
    const seen = new Set<string>();
    let level: string = at ?? ROOT;
    while (level !== ROOT && !seen.has(level)) {
      seen.add(level);
      out.unshift({ id: level, title: level === ARCHIVE ? 'Архив' : tree.topics.get(level)?.title || 'Без названия' });
      level = level === ARCHIVE ? ROOT : (tree.levels.get(level) ?? ROOT);
    }
    out.unshift({ id: null, title: 'Заметки' });
    return out;
  }, [tree, at]);
  const parentLevel = path[path.length - 2]?.id ?? null;

  useFocusEffect(
    useCallback(() => {
      setVoiceTopic(writableId);
      return () => setVoiceTopic(null);
    }, [writableId, setVoiceTopic]),
  );

  const selecting = sel.selected !== null;
  const modalOpen = modal !== null;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (modalOpen) setModal(null);
        else if (selecting) cancelSelect();
        else if (at !== null) setWanted(parentLevel);
        else return false;
        return true;
      });
      return () => sub.remove();
    }, [modalOpen, selecting, cancelSelect, at, parentLevel]),
  );

  const isOwn = (id: string) => tree.shown.get(id)?.ownerId === me;
  const cutIds = cut.filter(isOwn);

  const run = (change: FolderChange) => {
    const result = folderChange(change);
    if (result.error) notice(result.error);
    return result;
  };

  const setArchived = (ids: string[], archived: boolean) => {
    if (ids.length && !run({ kind: 'archive', ids, archived }).error) sel.cancel();
  };

  /** Единственный путь переноса и копирования: кнопки, вставка и перетаскивание */
  const transfer = (kind: 'move' | 'copy', source: readonly string[], to: string | null, place: Place = {}) => {
    const ids = source.filter(isOwn);
    if (!ids.length) return;
    if (to === ARCHIVE) {
      if (at === ARCHIVE) return;
      if (ids.some((id) => !tree.topics.has(id))) notice('В архив можно убрать только папки');
      else setArchived(ids, true);
      return;
    }
    const target = to === null ? undefined : tree.topics.get(to);
    if (to !== null) {
      if (!target || !tree.reachable(target.id)) return notice('Папка не найдена');
      if (target.ownerId !== me) return notice('Чужая папка доступна только для чтения');
      const seen = new Set<string>();
      let up: Topic | undefined = target;
      while (up && !seen.has(up.id)) {
        if (ids.includes(up.id)) return notice('Нельзя положить папку в саму себя');
        seen.add(up.id);
        up = tree.parentTopic(up);
      }
    }
    const commit = () => {
      if (run({ kind, ids, to, ...place }).error) return;
      if (kind === 'move') {
        // Перенесённая из архива папка должна появиться на новом месте
        const back = to !== null && tree.hidden(to) ? [] : ids.filter((id) => tree.topics.get(id)?.archivedAt);
        if (back.length) run({ kind: 'archive', ids: back, archived: false });
        setCut([]);
      }
      sel.cancel();
    };
    const exposed = ids.filter((id) => {
      const idea = tree.ideas.get(id);
      return idea !== undefined && idea.topicId !== to;
    });
    if (target && target.groupIds.length > 0 && exposed.length > 0) {
      openConfirm({
        title: `Папка «${target.title}» общая: её участники увидят заметки (${exposed.length}). Продолжить?`,
        action: kind === 'move' ? 'Перенести' : 'Копировать',
        onConfirm: guard(commit),
      });
    } else commit();
  };

  const askDelete = (ids: string[]) => {
    const folders = new Set(ids.filter((id) => tree.topics.get(id)?.ownerId === me));
    const children = new Map<string, string[]>();
    for (const t of s.topics) {
      if (!t.parentId || t.ownerId !== me) continue;
      children.set(t.parentId, [...(children.get(t.parentId) ?? []), t.id]);
    }
    // Set дополняется во время обхода, поэтому проходим всё поддерево без повторов
    for (const id of folders) for (const child of children.get(id) ?? []) folders.add(child);
    const notes = s.ideas.filter(
      (i) => i.ownerId === me && (ids.includes(i.id) || (i.topicId !== null && folders.has(i.topicId))),
    ).length;
    openConfirm({
      title: folders.size
        ? `Удалить со всем содержимым? Папок: ${folders.size}, заметок: ${notes}, включая все вложенные`
        : `Удалить заметки: ${notes}?`,
      action: 'Удалить',
      danger: true,
      onConfirm: guard(() => {
        if (!run({ kind: 'delete', ids }).error) sel.cancel();
      }),
    });
  };

  const askRename = (t: Topic) => setModal({ kind: 'rename', id: t.id, title: t.title });

  const openSelectedMenu = (ids: string[]) => {
    const folders = ids.flatMap((id) => tree.topics.get(id) ?? []);
    const active = folders.filter((t) => !tree.hidden(t.id)).map((t) => t.id);
    const archived = folders.filter((t) => t.archivedAt).map((t) => t.id);
    const only = ids.length === 1 ? folders[0] : undefined;
    const actions: MenuAction[] = [];
    if (only) actions.push({ label: 'Переименовать', onPress: guard(() => askRename(only)) });
    actions.push({
      label: 'Вырезать',
      onPress: guard(() => {
        setCut(ids);
        sel.cancel();
        notice('Вырезано. Откройте нужную папку и выберите «Вставить» в её меню');
      }),
    });
    if (active.length) actions.push({ label: 'Папки в архив', onPress: guard(() => setArchived(active, true)) });
    if (archived.length) actions.push({ label: 'Вернуть из архива', onPress: guard(() => setArchived(archived, false)) });
    openMenu({ title: `Выбрано: ${ids.length}`, actions });
  };

  const withPicked = (fn: (ids: string[]) => void) => (picked && picked.length ? () => fn(picked) : undefined);
  const selectActions: SelectAction[] = [
    { label: 'Перенести', icon: 'folder', onPress: withPicked((ids) => setModal({ kind: 'pick', ids, copy: false })) },
    { label: 'Копировать', onPress: withPicked((ids) => setModal({ kind: 'pick', ids, copy: true })) },
    { label: 'Ещё', onPress: withPicked(openSelectedMenu) },
    { label: 'Удалить', danger: true, onPress: withPicked(askDelete) },
  ];

  const menu: MenuAction[] = [];
  if (current) {
    menu.push({
      label: ownCurrent ? 'Редактор и доступ' : 'Открыть текст папки',
      onPress: guard(() => router.push(nav.topic(current.id))),
    });
    if (ownCurrent) {
      menu.push({ label: 'Переименовать', onPress: guard(() => askRename(current)) });
      if (current.archivedAt) {
        menu.push({ label: 'Вернуть из архива', onPress: guard(() => setArchived([current.id], false)) });
      }
    }
  }
  if (cutIds.length && (at === null || writableId !== null)) {
    menu.push({ label: `Вставить (${cutIds.length})`, onPress: guard(() => transfer('move', cutIds, at)) });
    menu.push({ label: 'Отменить вырезание', onPress: guard(() => setCut([])) });
  }

  const newNote = () => {
    if (at === null) router.push(nav.note(NEW_NOTE));
    else if (writableId !== null) router.push(nav.note(NEW_NOTE, writableId));
    else notice(inArchive ? 'В архиве нельзя создавать заметки' : 'Чужая папка доступна только для чтения');
  };

  const newFolder = guard(() => setModal({ kind: 'create' }));
  const create = () => openMenu({
    title: 'Создать',
    actions: [
      { label: 'Заметку', onPress: guard(newNote) },
      { label: 'Папку', onPress: newFolder },
    ],
  });
  if (canCreate) {
    menu.push({ label: 'Новая заметка', onPress: guard(newNote) }, { label: 'Новая папка', onPress: newFolder });
  }

  const submitTitle = (text: string) => {
    const title = text.trim();
    if (!title) return notice('Введите название папки');
    if (modal?.kind === 'create') {
      if (!canCreate) return notice('Здесь нельзя создать папку');
      if (run({ kind: 'create', title, to: writableId }).error) return;
    } else if (modal?.kind === 'rename') {
      if (run({ kind: 'rename', id: modal.id, title }).error) return;
      sel.cancel();
    }
    setModal(null);
  };

  const pickerFolders = useMemo(
    () => Array.from(tree.topics.values()).filter((t) => t.ownerId === me && !tree.hidden(t.id) && tree.reachable(t.id)),
    [tree, me],
  );
  const archiveCount = tree.kids.get(ARCHIVE)?.length ?? 0;
  if (at === null && archiveCount > 0) {
    menu.push({ label: `Архив (${archiveCount})`, onPress: guard(() => setWanted(ARCHIVE)) });
  }
  const body = previewLine(current?.body ?? '');

  return (
    <IdeasScreen
      {...data}
      insets={insets}
      onSelectPerson={setPersonId}
      selected={picked}
      selectActions={selectActions}
      onCancelSelect={sel.cancel}
      onNewNote={newNote}
      groupLabel={groupLabel}
      onPickGroup={onPickGroup}
      onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
    >
      <FolderBoard
        rows={rows}
        path={path}
        view={folderView}
        selected={picked}
        allSelected={sel.allSelected}
        onView={setFolderView}
        onGo={setWanted}
        onOpen={(row) => (row.folder ? setWanted(row.id) : router.push(nav.note(row.id)))}
        onHold={(id) => {
          if (pickable.includes(id)) sel.start(id);
        }}
        onToggle={(id) => {
          if (pickable.includes(id)) sel.toggle(id);
        }}
        onAll={() => sel.selectAll()}
        onCancel={() => sel.cancel()}
        onDrop={(ids, to, place) => transfer('move', ids, to, place)}
        onCreate={canCreate ? create : undefined}
        onMore={menu.length ? () => openMenu({ title: current?.title || 'Заметки', actions: menu }) : undefined}
        body={body || undefined}
        onBody={current ? () => router.push(nav.topic(current.id)) : undefined}
      />
      {modal?.kind === 'create' || modal?.kind === 'rename' ? (
        <InputSheet
          key={modal.kind === 'rename' ? modal.id : 'create'}
          visible
          value={modal.kind === 'rename' ? modal.title : ''}
          title={modal.kind === 'rename' ? 'Название папки' : 'Новая папка'}
          submitLabel={modal.kind === 'rename' ? 'Сохранить' : 'Создать'}
          maxLength={TITLE_MAX}
          bottomInset={insets.bottom}
          onSubmit={submitTitle}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal?.kind === 'pick' ? (
        <FolderPicker
          folders={pickerFolders}
          from={writableId}
          ids={modal.ids}
          copy={modal.copy}
          bottom={insets.bottom}
          onChoose={(to) => {
            setModal(null);
            transfer(modal.copy ? 'copy' : 'move', modal.ids, to);
          }}
          onCreate={(title, to) => run({ kind: 'create', title, to })}
          onClose={() => setModal(null)}
        />
      ) : null}
    </IdeasScreen>
  );
});
