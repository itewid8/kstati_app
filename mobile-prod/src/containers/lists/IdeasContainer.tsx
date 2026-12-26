import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { ALL_IDEAS, ideasProps, type IdeasSnapshot } from '@/adapters/lists/ideas';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { compareFolderItems, type FolderChange } from '@/lib/folders';
import { notePreview } from '@/lib/note';
import { ownText, topicSheets } from '@/lib/noteTopic';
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
/** Префикс строки с собственным текстом папки: это проекция, а не запись */
const BODY_ROW = '__body__:';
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

function localTime(stamp: number): Pick<FolderRow, 'time' | 'compactTime'> {
  if (!stamp) return { time: '' };
  const d = new Date(stamp);
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return { time: clock };
  const date = `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
  if (d.getFullYear() !== now.getFullYear()) return { time: `${date}.${d.getFullYear()}` };
  return { time: `${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}, ${clock}`, compactTime: `${date} ${clock}` };
}

/** Минимум от навигатора, нужный для шагов по папкам */
type NavRoute = { key: string; name: string; params?: object };
type NavState = { key: string; index: number; routes: NavRoute[] };
type LevelNav = {
  getState: () => NavState | undefined;
  dispatch: (action: { type: string; payload?: object; source?: string; target?: string }) => void;
};

const LEVEL_ROUTE = 'index';

const folderOf = (route: NavRoute): string | null => {
  const folder = (route.params as { folder?: unknown } | undefined)?.folder;
  return typeof folder === 'string' && folder ? folder : null;
};

/** Общее для всех уровней: фильтр, буфер вырезания и кто последним задал тему для голоса */
function useLevelsState() {
  const groupId = useStore((st) => st.currentGroupId);
  const [personId, setPersonId] = useState<ID>(ALL_IDEAS);
  const [cut, setCut] = useState<string[]>([]);
  const voiceOwner = useRef<object | null>(null);
  useEffect(() => {
    setCut([]);
  }, [groupId, personId]);
  return useMemo(() => ({ personId, setPersonId, cut, setCut, voiceOwner }), [personId, cut]);
}

const LevelsContext = createContext<ReturnType<typeof useLevelsState> | null>(null);

/** Оборачивает Stack вкладки: внутри каждая папка — отдельный шаг навигации */
export function IdeasLevels({ children }: { children: ReactNode }) {
  const shared = useLevelsState();
  return <LevelsContext.Provider value={shared}>{children}</LevelsContext.Provider>;
}

/** Папки и заметки: во вкладке уровни — шаги её стека, вне вкладки — локальное состояние */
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
  const shared = useContext(LevelsContext);
  const own = useLevelsState();
  const stacked = shared !== null;
  const { personId, setPersonId, cut, setCut, voiceOwner } = shared ?? own;
  const navigation = useNavigation<LevelNav>();
  const { folder } = useLocalSearchParams<{ folder?: string }>();
  const [localFolder, setLocalFolder] = useState<string | null>(null);
  const wanted = stacked ? folder || null : localFolder;
  const [modal, setModal] = useState<Modal | null>(null);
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
    // Папка со своим текстом и без записей внутри показывается листом; считаем до фильтров
    const sheets = topicSheets({ topics: s.topics, ideas: s.ideas });
    const isSheet = (id: string): boolean => {
      const t = topics.get(id);
      return t !== undefined && sheets.has(t);
    };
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
    return { topics, ideas, known, shown, hidden, reachable, parentTopic, kids, levels, isSheet };
  }, [s.topics, s.ideas, data.topics, data.archive, me]);

  // Папку могли удалить или скрыть фильтром — тогда мы в корне
  // Папка стала листом (внутри ничего не осталось) — показываем уровень, где он лежит
  const landed = wanted !== null && tree.isSheet(wanted) ? (tree.levels.get(wanted) ?? null) : wanted;
  const at = landed === null || landed === ARCHIVE || tree.known.has(landed) ? landed : null;
  const current = at !== null && at !== ARCHIVE ? tree.topics.get(at) : undefined;
  const ownCurrent = current?.ownerId === me;
  const ownTab = personId === ALL_IDEAS || personId === me;
  const inArchive = at === ARCHIVE || (current !== undefined && tree.hidden(current.id));
  const writableId = current && ownCurrent && !inArchive ? current.id : null;
  const canCreate = at === null ? ownTab : writableId !== null;

  const context = `${groupId ?? ''}|${personId}`;
  const resetKey = `${context}|${at ?? ROOT}`;
  const live = useRef(resetKey);

  /** Переход на уровень: уже открытый — снять лишние шаги, вложенный — добавить шаг */
  const setWanted = useCallback(
    (to: string | null) => {
      if (!stacked) {
        setLocalFolder(to);
        return;
      }
      const state = navigation.getState();
      const top = state?.routes[state.index];
      if (!state || !top || top.name !== LEVEL_ROUTE) return;
      const target = state.key;
      const found = state.routes.findIndex((r) => r.name === LEVEL_ROUTE && folderOf(r) === to);
      if (found >= 0) {
        const count = state.index - found;
        if (count > 0) navigation.dispatch({ type: 'POP', payload: { count }, source: top.key, target });
        return;
      }
      const above = new Set<string | null>();
      if (to !== null) {
        above.add(null);
        let up: string = to === ARCHIVE ? ROOT : (tree.levels.get(to) ?? ROOT);
        while (up !== ROOT && !above.has(up)) {
          above.add(up);
          up = up === ARCHIVE ? ROOT : (tree.levels.get(up) ?? ROOT);
        }
      }
      const route = { name: LEVEL_ROUTE, params: to === null ? undefined : { folder: to } };
      // Первый шаг, который не ведёт к нужной папке: бывает после прямой ссылки или переноса
      const wrong = state.routes.findIndex((r) => r.name !== LEVEL_ROUTE || !above.has(folderOf(r)));
      if (wrong < 0) navigation.dispatch({ type: 'PUSH', payload: route, target });
      else {
        navigation.dispatch({
          type: 'RESET',
          payload: { ...state, index: wrong, routes: [...state.routes.slice(0, wrong), route] },
          target,
        });
      }
    },
    [stacked, navigation, tree],
  );

  useEffect(() => {
    if (!stacked && wanted !== at) setLocalFolder(at);
  }, [stacked, wanted, at]);
  useEffect(() => {
    if (!stacked) setLocalFolder(null);
  }, [stacked, context]);
  // В стеке уровень поправляет только видимый экран, скрытые ждут своего фокуса
  const seenContext = useRef(context);
  useFocusEffect(
    useCallback(() => {
      if (!stacked) return;
      const changed = seenContext.current !== context;
      seenContext.current = context;
      if (changed || wanted !== at) setWanted(changed ? null : at);
    }, [stacked, context, at, wanted, setWanted]),
  );
  useEffect(() => {
    live.current = resetKey;
    setModal(null);
    return () => {
      live.current = '';
    };
  }, [resetKey]);

  /** Ответ из меню или подтверждения не действует, если экран уже показывает другое */
  const guard = (fn: () => void) => () => {
    if (live.current === resetKey) fn();
  };

  const items = useMemo(() => tree.kids.get(at ?? ROOT) ?? [], [tree, at]);
  const bodyRowId = current && ownText(current) ? `${BODY_ROW}${current.id}` : null;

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
    const list = items.map((item): FolderRow => {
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
          ...localTime(stampOf(item)),
          preview: p.line ?? '',
          count: 0,
        };
      }
      if (tree.isSheet(item.id)) {
        return {
          ...base,
          title: item.title || 'Без названия',
          folder: false,
          ...localTime(stampOf(item)),
          preview: ownText(item),
          count: 0,
          shared: item.groupIds.length > 0,
        };
      }
      const inside = tree.kids.get(item.id) ?? [];
      return {
        ...base,
        title: item.title || 'Без названия',
        folder: true,
        ...localTime(inside.reduce((max, x) => Math.max(max, stampOf(x)), stampOf(item))),
        // Свой текст папки показан листом внутри неё, здесь он только в счётчике
        preview: '',
        count: inside.length + (ownText(item) ? 1 : 0),
        shared: item.groupIds.length > 0,
      };
    });
    if (!current || bodyRowId === null) return list;
    const author = people.get(current.ownerId);
    const sheet: FolderRow = {
      id: bodyRowId,
      title: current.title || 'Без названия',
      folder: false,
      ...localTime(stampOf(current)),
      preview: ownText(current),
      count: 0,
      color: author?.color ?? PLAIN_COLOR,
      // Прикреплённый текст нельзя выделить или утащить как всю папку
      readOnly: true,
      owner: current.ownerId !== me ? author?.name : undefined,
      shared: current.groupIds.length > 0,
    };
    return [sheet, ...list];
    // После полуночи data.topics собирается заново (зависит от today), и подписи времени обновляются
  }, [items, tree, data.topics, theme, me, current, bodyRowId]);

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
      const token = {};
      voiceOwner.current = token;
      setVoiceTopic(writableId);
      return () => {
        // Новый уровень мог уже задать свою тему до ухода этого
        if (voiceOwner.current === token) setVoiceTopic(null);
      };
    }, [writableId, setVoiceTopic, voiceOwner]),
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
    }, [modalOpen, selecting, cancelSelect, at, parentLevel, setWanted]),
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
      if (ids.some((id) => !tree.topics.has(id))) notice('Среди выбранного есть заметки, которые нельзя убрать в архив');
      else setArchived(ids, true);
      return;
    }
    const target = to === null ? undefined : tree.topics.get(to);
    if (to !== null) {
      if (!target || !tree.reachable(target.id)) return notice('Папка не найдена');
      if (target.ownerId !== me) return notice('Чужая папка доступна только для чтения');
      if (tree.isSheet(target.id)) return notice('Выберите папку для переноса');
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
    // Листы для пользователя — заметки: их текст уже входит в счёт заметок
    const folderCount = Array.from(folders).filter((id) => !tree.isSheet(id)).length;
    const texts = s.topics.filter((t) => t.ownerId === me && folders.has(t.id) && ownText(t)).length;
    const notes = texts + s.ideas.filter(
      (i) => i.ownerId === me && (ids.includes(i.id) || (i.topicId !== null && folders.has(i.topicId))),
    ).length;
    openConfirm({
      title: folderCount
        ? `Удалить со всем содержимым? Папок: ${folderCount}, заметок: ${notes}, включая все вложенные`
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
    if (active.length) {
      actions.push({
        label: active.some((id) => tree.isSheet(id)) ? `В архив (${active.length})` : 'Папки в архив',
        onPress: guard(() => setArchived(active, true)),
      });
    }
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

  const renamingSheet = modal?.kind === 'rename' && tree.isSheet(modal.id);
  const submitTitle = (text: string) => {
    const title = text.trim();
    if (!title) return notice(renamingSheet ? 'Введите название заметки' : 'Введите название папки');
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
    () => Array.from(tree.topics.values()).filter(
      (t) => t.ownerId === me && !tree.isSheet(t.id) && !tree.hidden(t.id) && tree.reachable(t.id),
    ),
    [tree, me],
  );
  const archiveCount = tree.kids.get(ARCHIVE)?.length ?? 0;
  if (at === null && archiveCount > 0) {
    menu.push({ label: `Архив (${archiveCount})`, onPress: guard(() => setWanted(ARCHIVE)) });
  }

  const openRow = (row: FolderRow) => {
    if (current && row.id === bodyRowId) {
      router.push({ pathname: '/ideas/[id]', params: { id: current.id, sheet: 'inside' } });
    } else if (tree.isSheet(row.id)) {
      router.push(nav.topic(row.id));
    } else if (row.folder) setWanted(row.id);
    else router.push(nav.note(row.id));
  };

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
        onOpen={openRow}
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
      />
      {modal?.kind === 'create' || modal?.kind === 'rename' ? (
        <InputSheet
          key={modal.kind === 'rename' ? modal.id : 'create'}
          visible
          value={modal.kind === 'rename' ? modal.title : ''}
          title={modal.kind === 'rename' ? (renamingSheet ? 'Название заметки' : 'Название папки') : 'Новая папка'}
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
          hasSheets={modal.ids.some(tree.isSheet)}
          hasNotes={modal.ids.some(id => tree.ideas.has(id))}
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
