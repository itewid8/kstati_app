/**
 * Хранилище в браузере (веб-версия): localStorage вместо файла на телефоне. Тот же интерфейс, что у storage.ts.
 * Пишем с задержкой 0,4 с. При ошибке записи или расхождении с другой вкладкой значение остаётся в памяти;
 * повтор — flushStorage (pagehide, уход вкладки в фон). Ключи и формат Zustand persist прежние.
 */
import type { StateStorage } from 'zustand/middleware';

const KEY = (name: string) => `kstati:${name}`;
const pending = new Map<string, { value: string; timer?: ReturnType<typeof setTimeout> }>();
/** Что эта вкладка последней прочитала/записала по ключу; нет записи — неизвестно. */
const base = new Map<string, string | null>();
/** 'fail' — запись не удалась (повтор при flush); 'conflict' — ключ изменён другой вкладкой: не пишем, пока там не вернётся наша база. */
const status = new Map<string, 'fail' | 'conflict'>();
/** Данные были, но не прочитаны (или основное состояние битое): пишем, только если ключ пуст. */
const guarded = new Set<string>();
/** Основной ключ проверяем по формату; остальные ключи — любые строки. */
const MAIN = 'kstati-state';
const LISTS = ['outbox', 'groups', 'tasks', 'wishes', 'users', 'watch', 'topics', 'ideas', 'links', 'trash', 'activity', 'quarantine'];
const listeners = new Set<() => void>();
let notifyQueued = false;

function readRaw(name: string): string | null | undefined {
  try {
    return localStorage.getItem(KEY(name));
  } catch {
    return undefined;
  }
}

/** Основное состояние: JSON с объектом state, списки (если заданы) — массивы. */
function broken(name: string, v: string | null) {
  if (name !== MAIN || v === null) return false;
  try {
    const s = JSON.parse(v)?.state;
    return !s || typeof s !== 'object' || Array.isArray(s) || !LISTS.every((k) => s[k] === undefined || Array.isArray(s[k]));
  } catch {
    return true;
  }
}

/** Запомнить прочитанное как базу; нечитаемое без базы или битое основное — охранять от перезаписи. */
function remember(name: string, cur: string | null | undefined) {
  if (cur !== undefined && !broken(name, cur)) {
    base.set(name, cur);
    guarded.delete(name);
  } else if (cur !== undefined || !base.has(name)) {
    base.delete(name);
    guarded.add(name);
  }
}

/** Можно писать поверх cur: значение совпало; под охраной — только пустой ключ; иначе база не менялась. */
function canWrite(name: string, cur: string | null, value: string) {
  if (cur === value) return true;
  if (guarded.has(name)) return cur === null;
  return !base.has(name) || cur === base.get(name);
}

function mark(name: string, s: 'fail' | 'conflict') {
  if (status.get(name) === s) return;
  status.set(name, s);
  if (notifyQueued) return;
  notifyQueued = true;
  // Вне текущего вызова: подписчик может вызвать setItem/flush без рекурсии.
  queueMicrotask(() => {
    notifyQueued = false;
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
        /* ошибка подписчика не ломает хранилище */
      }
    }
  });
}

function tryWrite(name: string) {
  const p = pending.get(name);
  if (!p) return;
  if (p.timer) clearTimeout(p.timer);
  p.timer = undefined;
  const cur = readRaw(name);
  if (cur === undefined) return mark(name, 'fail');
  if (!canWrite(name, cur, p.value)) return mark(name, 'conflict');
  try {
    localStorage.setItem(KEY(name), p.value);
  } catch {
    return mark(name, 'fail');
  }
  pending.delete(name);
  status.delete(name);
  guarded.delete(name);
  base.set(name, p.value);
}

export function flushStorage() {
  for (const name of [...pending.keys()]) tryWrite(name);
}

export function storageFailed(): boolean {
  return status.size > 0;
}

export function onStorageFailure(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Явная смена аккаунта в этой вкладке: вызывать ДО изменения состояния. Отбрасывает устаревший pending. */
export function storageAccountChanged() {
  flushStorage();
  for (const p of pending.values()) if (p.timer) clearTimeout(p.timer);
  pending.clear();
  status.clear();
  for (const name of new Set([...base.keys(), ...guarded])) {
    const v = readRaw(name);
    if (v === undefined) base.delete(name);
    else remember(name, v);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushStorage);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushStorage();
  });
}

// Офлайн-оболочка (/kstati-sw.js): только production и secure context; любой отказ не влияет на приложение.
if (typeof window !== 'undefined' && typeof __DEV__ !== 'undefined' && !__DEV__ && window.isSecureContext) {
  const registerShell = () => {
    try {
      if (!('serviceWorker' in navigator)) return;
      navigator.serviceWorker.register('/kstati-sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
        /* без офлайн-режима всё работает как раньше */
      });
    } catch {
      /* SecurityError и т.п. — тоже без офлайн-режима */
    }
  };
  if (document.readyState === 'complete') registerShell();
  else window.addEventListener('load', registerShell, { once: true });
}

export const fileStorage: StateStorage = {
  getItem: (name) => {
    const cur = readRaw(name);
    const p = pending.get(name);
    if (p) {
      if (cur === undefined || canWrite(name, cur, p.value)) return p.value;
      mark(name, 'conflict');
    } else {
      remember(name, cur);
      if (guarded.has(name)) mark(name, 'fail');
    }
    return cur === undefined || broken(name, cur) ? null : cur;
  },
  setItem: (name, value) => {
    const p = pending.get(name);
    if (p?.timer) clearTimeout(p.timer);
    const timer = setTimeout(() => tryWrite(name), 400);
    pending.set(name, { value, timer });
  },
  removeItem: (name) => {
    const p = pending.get(name);
    if (p?.timer) clearTimeout(p.timer);
    pending.delete(name);
    status.delete(name);
    try {
      localStorage.removeItem(KEY(name));
      base.set(name, null);
      guarded.delete(name);
    } catch {
      base.delete(name);
    }
  },
};
