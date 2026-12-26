/**
 * Операции изменения данных (POST /ops) и ключ записи для очереди. Чистый модуль: без Expo и хранилища,
 * его подключают и net.ts, и тесты синхронизации.
 */
import type { GroupCategory, ID, Idea, LinkRef, PersonColor, ReminderSettings, Repeat, SeriesOrigin } from './types';

export type GroupAccessChoice = { selectOnly: boolean; marks: Record<ID, boolean> };
export type GroupPreview = GroupAccessChoice & {
  id: ID; name: string; category: GroupCategory; count: number; member: boolean;
};

export type TaskOp = {
  id: string;
  groupId: string;
  /** Чьё дело (для чужого — владелец) и видимость (сервер берёт её только от владельца) */
  ownerId?: string;
  only?: boolean;
  share?: Record<string, boolean>;
  title: string;
  date: string | null;
  time: string | null;
  note?: string;
  doneAt: string | null;
  repeat: Repeat | null;
  doneDates: string[];
  skipDates: string[];
  reminders: string[] | null;
  endDate: string | null;
  endTime: string | null;
  people: string[];
  parentId: string | null;
  kind?: 'task' | 'birthday' | 'important' | 'trip';
  celebrant?: { id?: string; name: string } | null;
  /** Откуда перенесено (только своё дело); нет поля — сервер оставляет как было */
  ext?: { cal: string; id: string; h: string } | null;
  /** Выделенный раз серии: id серии и исходная дата (только своё дело); null — снять; нет поля — как было */
  seriesOrigin?: SeriesOrigin | null;
};
export type WatchOp = {
  id: string;
  groupId: string;
  title: string;
  kind: string | null;
  genres: string[];
  origin: string | null;
  year: number | null;
  watchedAt: string | null;
};
/** giftedBy новый клиент не шлёт: сервер хранит скрытую отметку сам (тип — для полноты) */
type WishOp = { id: string; title: string; note: string; link: string; receivedAt: string | null; giftedBy?: ID | null };

export type Op =
  /** base: снимок дела до правки (объект — обновление), null — создание, нет поля — только старая очередь (legacy) */
  | { op: 'task.put'; task: TaskOp; base?: TaskOp | null }
  /** afterMove: moveId переноса, после которого сделана правка, — не заменяет операции до него */
  | { op: 'watch.put'; watch: WatchOp; afterMove?: string }
  /** Перенос фильма между группами: base — до переноса, watch — после; afterMove — предыдущий перенос в очереди */
  | { op: 'watch.move'; moveId: string; base: WatchOp; watch: WatchOp; afterMove?: string }
  /** base (только для дел): снимок дела на сервере (объект — проверить неизменность), null — создание не ушло; нет поля — legacy или «Смотреть» */
  | { op: 'item.delete'; groupId: string; id: string; ownerId?: string; base?: TaskOp | null; afterMove?: string }
  | { op: 'wish.put'; wish: WishOp }
  | { op: 'wish.delete'; id: string }
  /** Подарок чужой хотелки: снять может только подаривший */
  | { op: 'wish.gift'; ownerId: ID; id: ID; gifted: boolean }
  /** archivedAt: строка — в архив, null — из архива, нет поля — не трогать */
  | { op: 'topic.put'; topic: { id: string; title: string; groupIds: string[]; body?: string; archivedAt?: string | null; parentId?: string | null; sortOrder?: number | null } }
  | { op: 'topic.delete'; id: string }
  | { op: 'idea.put'; idea: { photos?: string[]; id: string; topicId: string | null; text: string; sortOrder?: number | null } }
  | { op: 'idea.delete'; id: string }
  /** Связь записей; убрать может связавший или участник общей с ним группы */
  | { op: 'link.put'; link: { id: string; a: LinkRef; b: LinkRef } }
  | { op: 'link.delete'; id: string; ownerId: ID }
  | { op: 'group.create'; group: { id: string; name: string; category: string }; access?: GroupAccessChoice }
  | { op: 'group.preview'; code: string }
  | { op: 'group.accept'; code: string; id: ID; access: GroupAccessChoice }
  | { op: 'group.access'; id: ID; previous: GroupAccessChoice; access: GroupAccessChoice }
  | { op: 'group.update'; id: string; name?: string; category?: string }
  | { op: 'group.join'; code: string }
  | { op: 'group.leave'; id: string }
  | { op: 'group.admin'; id: string; userId: string; admin: boolean }
  | { op: 'group.remove'; id: string; userId: string }
  /** Мой режим в группе: true — «Только выбранные» */
  | { op: 'group.mode'; id: string; selectOnly: boolean }
  | { op: 'profile'; name?: string; nick?: string | null; gender?: 'm' | 'f' | null; color?: PersonColor | null; avatar?: string | null }
  /** Личные напоминания: по умолчанию и для отдельных дел (null — убрать своё) */
  | { op: 'prefs'; reminders?: ReminderSettings; overrides?: Record<string, string[] | null> };

/** Текст не должен перетирать вложения с другого устройства. В очереди новая правка
 * может заменить ещё не отправленное добавление или удаление фото. */
export function ideaOp(i: Idea, old: Idea | undefined, queue: readonly Op[]): Extract<Op, { op: 'idea.put' }> {
  const pending = queue.some((o) => o.op === 'idea.put' && o.idea.id === i.id && o.idea.photos !== undefined);
  const photos = i.photos !== old?.photos || pending ? { photos: i.photos ?? [] } : {};
  // Порядок был и пропал (например, отмена) — явно сбрасываем; не было и нет — поле не шлём
  const order = i.sortOrder !== undefined || typeof old?.sortOrder === 'number' ? { sortOrder: i.sortOrder ?? null } : {};
  return { op: 'idea.put', idea: { id: i.id, topicId: i.topicId, text: i.text, ...photos, ...order } };
}

export type OpResult = { ok: boolean; error?: string; message?: string; [k: string]: unknown };

/** Ключ записи, которую меняет операция: повторная правка той же записи заменяет прежнюю в очереди */
export function opKey(o: Op): string | null {
  switch (o.op) {
    case 'task.put':
      return `item:${o.task.id}`;
    case 'watch.put':
      return o.afterMove ? `after:${o.afterMove}/${o.watch.id}` : `item:${o.watch.id}`;
    case 'watch.move':
      return `move:${o.moveId}`;
    case 'item.delete':
      return o.afterMove ? `after:${o.afterMove}/${o.id}` : `item:${o.id}`;
    case 'wish.put':
      return `wish:${o.wish.id}`;
    case 'wish.delete':
      return `wish:${o.id}`;
    case 'wish.gift':
      return `gift:${o.ownerId}/${o.id}`;
    case 'topic.put':
      return `topic:${o.topic.id}`;
    case 'topic.delete':
      return `topic:${o.id}`;
    case 'idea.put':
      return `idea:${o.idea.id}`;
    case 'idea.delete':
      return `idea:${o.id}`;
    case 'link.put':
      return `link:${o.link.id}`;
    case 'link.delete':
      return `link:${o.id}`;
    default:
      return null;
  }
}
