/**
 * Отправка очереди правок пачками (POST /ops). Чистый модуль: запрос, очередь и разбор ошибок передаются снаружи.
 *
 * Ошибка запроса:
 *   auth   — токен не действует (401 нашего сервера): пробрасываем (выход из аккаунта, очередь откладывается);
 *   retry  — нет связи, таймаут, 5xx, 408, 429, ответ не нашего сервера (страница прокси/VPN): пробрасываем,
 *            пачка остаётся в очереди до следующей попытки;
 *   reject — наш сервер отверг пачку (JSON с кодом, 400, 409, 422 и прочие 4xx): делим пополам, пока не найдём плохую операцию;
 *            её убираем из очереди (onReject — в журнал и карантин), остальное отправляется.
 * Раньше любая 4xx оставляла пачку в очереди навсегда, и синхронизация вставала: pull не шёл, пока очередь не пуста.
 */

export type FailKind = 'auth' | 'retry' | 'reject';

export type OutboxDeps<O> = {
  /** Текущая очередь */
  read: () => readonly O[];
  /** Отправить пачку; ошибка — исключение */
  send: (batch: O[]) => Promise<void>;
  /** Убрать из очереди отправленное (по ссылке: пока шёл запрос, в конец могли добавиться новые операции) */
  remove: (done: readonly O[]) => void;
  classify: (e: unknown) => FailKind;
  /** Операция, которую сервер не принимает: в журнал, из очереди её уберёт remove */
  onReject: (op: O, e: unknown) => void;
  batchSize?: number;
};

async function sendSplit<O>(batch: O[], d: OutboxDeps<O>): Promise<void> {
  try {
    await d.send(batch);
  } catch (e) {
    if (d.classify(e) !== 'reject') throw e;
    if (batch.length === 1) {
      d.onReject(batch[0] as O, e);
      d.remove(batch);
      return;
    }
    const mid = Math.ceil(batch.length / 2);
    await sendSplit(batch.slice(0, mid), d);
    await sendSplit(batch.slice(mid), d);
    return;
  }
  d.remove(batch);
}

/** Отправить всю очередь. Пробрасывает только auth и retry */
export async function flushOutbox<O>(d: OutboxDeps<O>): Promise<void> {
  const size = d.batchSize ?? 100;
  for (;;) {
    const outbox = d.read();
    if (!outbox.length) return;
    await sendSplit(outbox.slice(0, size), d);
    // Защита от бесконечного цикла: отправленное должно было уйти из очереди
    if (d.read()[0] === outbox[0]) return;
  }
}

/* ---------- постановка в очередь ---------- */

export type EnqueueDeps<O> = {
  read: () => readonly O[];
  /** Записать новую очередь в состояние */
  write: (outbox: O[]) => void;
  /** Сохранить на диск сейчас, не дожидаясь отложенной записи: приложение могут закрыть сразу после правки */
  persistNow: () => void;
  /** Запустить отправку */
  kick: () => void;
  /** Ключ записи: новая правка той же записи заменяет прежнюю, ещё не отправленную */
  keyOf: (o: O) => string | null;
};

/**
 * Поля правки *.put, которые ссылаются на другие записи (группа, родитель, серия, тема, концы связи).
 * Пока они те же, что у прежней правки, всё нужное уже стоит в очереди до неё — новая правка может занять её место
 */
const PUT_REFS: Record<string, readonly [string, readonly string[]]> = {
  'task.put': ['task', ['groupId', 'parentId', 'seriesOrigin']],
  'watch.put': ['watch', ['groupId']],
  'wish.put': ['wish', []],
  'topic.put': ['topic', ['groupIds', 'parentId']],
  'idea.put': ['idea', ['topicId']],
  'link.put': ['link', ['a', 'b']],
};

/** Имя операции *.put (task.put, topic.put…) или null: у прочих операций — прежнее поведение очереди */
function putName(o: unknown): string | null {
  if (!o || typeof o !== 'object') return null;
  const name = (o as { op?: unknown }).op;
  return typeof name === 'string' && name.endsWith('.put') ? name : null;
}

/** Ссылки правки *.put строкой для сравнения; null — неизвестно, считаем, что могли измениться */
function putRefs(o: unknown, name: string): string | null {
  const spec = PUT_REFS[name];
  if (!spec) return null;
  const body = (o as Record<string, unknown>)[spec[0]];
  if (!body || typeof body !== 'object') return null;
  const rec = body as Record<string, unknown>;
  return JSON.stringify(spec[1].map((f) => rec[f] ?? null));
}

type Slot<O> = { o: O; key: string | null; /** Была в очереди до этого вызова */ queued: boolean };

/** Ключи записей, на которые ссылается правка *.put (группа — group:id); null — правка неизвестна */
function putDeps(o: unknown, name: string): string[] | null {
  const spec = PUT_REFS[name];
  const body = spec ? (o as Record<string, unknown>)[spec[0]] : null;
  if (!body || typeof body !== 'object') return null;
  const r = body as Record<string, unknown>;
  const out: string[] = [];
  const add = (prefix: string, id: unknown) => {
    if (typeof id === 'string') out.push(prefix + id);
  };
  const end = (x: unknown) => {
    const ref = (x ?? {}) as { type?: unknown; id?: unknown };
    if (ref.type === 'wish') add('wish:', ref.id);
    else if (ref.type === 'note') {
      add('topic:', ref.id);
      add('idea:', ref.id);
    } else add('item:', ref.id);
  };
  add('group:', r.groupId);
  if (Array.isArray(r.groupIds)) for (const g of r.groupIds) add('group:', g);
  add('item:', r.parentId);
  add('item:', (r.seriesOrigin as { id?: unknown } | null | undefined)?.id);
  add('topic:', r.topicId);
  if (name === 'link.put') {
    end(r.a);
    end(r.b);
  }
  return out;
}

