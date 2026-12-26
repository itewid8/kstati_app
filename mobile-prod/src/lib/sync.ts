/**
 * Синхронизация с сервером. Телефон — главный для своих правок, сервер — для общего.
 *
 * 1. Любая правка дел, «Смотреть» и своих хотелок в хранилище сама превращается в операцию
 *    (сравниваем списки до и после) и встаёт в очередь outbox. Группы и профиль ставят операции явно.
 * 2. Очередь отправляется пачкой на POST /ops; нет связи — лежит и ждёт (очередь сохраняется на телефоне).
 * 3. Когда очередь пуста — POST /sync: сервер присылает группы и людей, а записи — только там,
 *    где ревизия поменялась. Группы, по которым есть неотправленные правки, не перезаписываем.
 *    Разбор ответа и слияние — remote.ts (чистый модуль, с тестами); неизменённые данные сохраняют ссылки.
 * 4. Операции, которые наш сервер окончательно отверг (JSON с кодом ошибки: 4xx на пачку или ok:false в ответе),
 *    не держат очередь: плохая находится делением пачки и уходит в карантин (quarantine.ts) — не теряется,
 *    временные отказы повторяются один раз после удачной синхронизации. Всё остальное (нет связи, таймаут, 5xx,
 *    страница прокси или VPN вместо нашего JSON) — пачка ждёт в очереди и повторяется (http.ts).
 * Когда: при запуске, при возвращении в приложение, раз в 15 секунд, пока оно открыто, сразу после правки,
 * после ошибки — с растущей паузой, и при включении / выключении VPN (Android).
 */
import { AppState, Platform } from 'react-native';
import { pendingMove, watchFields } from './film';
import { isVpnActive } from '../../modules/kstati-net';
import { failCode, failKind, opsResults } from './http';
import { ApiError, NetError, request, type Op } from './net';
import { flushOutbox } from './outbox';
import { ideaOp, opKey, type TaskOp } from './ops';
import { checkedSync, isEmptyPatch, mergePull } from './remote';
import { flushStorage, onStorageFailure, storageFailed } from './storage';
import { applyRemote, busy, DEMO, isApplyingRemote, syncHooks, undoHoldLeft, useStore } from './store';
import type { Activity, ID, Link, ReminderSettings, Task, TaskReminderOverride, Topic, WatchItem, Wish } from './types';
import { PERSONAL } from './visibility';

/** Изменения личных напоминаний → операция prefs (только то, что поменялось) */
function prefsOp(
  before: { reminders: ReminderSettings; overrides: Record<ID, TaskReminderOverride> },
  after: { reminders: ReminderSettings; overrides: Record<ID, TaskReminderOverride> },
): Op | null {
  const op: Extract<Op, { op: 'prefs' }> = { op: 'prefs' };
  if (before.reminders !== after.reminders) op.reminders = after.reminders;
  if (before.overrides !== after.overrides) {
    const changed: Record<string, string[] | null> = {};
    for (const [id, v] of Object.entries(after.overrides)) if (before.overrides[id] !== v) changed[id] = v;
    for (const id of Object.keys(before.overrides)) if (!(id in after.overrides)) changed[id] = null;
    if (Object.keys(changed).length) op.overrides = changed;
  }
  return op.reminders || op.overrides ? op : null;
}

/* ---------- правки в хранилище → операции ---------- */

type TaskPut = Extract<Op, { op: 'task.put' }>;

