// Папки: темы, вложенные через parentId, и заметки в них (Idea.topicId)
import type { ID, Idea, Topic } from './types';

export type FolderChange =
  | { kind: 'create'; title: string; to: ID | null }
  | { kind: 'rename'; id: ID; title: string }
  | { kind: 'move' | 'copy'; ids: ID[]; to: ID | null; before?: ID; after?: ID }
  | { kind: 'delete'; ids: ID[] }
  | { kind: 'archive'; ids: ID[]; archived: boolean };

type FolderState = { topics: Topic[]; ideas: Idea[] };

const MAX_TITLE = 80;

export function folderChangeLabel(change: FolderChange): string {
  switch (change.kind) {
    case 'create':
      return 'Папка создана';
    case 'rename':
      return 'Папка переименована';
    case 'move':
      return 'Перемещено';
    case 'copy':
      return 'Скопировано';
    case 'delete':
      return 'Удалено';
    case 'archive':
      return change.archived ? 'Убрано в архив' : 'Возвращено из архива';
  }
}

/** Сначала ручной порядок (без него — в конце), затем новые выше */
export function compareFolderItems(a: Topic | Idea, b: Topic | Idea): number {
  const x = a.sortOrder ?? null;
  const y = b.sortOrder ?? null;
  if (x !== y) {
    if (x === null) return 1;
    if (y === null) return -1;
    return x - y;
  }
  const time = (i: Topic | Idea) => Date.parse(i.updatedAt ?? i.createdAt) || 0;
  return time(b) - time(a);
}

/** Папки ids и все вложенные в них папки того же владельца. id у разных владельцев могут совпасть — тогда нужен owner */
export function folderTree(topics: readonly Topic[], ids: Iterable<ID>, owner?: ID): Set<ID> {
  const out = new Set<ID>(ids);
  const pool = owner === undefined ? topics : topics.filter((t) => t.ownerId === owner);
  const owners = new Map<ID, ID>(pool.map((t) => [t.id, t.ownerId] as const));
  const queue = [...out];
  for (const id of queue)
    for (const t of pool)
      if (t.parentId === id && t.ownerId === owners.get(id) && !out.has(t.id)) {
        out.add(t.id);
        queue.push(t.id);
      }
  return out;
}

/** Ставит ids рядом с anchor; папки и заметки нумеруются в одном ряду, записи вне папки не меняются */
function arrange(
  state: FolderState,
  ids: ID[],
  anchor: ID,
  after: boolean,
  topicHere: (t: Topic) => boolean,
  ideaHere: (x: Idea) => boolean,
): FolderState {
  const pool: (Topic | Idea)[] = [...state.topics.filter(topicHere), ...state.ideas.filter(ideaHere)];
  const moved = ids.flatMap((id) => pool.filter((x) => x.id === id));
  const row = pool.filter((x) => !ids.includes(x.id)).sort(compareFolderItems);
  const at = row.findIndex((x) => x.id === anchor);
  if (at < 0 || !moved.length) return state;
  row.splice(after ? at + 1 : at, 0, ...moved);
  // Ключ — сам объект: у чужой записи может быть такой же id
  const order = new Map<Topic | Idea, number>(row.map((x, i) => [x, i] as const));
  const renumber = <T extends Topic | Idea>(x: T): T => {
    const n = order.get(x);
    return n === undefined || x.sortOrder === n ? x : { ...x, sortOrder: n };
  };
  return { topics: state.topics.map((t) => renumber(t)), ideas: state.ideas.map((x) => renumber(x)) };
}

/** Прежний массив, если ничего не изменилось */
const keep = <T>(old: T[], next: T[]): T[] =>
  old.length === next.length && next.every((x, i) => x === old[i]) ? old : next;