/** Ключ для поиска ссылок: у создания группы ключа очереди нет */
function depKey<O>(s: Slot<O>): string | null {
  if (s.key !== null) return s.key;
  const o = s.o as unknown as { op?: unknown; group?: { id?: unknown } } | null;
  return o?.op === 'group.create' && typeof o.group?.id === 'string' ? `group:${o.group.id}` : null;
}

/**
 * Поднять перед prev ожидающие *.put, на которые ссылается новая версия (и их ссылки), сохранив их порядок.
 * null — нельзя: группа создаётся позже или перед нужным *.put стоит другая операция той же записи (удаление)
 */
function hoist<O>(list: Slot<O>[], prev: Slot<O>, deps: string[] | null, last: Map<string, Slot<O>>): Slot<O>[] | null {
  if (!deps) return null;
  const at = list.indexOf(prev);
  const first = new Map<string, number>();
  for (let i = list.length - 1; i > at; i--) {
    const k = depKey(list[i] as Slot<O>);
    if (k !== null) first.set(k, i);
  }
  const move = new Set<number>();
  const need = [...deps];
  for (let k = need.pop(); k !== undefined; k = need.pop()) {
    const i = first.get(k);
    if (i === undefined || move.has(i)) continue;
    const s = list[i] as Slot<O>;
    const name = s.key === null ? null : putName(s.o);
    const sub = name === null || last.get(k) !== s ? null : putDeps(s.o, name);
    if (!sub) return null;
    move.add(i);
    need.push(...sub);
  }
  if (!move.size) return list;
  const rest = list.slice(at).filter((_, i) => !move.has(i + at));
  return [...list.slice(0, at), ...list.filter((_, i) => move.has(i)), ...rest];
}

/**
 * Поставить правки в очередь. У каждой записи *.put — одна версия: повторная встаёт на место прежней, чтобы
 * ссылающиеся на запись (подзадача на план, идея на тему) не ушли раньше неё. Если новая версия ссылается на
 * записи, которые стоят позже, их ожидающие *.put поднимаются перед ней; если нельзя (группа, удаление) — версия в конец.
 * Прочие операции (и put после удаления) — как раньше: прежние с тем же ключом убираются, новая в конец
 */
export function enqueue<O>(ops: readonly O[], d: EnqueueDeps<O>): void {
  if (!ops.length) return;
  let list: Slot<O>[] = d.read().map((o) => ({ o, key: d.keyOf(o), queued: true }));
  /** Последняя операция ключа и ключи из очереди: импорт новых записей без проходов по очереди */
  const last = new Map<string, Slot<O>>();
  const queuedKeys = new Set<string>();
  for (const s of list) {
    if (s.key === null) continue;
    last.set(s.key, s);
    queuedKeys.add(s.key);
  }
  for (const o of ops) {
    const slot: Slot<O> = { o, key: d.keyOf(o), queued: false };
    const key = slot.key;
    if (key !== null) {
      const prev = last.get(key);
      const name = putName(o);
      if (prev && name !== null && putName(prev.o) === name) {
        const refs = putRefs(o, name);
        const same = prev === list[list.length - 1] || (refs !== null && refs === putRefs(prev.o, name));
        const moved = same ? list : hoist(list, prev, putDeps(o, name), last);
        if (moved) {
          list = moved;
          prev.o = o;
          prev.queued = false;
        } else {
          list = list.filter((s) => s !== prev);
          list.push(slot);
          last.set(key, slot);
        }
        continue;
      }
      if (queuedKeys.delete(key)) list = list.filter((s) => !(s.queued && s.key === key));
      last.set(key, slot);
    }
    list.push(slot);
  }
  d.write(list.map((s) => s.o));
  d.persistNow();
  d.kick();
}

/* ---------- правка, на которую нужен ответ сразу, но которую нельзя потерять ---------- */

export type DirectOutcome<R> =
  /** Сервер ответил на операцию (ok — принял) */
  | { kind: 'sent'; result: R }
  /** Связи нет (или токен истёк): операция в очереди, правка остаётся на экране */
  | { kind: 'queued' }
  /** Окончательный отказ: правку откатили. result — ответ на операцию, error — отказ запроса целиком */
  | { kind: 'rejected'; result: R | null; error: unknown };

/**
 * Правка уже на экране; пробуем отправить сразу, чтобы показать отказ (подарок уже подарили, ник занят).
 * Отказ сервера — откат; нет связи — операция встаёт в постоянную очередь и уйдёт позже. Правка не теряется
 */
export async function sendOrQueue<R extends { ok: boolean }>(d: {
  send: () => Promise<R>;
  classify: (e: unknown) => FailKind;
  enqueue: () => void;
  rollback: () => void;
}): Promise<DirectOutcome<R>> {
  let result: R;
  try {
    result = await d.send();
  } catch (e) {
    if (d.classify(e) !== 'reject') {
      d.enqueue();
      return { kind: 'queued' };
    }
    d.rollback();
    return { kind: 'rejected', result: null, error: e };
  }
  if (result.ok) return { kind: 'sent', result };
  d.rollback();
  return { kind: 'rejected', result, error: null };
}