const taskOp = (t: Task): TaskPut => ({
  op: 'task.put',
  task: {
    id: t.id,
    groupId: t.groupId,
    ...(t.createdBy && { ownerId: t.createdBy }),
    // Видимость шлём только своих дел: сервер чужую всё равно не примет
    ...(t.createdBy === useStore.getState().me?.id && { only: !!t.only, share: t.share ?? {} }),
    title: t.title,
    date: t.date,
    time: t.time,
    note: t.note ?? '',
    doneAt: t.doneAt,
    repeat: t.repeat ?? null,
    doneDates: t.doneDates ?? [],
    skipDates: t.skipDates ?? [],
    reminders: t.reminders ?? null,
    endDate: t.endDate ?? null,
    endTime: t.endTime ?? null,
    people: t.people ?? [],
    parentId: t.parentId ?? null,
    kind: t.kind ?? 'task',
    celebrant: t.kind === 'birthday' ? (t.celebrant ?? null) : null,
    ...(t.ext !== undefined && t.createdBy === useStore.getState().me?.id && { ext: t.ext }),
    // Происхождение выделенного раза серии (только своё дело): нет — не шлём, null — снять
    ...(t.seriesOrigin !== undefined &&
      t.createdBy === useStore.getState().me?.id && {
        seriesOrigin: t.seriesOrigin && { id: t.seriesOrigin.id, date: t.seriesOrigin.date },
      }),
  },
});
const watchOp = (w: WatchItem, outbox: readonly Op[]): Op => {
  const afterMove = pendingMove(outbox, w.id);
  return { op: 'watch.put', watch: watchFields(w), ...(afterMove && { afterMove }) };
};
const wishOp = (w: Wish): Op => ({ op: 'wish.put', wish: { id: w.id, title: w.title, note: w.note, link: w.link, receivedAt: w.receivedAt } });
// archivedAt уходит, только если его трогали: чужие правки его не стирают
const topicOp = (t: Topic, old?: Topic): Op => ({
  op: 'topic.put',
  topic: {
    id: t.id,
    title: t.title,
    groupIds: t.groupIds,
    body: t.body ?? '',
    ...(t.archivedAt !== undefined && { archivedAt: t.archivedAt }),
    // Поле было и пропало (например, отмена) — явно сбрасываем; не было и нет — не шлём
    ...((t.parentId !== undefined || !!old?.parentId) && { parentId: t.parentId ?? null }),
    ...((t.sortOrder !== undefined || typeof old?.sortOrder === 'number') && { sortOrder: t.sortOrder ?? null }),
  },
});