export function changeFolders(
  state: FolderState,
  owner: ID,
  change: FolderChange,
  uid: () => ID,
  now: string,
): FolderState & { id?: ID } {
  // Только свои: у чужой папки может оказаться такой же id
  const own = state.topics.filter((t) => t.ownerId === owner);
  const known = new Set(own.map((t) => t.id));
  // Родителя уже нет — запись считается лежащей в корне
  const folderOf = (id: ID | null | undefined): ID | null => (id && known.has(id) ? id : null);
  const ownFolder = (id: ID): Topic => {
    const t = state.topics.find((x) => x.id === id && x.ownerId === owner);
    if (!t) throw new Error('Папка не найдена');
    return t;
  };
  const checkTitle = (raw: string, parent: ID | null, self?: ID): string => {
    const title = raw.trim();
    if (!title) throw new Error('Введите название папки');
    if (title.length > MAX_TITLE) throw new Error(`Название не длиннее ${MAX_TITLE} символов`);
    const taken = state.topics.some(
      (t) => t.id !== self && t.ownerId === owner && !t.archivedAt && t.title === title && folderOf(t.parentId) === parent,
    );
    if (taken) throw new Error('Папка с таким названием здесь уже есть');
    return title;
  };

  if (change.kind === 'create') {
    if (change.to !== null) ownFolder(change.to);
    const title = checkTitle(change.title, change.to);
    const id = uid();
    const topic: Topic = { id, ownerId: owner, title, groupIds: [], createdAt: now, updatedAt: now, parentId: change.to };
    return { topics: [...state.topics, topic], ideas: state.ideas, id };
  }

  if (change.kind === 'rename') {
    const cur = ownFolder(change.id);
    if (cur.title === change.title.trim()) return { ...state, id: cur.id };
    const title = checkTitle(change.title, folderOf(cur.parentId), cur.id);
    return {
      topics: state.topics.map((t) => (t === cur ? { ...t, title, updatedAt: now } : t)),
      ideas: state.ideas,
      id: cur.id,
    };
  }

  const picked = new Set(change.ids);
  if (!picked.size) throw new Error('Ничего не выбрано');
  const folders = state.topics.filter((t) => t.ownerId === owner && picked.has(t.id));
  const notes = state.ideas.filter((x) => x.ownerId === owner && picked.has(x.id));
  const found = new Set([...folders, ...notes].map((x) => x.id));
  if (found.size !== picked.size) throw new Error('Можно менять только свои папки и заметки');

  if (change.kind === 'archive') {
    if (notes.length) throw new Error('В архив можно убрать только папки');
    const topics = state.topics.map((t) =>
      t.ownerId !== owner || !picked.has(t.id) || !!t.archivedAt === change.archived
        ? t
        : { ...t, archivedAt: change.archived ? now : null, updatedAt: now },
    );
    return { topics: keep(state.topics, topics), ideas: state.ideas };
  }

  const tree = folderTree(own, folders.map((t) => t.id));
  const inTree = (x: Idea) => !!x.topicId && tree.has(x.topicId);

  if (change.kind === 'delete') {
    return {
      topics: keep(state.topics, state.topics.filter((t) => t.ownerId !== owner || !tree.has(t.id))),
      ideas: keep(state.ideas, state.ideas.filter((x) => x.ownerId !== owner || !(picked.has(x.id) || inTree(x)))),
    };
  }

  const { to } = change;
  if (to !== null) {
    ownFolder(to);
    if (tree.has(to)) throw new Error('Нельзя поместить папку в саму себя или во вложенную папку');
  }
  const topicHere = (t: Topic) => t.ownerId === owner && folderOf(t.parentId) === to;
  const ideaHere = (x: Idea) => x.ownerId === owner && folderOf(x.topicId) === to;
  const anchor = change.before ?? change.after;
  if (anchor !== undefined) {
    const here = state.topics.some((t) => t.id === anchor && topicHere(t)) || state.ideas.some((x) => x.id === anchor && ideaHere(x));
    // Копия может встать рядом с оригиналом, перенос рядом с самим собой — нет
    if (!here || (change.kind === 'move' && picked.has(anchor))) throw new Error('Не удалось найти место для вставки');
  }

  // Выбранное внутри выбранной папки едет вместе с ней
  const inner = new Set<ID>();
  for (const f of folders) for (const id of folderTree(own, [f.id])) if (id !== f.id) inner.add(id);
  const top = new Set<ID>([
    ...folders.filter((t) => !inner.has(t.id)).map((t) => t.id),
    ...notes.filter((x) => !inTree(x)).map((x) => x.id),
  ]);
  let placed = [...picked].filter((id) => top.has(id));
  let topics: Topic[];
  let ideas: Idea[];

  if (change.kind === 'move') {
    const inPlace =
      folders.every((t) => !top.has(t.id) || topicHere(t)) && notes.every((x) => !top.has(x.id) || ideaHere(x));
    if (anchor === undefined && inPlace) throw new Error('Уже лежит в этой папке');
    topics = state.topics.map((t) =>
      t.ownerId === owner && top.has(t.id) && (t.parentId ?? null) !== to ? { ...t, parentId: to, sortOrder: null, updatedAt: now } : t,
    );
    ideas = state.ideas.map((x) =>
      x.ownerId === owner && top.has(x.id) && x.topicId !== to ? { ...x, topicId: to, sortOrder: null, updatedAt: now } : x,
    );
  } else {
    const ids = new Map<ID, ID>();
    for (const id of tree) ids.set(id, uid());
    const taken = new Set(own.filter((t) => !t.archivedAt && topicHere(t)).map((t) => t.title));
    // Имя занято — добавляем (2), (3)…, укладываясь в предел длины
    const freeTitle = (title: string): string => {
      let free = title;
      for (let n = 2; taken.has(free); n++) {
        const suffix = ` (${n})`;
        // Не оставляем половину эмодзи на месте обрезки
        const start = title.slice(0, MAX_TITLE - suffix.length).replace(/[\uD800-\uDBFF]$/, '');
        free = start.trimEnd() + suffix;
      }
      taken.add(free);
      return free;
    };
    const newTopics = own.flatMap((t): Topic[] => {
      const id = ids.get(t.id);
      if (!id) return [];
      const copy: Topic = { ...t, id, groupIds: [], createdAt: now, updatedAt: now };
      if (top.has(t.id)) return [{ ...copy, title: freeTitle(t.title), parentId: to, sortOrder: null, archivedAt: null }];
      return [{ ...copy, parentId: (t.parentId && ids.get(t.parentId)) || to }];
    });
    const newIdeas = state.ideas.flatMap((x): Idea[] => {
      if (x.ownerId !== owner || !(top.has(x.id) || inTree(x))) return [];
      const id = uid();
      ids.set(x.id, id);
      const copy: Idea = { ...x, id, createdAt: now, updatedAt: now };
      if (x.photos) copy.photos = [...x.photos];
      if (top.has(x.id)) return [{ ...copy, topicId: to, sortOrder: null }];
      return [{ ...copy, topicId: (x.topicId && ids.get(x.topicId)) || to }];
    });
    topics = [...state.topics, ...newTopics];
    ideas = [...newIdeas, ...state.ideas];
    placed = placed.flatMap((id) => ids.get(id) ?? []);
  }

  if (anchor !== undefined) {
    const after = change.before === undefined;
    const arranged = arrange({ topics, ideas }, placed, anchor, after, topicHere, ideaHere);
    topics = arranged.topics;
    ideas = arranged.ideas;
  }
  const next = { topics: keep(state.topics, topics), ideas: keep(state.ideas, ideas) };
  const first = placed[0];
  return change.kind === 'copy' && first ? { ...next, id: first } : next;
}
