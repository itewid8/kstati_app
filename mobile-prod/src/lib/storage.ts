/**
 * Хранилище на телефоне: JSON-файл в папке документов приложения.
 * Читаем синхронно (данные есть сразу при запуске), пишем с задержкой 0,4 с — не на каждое нажатие.
 * Пока нет сервера, это единственное место, где живут ваши данные.
 */
import { File, Paths } from 'expo-file-system';
import type { StateStorage } from 'zustand/middleware';

/** move() меняет объект File, поэтому на каждый шаг — новый объект */
const at = (n: string) => new File(Paths.document, n);
/** Основной (прежний, legacy читается как есть), временный и резервный — последние два только на время записи */
const names = (name: string) => [`${name}.json`, `${name}.json.tmp`, `${name}.json.bak`] as const;
/** Отложенное/неудавшееся: последнее значение (null — удаление). Без таймера ждёт flushStorage */
type Pending = { timer?: ReturnType<typeof setTimeout>; value: string | null };
const pending = new Map<string, Pending>();
const failed = new Set<string>();
/** Данные есть, но не прочитаны (сбой чтения или битый снимок без копии): не пишем, пока файлы не пропадут */
const blocked = new Set<string>();
/** Основной ключ: списки в state, если заданы, — массивы */
const MAIN = 'kstati-state';
const LISTS = ['outbox', 'groups', 'tasks', 'wishes', 'users', 'watch', 'topics', 'ideas', 'links', 'trash', 'activity', 'quarantine'] as const;
const listeners = new Set<() => void>();
let notifying = false;

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Только JSON-объект с объектом state (формат zustand persist, в т.ч. старый без version) */
function valid(text: string, name: string) {
  try {
    const s = JSON.parse(text)?.state;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
    return name !== MAIN || LISTS.every((k) => s[k] === undefined || Array.isArray(s[k]));
  } catch {
    return false;
  }
}

/** 'missing' — файла нет; 'bad' — есть, но не формат состояния; 'error' — прочитать не удалось */
type Read = { text: string } | 'missing' | 'bad' | 'error';

function readValid(n: string, name: string): Read {
  try {
    const f = at(n);
    if (!f.exists) return 'missing';
    const text = f.textSync();
    return valid(text, name) ? { text } : 'bad';
  } catch {
    return 'error';
  }
}

function del(n: string) {
  const f = at(n);
  if (f.exists) f.delete();
}

/** .tmp пишем и проверяем чтением; основной уходит в .bak только на время переименования */
function writeNow(name: string, value: string) {
  const [main, tmp, bak] = names(name);
  del(tmp);
  const t = at(tmp);
  t.create();
  t.write(value);
  if (at(tmp).textSync() !== value) throw new Error('временный файл не совпал после записи');
  del(bak);
  const hadMain = at(main).exists;
  if (hadMain) at(main).move(at(bak));
  try {
    at(tmp).move(at(main));
  } catch (e) {
    try {
      if (hadMain && !at(main).exists) at(bak).move(at(main));
    } catch {
      /* восстановится при чтении из .tmp/.bak */
    }
    throw e;
  }
  try {
    del(bak);
  } catch {
    /* удалится при следующей записи или чтении */
  }
}

/** Сначала промежуточные, потом основной: сбой посередине не вернёт сессию из .bak */
function removeNow(name: string) {
  const [main, tmp, bak] = names(name);
  del(tmp);
  del(bak);
  del(main);
}

/**
 * После сбоя: основной → проверенный .tmp (новее) → .bak; найденное делаем основным, лишнее убираем.
 * Если какое-то чтение упало — файлы не трогаем. Данные есть, но валидной копии нет — блокируем запись.
 */
function recover(name: string) {
  const [main, tmp, bak] = names(name);
  let unreadable = false;
  let readFailed = false;
  for (const n of [main, tmp, bak]) {
    const r = readValid(n, name);
    if (r === 'missing') continue;
    if (typeof r !== 'object') {
      unreadable = true;
      if (r === 'error') readFailed = true;
      continue;
    }
    blocked.delete(name);
    const text = r.text;
    if (readFailed) {
      blocked.add(name);
      failed.add(name);
      return text;
    }
    try {
      if (n !== main) {
        del(main);
        at(n).move(at(main));
      }
      del(tmp);
      del(bak);
    } catch (e) {
      console.warn(`Хранилище «${name}»: не удалось убрать промежуточные файлы`, errText(e));
    }
    return text;
  }
  if (unreadable) {
    blocked.add(name);
    failed.add(name);
    console.warn(`Хранилище «${name}»: сохранённые данные не прочитаны — запись приостановлена, чтобы их не затереть`);
  } else blocked.delete(name);
  return null;
}

function notify() {
  if (notifying) return; // подписчик снова вызвал flush — без рекурсии
  notifying = true;
  try {
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch (e) {
        console.warn('Ошибка подписчика onStorageFailure', errText(e));
      }
    }
  } finally {
    notifying = false;
  }
}

/** Выполнить отложенное; при ошибке значение остаётся в pending до flushStorage */
function commit(name: string) {
  const p = pending.get(name);
  if (!p) return;
  clearTimeout(p.timer);
  p.timer = undefined;
  try {
    if (p.value !== null && blocked.has(name)) {
      if (!names(name).every((n) => readValid(n, name) === 'missing')) {
        throw new Error('сохранённые данные не прочитаны — запись отложена, чтобы их не затереть');
      }
      blocked.delete(name);
    }
    if (p.value === null) removeNow(name);
    else writeNow(name, p.value);
    pending.delete(name);
    failed.delete(name);
    blocked.delete(name);
  } catch (e) {
    failed.add(name);
    console.warn(`Не удалось сохранить «${name}»`, errText(e));
    notify();
  }
}

/** Есть данные, которые не удалось сохранить (ждут flushStorage) */
export const storageFailed = (): boolean => failed.size > 0;

export function onStorageFailure(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Записать отложенное сейчас. Вызывается при уходе приложения в фон (sync.ts, AppState):
 * iOS может остановить приложение раньше, чем сработает таймер, и последняя правка потерялась бы
 */
export function flushStorage() {
  for (const name of [...pending.keys()]) commit(name);
}

export const fileStorage: StateStorage = {
  getItem: (name) => {
    const p = pending.get(name);
    return p ? p.value : recover(name);
  },
  setItem: (name, value) => {
    if (!valid(value, name)) {
      console.warn(`Хранилище «${name}»: запись отклонена — нет объекта state`);
      return;
    }
    clearTimeout(pending.get(name)?.timer);
    const p: Pending = { value };
    p.timer = setTimeout(() => commit(name), 400);
    pending.set(name, p);
  },
  removeItem: (name) => {
    clearTimeout(pending.get(name)?.timer);
    pending.set(name, { value: null });
    commit(name);
  },
};