/** Папки-предки раньше потомков: сервер должен уже знать родителя. Цикл в данных не зацикливает */
function parentsFirst(topics: readonly Topic[]): Topic[] {
  const byId = new Map(topics.map((t) => [t.id, t] as const));
  const done = new Set<string>();
  const out: Topic[] = [];
  for (const t of topics) {
    const chain: Topic[] = [];
    let cur: Topic | undefined = t;
    while (cur && !done.has(cur.id)) {
      done.add(cur.id);
      chain.push(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    out.push(...chain.reverse());
  }
  return out;
}
const linkOp = (l: Link): Op => ({ op: 'link.put', link: { id: l.id, a: l.a, b: l.b } });

/* ---------- base правки дела: от какого состояния на сервере она считается ---------- */

const withBase = (op: TaskPut, base: TaskOp | null | undefined): TaskPut => (base === undefined ? op : { ...op, base });

/** Операция той же записи в очереди (ещё не отправленная или в полёте) */
const pendingOf = (outbox: readonly Op[], id: ID): Op | undefined => outbox.find((o) => opKey(o) === `item:${id}`);

/**
 * base правки дела: null — создание, объект — снимок до правки (без вложенных base),
 * undefined — только если в очереди лежит старая операция без base (снимок сервера неизвестен)
 */
function taskBase(t: Task, old: Task | undefined, outbox: readonly Op[]): TaskOp | null | undefined {
  const pending = pendingOf(outbox, t.id);
  // Повторная правка ещё не отправленного (или в полёте): base первоначальный, null — по-прежнему создание
  if (pending?.op === 'task.put') return pending.base;
  if (pending?.op === 'item.delete') {
    // Удаление отменили до отправки: восстановленное считается от base удаления (null — создание так и не ушло)
    if ('base' in pending) return pending.base;
    // Старая очередь без base: удаление не ушло, дело на сервере — каким его удаляли
    return taskOp(t).task;
  }
  return old ? taskOp(old).task : null;
}

function diff<T extends { id: string }>(before: T[], after: T[], put: (x: T, old: T | undefined) => Op, del: (x: T) => Op): Op[] {
  if (before === after) return [];
  const prev = new Map(before.map((x) => [x.id, x]));
  const ops: Op[] = [];
  for (const x of after) {
    // Объекты в хранилище не меняются на месте: другая ссылка — значит, запись изменили
    const old = prev.get(x.id);
    if (old !== x) ops.push(put(x, old));
    prev.delete(x.id);
  }
  for (const x of prev.values()) ops.push(del(x));
  return ops;
}

// Восстановление целого плана может вернуть сначала подзадачу. До слияния с очередью
// отправляем обычные дела, затем подзадачи, затем удаления. Внутри групп порядок остаётся прежним.
const taskOrder = (o: Op) => o.op !== 'task.put' ? 2 : o.task.parentId ? 1 : 0;

useStore.subscribe((s, p) => {
  if (isApplyingRemote() || DEMO || !s.session || s.session !== p.session) return;
  const meId = s.me?.id;
  const outbox = s.outbox;
  const ops = [
    ...diff(
      p.tasks,
      s.tasks,
      (t, old) => withBase(taskOp(t), taskBase(t, old, outbox)),
      (t) => {
        // base удаления лежит в очереди: от него сервер проверяет удаление и от него считается восстановленное до отправки
        const base = taskBase(t, t, outbox);
        return {
          op: 'item.delete',
          groupId: t.groupId,
          id: t.id,
          ...(t.createdBy && { ownerId: t.createdBy }),
          ...(base !== undefined && { base }),
        };
      },
    ).sort((a, b) => taskOrder(a) - taskOrder(b)),
    ...diff(p.watch, s.watch, (w) => watchOp(w, outbox), (w) => {
      const afterMove = pendingMove(outbox, w.id);
      return { op: 'item.delete', groupId: w.groupId, id: w.id, ...(afterMove && { afterMove }) };
    }),
    ...diff(
      p.wishes.filter((w) => w.ownerId === meId),
      s.wishes.filter((w) => w.ownerId === meId),
      wishOp,
      (w) => ({ op: 'wish.delete', id: w.id }),
    ),
    // Сначала темы: новая идея может ссылаться на только что созданную тему
    ...diff(
      p.topics.filter((t) => t.ownerId === meId),
      parentsFirst(s.topics.filter((t) => t.ownerId === meId)),
      topicOp,
      (t) => ({ op: 'topic.delete', id: t.id }),
    ),
    ...diff(
      p.ideas.filter((i) => i.ownerId === meId),
      s.ideas.filter((i) => i.ownerId === meId),
      (idea, old) => ideaOp(idea, old, outbox),
      (i) => ({ op: 'idea.delete', id: i.id }),
    ),
    // Связи — последними: записи, которые они связывают, должны уже быть на сервере
    ...diff(p.links, s.links, linkOp, (l) => ({ op: 'link.delete', id: l.id, ownerId: l.ownerId })),
  ];
  const prefs = prefsOp(p, s);
  if (prefs) ops.push(prefs);
  // Записи групп, из которых ушли (выход, исключение) — удалять на сервере не нужно, это делает сервер
  // (дела живут в личном календаре владельца — их удаление отправляем всегда, кроме чужих из ушедших групп)
  const alive = new Set([...s.groups.map((g) => g.id), PERSONAL]);
  const filtered = ops.filter((o) => o.op !== 'item.delete' || alive.has(o.groupId) || o.ownerId === meId);
  if (filtered.length) s.queue(filtered);
});

/* ---------- отправка и получение ---------- */

type Session = ReturnType<typeof useStore.getState>['session'];
/** Текущий цикл и сессия, к которой он привязан (по ссылке) */
let run: { session: Session; again: boolean; p: Promise<void> } | null = null;
let failures = 0;
/** Сессия, чьи операции сервер принял после последнего обновления ленты: лента обновится один раз мимо кеша */
let opsSentBy: Session | undefined;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** Синхронизацию остановили (cleanup startSync): старые циклы таймеры не ставят */
let stopped = false;

/** Размер пачки: после таймаута уменьшаем (медленный VPN не успевает передать 100 операций), после успеха — снова 100 */
const BATCH_MAX = 100;
let batchSize = BATCH_MAX;

/**
 * Сервер принял правку дела, а в очереди её уже сменила более свежая (сделана, пока запрос был в полёте):
 * свежая теперь считается от подтверждённого — task принятой task.put, null после удаления.
 * Не подтвердили — у свежей остаётся первоначальный base. Новые объекты и новая очередь: старые операции не меняем
 */
function rebaseConfirmed(confirmed: readonly Op[]): void {
  const before = useStore.getState().outbox;
  let outbox = before;
  for (const op of confirmed) {
    if (op.op !== 'task.put' && op.op !== 'item.delete') continue;
    const id = op.op === 'task.put' ? op.task.id : op.id;
    const base = op.op === 'task.put' ? op.task : null;
    const i = outbox.findIndex((o) => opKey(o) === `item:${id}`);
    const newer = i < 0 ? undefined : outbox[i];
    // Не сменили: уйдёт из очереди как отправленная
    if (newer === op) continue;
    // Удаление дела с base (не legacy и не «Смотреть») — как и правка: считается от подтверждённого
    if (newer?.op === 'task.put' || (newer?.op === 'item.delete' && 'base' in newer)) {
      const next: Op = { ...newer, base };
      outbox = outbox.map((o, j) => (j === i ? next : o));
    }
  }
  if (outbox !== before) useStore.setState({ outbox });
}

/**
 * Сервер отверг операцию: локальное могло разойтись с ним — следующий pull забирает всё заново (полная сверка).
 * Как с сервера: сброс ревизий не превращается в операции, отклонённое в очередь не возвращается
 */
function resetRevs(): void {
  applyRemote(() => useStore.setState({ revs: { groups: {}, owners: {} }, ideaRevs: {} }));
}

/** Отправка, привязанная к сессии: после смены сессии чужие операции не читаем, не шлём и не трогаем */
function flush(token: string, alive: () => boolean, held: () => number, blocked: () => boolean, sent: () => void = () => {}): Promise<void> {
  // Операция ещё в очереди (не заменена новой правкой той же записи) — только её есть смысл карантинить
  const pending = (op: Op) => useStore.getState().outbox.includes(op);
  return flushOutbox<Op>({
    // Висит «ВЕРНУТЬ» или идёт прямая отправка этой сессии — новые пачки не берём, дождёмся конца
    read: () => (alive() && held() <= 0 && !blocked() ? useStore.getState().outbox : []),
    send: async (batch) => {
      if (!alive()) throw new Error('stale session');
      // Ответ не того вида (страница прокси с кодом 200, обрыв) — NetError: пачка остаётся в очереди
      const raw = await request<unknown>('/ops', { token, body: { ops: batch }, timeoutMs: 30_000 });
      if (!alive()) throw new Error('stale session');
      const confirmed: Op[] = [];
      const results = opsResults(raw, batch.length);
      // Отказ любой операции — до разбора сбрасываем ревизии: следующий pull сверит всё с сервером
      if (results.some((r) => !r.ok)) resetRevs();
      results.forEach((r, i) => {
        const op = batch[i];
        if (!op) return;
        if (r.ok) {
          confirmed.push(op);
          return;
        }
        if (!pending(op)) return;
        console.warn('Операция отклонена сервером — в карантин', op.op);
        useStore.getState().quarantineOp(op, r.error ?? 'unknown');
      });
      // Принятые, которые уже сменила свежая правка: её base — подтверждённое состояние
      rebaseConfirmed(confirmed);
      if (confirmed.length) sent();
    },
    // Убираем отправленное (пока шёл запрос, в конец могли добавиться новые операции) и сразу пишем на диск
    remove: (done) => {
      if (!alive()) return;
      useStore.getState().outboxSent(done);
      flushStorage();
    },
    // Сессия сменилась — пачку не делим и не карантиним: ошибка просто завершает старый цикл
    classify: (e) => (alive() ? failKind(e) : 'retry'),
    onReject: (op, e) => {
      if (!alive()) return;
      resetRevs();
      if (!pending(op)) return;
      console.warn('Сервер не принял операцию — в карантин', op.op, e instanceof ApiError ? e.status : 'error');
      useStore.getState().quarantineOp(op, failCode(e));
    },
    // Вложения ограничены 180 КБ на заметку. Не превышаем лимит тела запроса в 2 МБ.
    batchSize: useStore.getState().outbox.some((op) => op.op === 'idea.put' && op.idea.photos?.length) ? 6 : batchSize,
  });
}

/* ---------- частота фоновой синхронизации ---------- */

/** Сколько синхронизаций подряд ничего не принесли */
let quiet = 0;

/**
 * Пауза до следующей фоновой синхронизации: пока что-то меняется — 15 с; минуту тишины — 30 с; дольше — 60 с.
 * Своя правка, возвращение в приложение и любое новое с сервера возвращают 15 с
 */
export const pollDelay = (quietRuns: number): number => (quietRuns < 4 ? 15_000 : quietRuns < 8 ? 30_000 : 60_000);

/** false — ответ не применён: сменилась сессия или, пока ждали, в очереди появилась новая правка */
async function pull(session: Session, token: string): Promise<boolean> {
  const s0 = useStore.getState();
  const outbox0 = s0.outbox;
  const raw = await request<unknown>('/sync', { token, body: { ...s0.revs, ideas: s0.ideaRevs } });
  const s = useStore.getState();
  if (s.session !== session) return false; // пока ждали — вышли или вошёл другой
  // Плохой ответ (не тот вид) — NetError: повтор позже, данные не трогаем
  const remote = checkedSync(raw, s.me?.id ?? '');
  // Пока ждали, появилась своя правка или началась прямая отправка: ответ её не учитывает — не применяем
  if (s.outbox !== outbox0 || busy(session)) return false;
  const { patch, uploadPrefs } = mergePull(s, remote);
  // Ничего не поменялось — не трогаем хранилище: ни перерисовок, ни записи на диск
  if (!isEmptyPatch(patch)) {
    quiet = 0;
    applyRemote(() => useStore.setState(patch));
    // Группы изменились — из ленты уходят события, к которым больше нет доступа
    if (useStore.getState().groups !== s.groups) useStore.getState().mergeActivity([]);
    flushStorage();
  } else quiet++;
  if (uploadPrefs) {
    const cur = useStore.getState();
    cur.queue([{ op: 'prefs', reminders: cur.reminders, overrides: Object.fromEntries(Object.entries(cur.overrides)) }]);
  }
  return true;
}

/** Отправить очередь и забрать новое. Повторные вызовы во время работы склеиваются и ждут общего окончания */
export function syncNow(): Promise<void> {
  if (DEMO) return Promise.resolve();
  const session = useStore.getState().session;
  // Склеиваем только внутри одной сессии: новая сессия запускается сразу, старый цикл оборвётся сам
  if (run && run.session === session) {
    run.again = true;
    return run.p;
  }
  const r: NonNullable<typeof run> = { session, again: false, p: Promise.resolve() };
  run = r;
  r.p = (async () => {
    try {
      // После ошибки или ожидания «ВЕРНУТЬ» сразу не повторяем: повтор назначен таймером (без сетевого шторма)
      for (let go = true; go && useStore.getState().session === session; ) {
        r.again = false;
        go = (await syncOnce(session)) && r.again;
      }
    } finally {
      if (run === r) run = null;
    }
  })();
  return r.p;
}

/** Один проход для своей сессии. true — прошёл успешно */
async function syncOnce(session: Session): Promise<boolean> {
  const token = session?.token;
  if (!token) return false;
  const alive = () => useStore.getState().session === session;
  const held = () => undoHoldLeft(useStore.getState().undo);
  // Таймер ставит только живой цикл и только пока синхронизация запущена
  const later = (ms: number) => {
    if (stopped || !alive()) return;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void syncNow();
    }, ms);
  };
  // Идёт прямая отправка правки этой сессии — ждём: по её окончании синхронизацию запустит kick
  if (busy(session)) return false;
  // Висит «ВЕРНУТЬ» — ждём её конца: удалённое и отмеченное уходят на сервер, только когда их уже не вернут
  const hold = held();
  if (hold > 0) {
    later(hold + 50);
    return false;
  }
  try {
    await flush(token, alive, held, () => busy(session), () => {
      opsSentBy = session;
    });
    if (!alive()) return false;
    batchSize = BATCH_MAX;
    // Началась прямая отправка — pull после её ответа (она сама запустит синхронизацию)
    if (busy(session)) return false;
    // Пока отправляли, добавились правки с «ВЕРНУТЬ» — ждём её конца, pull после их отправки
    const left = held();
    if (left > 0 && useStore.getState().outbox.length) {
      later(left + 50);
      return false;
    }
    const fresh = await pull(session, token);
    if (!alive()) return false;
    if (!fresh) {
      // Ответ устарел из-за новой правки — ещё проход этой же сессии
      if (run && run.session === session) run.again = true;
      return true;
    }
    failures = 0;
    // Успех: старый повтор после ошибки больше не нужен
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    useStore.getState().setNet('ok');
    // Отказы, которые бывают из-за гонки (группу ещё не создали), — один раз снова в очередь
    useStore.getState().retryQuarantined();
    // Сервер принял свои правки — их события забираем сразу, один раз мимо минутного кеша
    const afterOps = opsSentBy === session;
    if (afterOps) opsSentBy = undefined;
    await fetchActivity(false, afterOps);
    return true;
  } catch (e) {
    if (!alive()) return false; // старый цикл: ни net, ни выхода, ни таймеров
    const kind = failKind(e);
    if (kind === 'auth') {
      // Токен больше не действует — выходим (неотправленное откладывается до входа), экраны по authLost переводят на вход
      useStore.getState().authExpired();
    } else if (kind === 'retry') {
      if (e instanceof NetError && e.message === 'timeout') batchSize = Math.max(10, Math.floor(batchSize / 2));
      failures++;
      useStore.getState().setNet('offline');
      // Повтор с растущей паузой: 5 с, 10 с … до минуты
      later(Math.min(60_000, 5_000 * 2 ** Math.min(failures - 1, 4)));
    } else {
      console.warn('Синхронизация: сбой', e instanceof ApiError ? e.status : e instanceof Error ? e.name : typeof e);
    }
    return false;
  }
}

/* ---------- лента активности ---------- */

/** Лента текущей сессии: когда забирали и запрос в полёте. Другая сессия (вышли и вошли) — свой счёт */
let activity: { session: Session; at: number; p: Promise<void> | null; full: boolean; again: boolean } | null = null;

/**
 * Забрать новые записи ленты вместе со своими (own=1), только свежее последней известной.
 * Первый удачный запрос сессии — без since: старая лента приходила без своих событий, их нужно добрать.
 * Не чаще раза в минуту; force — сразу (открыли ленту, потянули вниз); afterOps — сервер принял свои правки:
 * один раз мимо кеша (запрос уже в полёте — один повтор после него). Ошибки ленты молча пропускаем.
 */
export function fetchActivity(force = false, afterOps = false): Promise<void> {
  const s = useStore.getState();
  const session = s.session;
  const token = session?.token;
  if (DEMO || !token) return Promise.resolve();
  if (!activity || activity.session !== session) activity = { session, at: 0, p: null, full: false, again: false };
  const a = activity;
  // Запрос этой сессии уже идёт — второй не шлём, ждём тот же; он мог уйти раньше своих правок — тогда один повтор
  if (a.p) {
    if (afterOps) a.again = true;
    return a.p;
  }
  if (!force && !afterOps && Date.now() - a.at < 60_000) return Promise.resolve();
  a.at = Date.now();
  const since = a.full ? s.activity[0]?.id : undefined;
  const p: Promise<void> = request<{ events: Activity[] }>(`/activity?own=1${since ? `&since=${encodeURIComponent(since)}` : ''}`, { token })
    .then((r) => {
      if (useStore.getState().session !== session) return;
      useStore.getState().mergeActivity(r.events, true);
      a.full = true;
    })
    .catch(() => {
      /* нет связи или лента ещё не готова на сервере */
    })
    .finally(() => {
      if (a.p !== p) return;
      a.p = null;
      if (a.again && activity === a && useStore.getState().session === session) {
        a.again = false;
        void fetchActivity(false, true);
      }
    });
  a.p = p;
  return p;
}

/** Запуск: из корневого экрана. Возвращает функцию остановки */
export function startSync(): () => void {
  if (DEMO) return () => {};
  stopped = false;
  let kickTimer: ReturnType<typeof setTimeout> | null = null;
  syncHooks.kick = () => {
    quiet = 0;
    if (kickTimer) clearTimeout(kickTimer);
    kickTimer = setTimeout(syncNow, 400);
    // Своя правка — снова частая синхронизация: ответы других придут быстрее
    if (active) schedule();
  };
  let poll: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (poll) clearTimeout(poll);
    poll = setTimeout(() => {
      poll = null;
      void syncNow().finally(() => {
        if (active) schedule();
      });
    }, pollDelay(quiet));
  };
  let active = false;
  // VPN включили или выключили — связь с сервером могла появиться: очередь отправляем сразу, без паузы
  let vpn = isVpnActive();
  let vpnTimer: ReturnType<typeof setInterval> | null = null;
  const checkVpn = () => {
    const now = isVpnActive();
    if (now === vpn) return;
    vpn = now;
    failures = 0;
    syncNow();
  };
  const onActive = () => {
    failures = 0;
    quiet = 0;
    active = true;
    vpn = isVpnActive();
    syncNow();
    schedule();
    if (!vpnTimer) vpnTimer = setInterval(checkVpn, 5_000);
  };
  const onBackground = () => {
    active = false;
    if (poll) clearTimeout(poll);
    poll = null;
    if (vpnTimer) clearInterval(vpnTimer);
    vpnTimer = null;
  };
  // Web: связь вернулась — при активном приложении повторяем сразу, не дожидаясь паузы (без типов DOM)
  type Target = { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
  const web = Platform.OS === 'web' ? (globalThis as unknown as Target) : null;
  const onOnline = () => {
    if (!active) return;
    failures = 0;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    void syncNow();
  };
  web?.addEventListener?.('online', onOnline);
  const sub = AppState.addEventListener('change', (st) => {
    if (st === 'active') return onActive();
    onBackground();
    // iOS может остановить приложение сразу после ухода в фон: отложенная запись на диск не успела бы
    if (st === 'background' || st === 'inactive') flushStorage();
  });
  // Запись на диск не удалась: одно сообщение за период сбоя и повтор записи, пока не получится.
  // Сообщение не перекрывает «ВЕРНУТЬ»; таймер один и ставится до записи — новые сбои его не множат (без циклов)
  let storageWarned = false;
  let storageTimer: ReturnType<typeof setTimeout> | null = null;
  const warnStorage = () => {
    if (storageWarned || useStore.getState().undo?.restore) return;
    storageWarned = true;
    useStore.getState().notice('Не удаётся сохранить данные на телефоне — пробуем ещё');
  };
  const retryStorage = () => {
    storageTimer = null;
    if (stopped) return;
    // Записалось (этой или другой записью) — период сбоя кончился
    if (!storageFailed()) {
      storageWarned = false;
      return;
    }
    storageTimer = setTimeout(retryStorage, 10_000);
    warnStorage();
    flushStorage();
  };
  const offStorage = onStorageFailure(() => {
    if (stopped || storageTimer) return;
    storageTimer = setTimeout(retryStorage, 10_000);
    warnStorage();
  });
  if (storageFailed()) storageTimer = setTimeout(retryStorage, 0);
  onActive();
  return () => {
    stopped = true;
    sub.remove();
    offStorage();
    if (storageTimer) clearTimeout(storageTimer);
    storageTimer = null;
    web?.removeEventListener?.('online', onOnline);
    onBackground();
    if (kickTimer) clearTimeout(kickTimer);
    kickTimer = null;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    syncHooks.kick = () => {};
  };
}
