/**
 * Перетаскивание блока мышью (веб, компьютер): нажали левой кнопкой и повели дальше 5 px — блок едет за мышью,
 * отпустили — onDrop(dx, dy). Щелчок после перетаскивания не открывает дело. На телефоне ничего не делает.
 */
import { createContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, type GestureResponderEvent, type View } from 'react-native';
import { adjacentMonth, monthDrop } from '@/lib/calendarLayout/touch';
import { LONG_PRESS_MS } from '@/ui/lift';
import { weekday } from '../format';
import { dayNo, isoOf, weekColumnAt, MONTH_GRID } from '@/lib/calendarLayout';

/** DOM без lib.dom: только то, что нужно здесь */
type Ptr = { button: number; clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void };
type Target = {
  addEventListener(type: string, fn: (e: Ptr) => void, capture?: boolean): void;
  removeEventListener(type: string, fn: (e: Ptr) => void, capture?: boolean): void;
};
const win = globalThis as unknown as Target;

export function useDragMove(enabled: boolean, onDrop: (dx: number, dy: number) => void) {
  const ref = useRef<View>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    const el = ref.current as unknown as Target | null;
    if (!el) return;
    let sx = 0;
    let sy = 0;
    let dragging = false;
    let swallowClick = false;
    const move = (e: Ptr) => {
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!dragging && Math.hypot(dx, dy) > 5) dragging = true;
      if (dragging) {
        e.preventDefault();
        setOffset({ x: dx, y: dy });
      }
    };
    const up = (e: Ptr) => {
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', up);
      if (dragging) {
        swallowClick = true;
        drop.current(e.clientX - sx, e.clientY - sy);
      }
      dragging = false;
      setOffset(null);
    };
    const down = (e: Ptr) => {
      if (e.button !== 0) return;
      sx = e.clientX;
      sy = e.clientY;
      win.addEventListener('pointermove', move);
      win.addEventListener('pointerup', up);
    };
    const click = (e: Ptr) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('click', click, true);
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', up);
    };
  }, [enabled]);

  return { ref, offset };
}

/** Захват одним удержанием. Начальное нажатие регистрирует карточку, движение отслеживает календарь. */
export type ArmCard = { key: string; title: string; x: number; y: number; w: number; h: number; hourPx: number; dayIdx: number; bar: boolean; date?: string };
type Contact = { pageX: number; pageY: number };
type TouchControl = { press: (e: Contact, card?: ArmCard) => void; canTap: () => boolean };
export const CalendarTouch = createContext<TouchControl | null>(null);
export const CalendarDragging = createContext(false);
// RN Web по умолчанию задерживает onPressIn на 50 мс и может вызвать его после
// touchend быстрого тапа. Таймер захвата должен запускаться при касании.
export const immediatePress = Platform.OS === 'web' ? { delayPressIn: 0 } : {};
export type PressStart = (e: GestureResponderEvent) => void;

/** Связь переноса с прокруткой открытого экрана. to ограничивает позицию и сообщает, сдвинулась ли она */
export type ScrollPort = { get: () => number; to: (y: number) => boolean };
/** hold — позиция для следующего открытого периода (одноразовая); drag — идёт перенос */
export type DragScrollState = { port: ScrollPort | null; hold: number | null; drag: boolean };
export const DragScroll = createContext<{ current: DragScrollState } | null>(null);

type Edge = -1 | 0 | 1;
type TouchPreview = { x: number; y: number; days: number; minutes: number; edge: Edge; cancel: boolean };
type TouchOpts = {
  view: string; date: string; width: number; height: number; top: number; bottom: number;
  onPage: (date: string) => void;
  onDrop: (key: string, days: number, minutes: number, origin: string, landing: string) => void;
  canMove: (key: string) => boolean;
  scroll?: { current: DragScrollState };
};
type Tm = ReturnType<typeof setTimeout>;
type KeyTarget = { addEventListener(t: string, fn: (e: { key: string }) => void): void; removeEventListener(t: string, fn: (e: { key: string }) => void): void };
const off = (t?: Tm) => { if (t !== undefined) clearTimeout(t); };
const SLOP = 7, EDGE = 21, EDGE_MS = 430, BACK = 11;
// Автопрокрутка: отступ шапки, высота зоны у края, наибольший шаг за тик; DRIFT — допустимый вертикальный дрейф
const HEAD = 184, SCROLL_ZONE = 56, SCROLL_STEP = 10, SCROLL_MS = 16, DRIFT = 12;

export function useCalendarTouch(opts: TouchOpts) {
  const o = useRef(opts);
  o.current = opts;
  const [card, setCard] = useState<ArmCard | null>(null);
  const [preview, setPreview] = useState<TouchPreview | null>(null);
  const s = useRef({
    phase: 'idle' as 'idle' | 'pressed' | 'drag', card: null as ArmCard | null,
    t: undefined as Tm | undefined, et: undefined as Tm | undefined, ed: 0 as Edge, lock: 0 as Edge,
    blocked: false, sx: 0, sy: 0, px: 0, py: 0, col: 0, origin: '', cur: '', moved: false,
    vt: undefined as Tm | undefined, vert: false, from: 0, at: 0, view: '',
  }).current;

  const [api] = useState(() => {
    const link = () => o.current.scroll?.current;
    // Пока новый экран не готов, действует последняя известная позиция
    const scrollY = () => (s.at = link()?.port?.get() ?? s.at);
    const reset = (restore: boolean) => {
      off(s.t); off(s.et); off(s.vt);
      s.t = s.et = s.vt = undefined;
      const l = link();
      if (l) {
        l.drag = false;
        if (restore && s.phase === 'drag') {
          if (s.view !== o.current.view) l.hold = null;
          else {
            l.port?.to(s.from);
            if (s.cur !== s.origin || !l.port || l.hold !== null) l.hold = s.from;
          }
        }
      }
      if (restore && s.phase === 'drag' && s.cur !== s.origin) o.current.onPage(s.origin);
      s.phase = 'idle'; s.card = null; s.ed = 0; s.lock = 0; s.moved = false;
      setCard(null); setPreview(null);
    };
    const calc = (x: number, y: number): TouchPreview => {
      const c = s.card!;
      const { view, width, height, top, bottom } = o.current;
      const dest = view === 'month' && s.moved ? monthDrop(s.cur, x, y, { width, height, top, bottom }) : null;
      // День и неделя: над шапкой — отмена. Полоса дней (день) и all-day остаются целью, в неделе подписи дней для дела со временем — тоже шапка
      const head = top + (view === 'week' && !c.bar ? HEAD : MONTH_GRID.weekdaysTop);
      const cancel = y >= height - bottom || y < top || (s.moved && (view === 'month' ? !dest : y < head));
      // Удержание без сдвига >SLOP: ни края, ни полосы дат, ни смены времени; в зоне отмены край не листает
      const zone: Edge = !s.moved || cancel ? 0 : x < EDGE ? -1 : x > width - EDGE ? 1 : 0;
      // Только что перелистнули, палец у того же края или ещё не дальше зоны разблокировки — крайний столбец нового периода
      const held = s.lock !== 0 && (zone === s.lock || zone === 0);
      // Пока край держит перелистнутый период, полоса дат не добавляет смещение.
      const strip = s.moved && !held && view === 'day' && y >= top + MONTH_GRID.weekdaysTop && y < top + MONTH_GRID.weekdaysTop + 48;
      let days = dayNo(s.cur) - dayNo(s.origin);
      if (view === 'month') days = dest && c.date ? dayNo(dest) - dayNo(c.date) : 0;
      else if (s.moved && view === 'week') days += held ? (s.lock > 0 ? 0 : 6) - c.dayIdx : weekColumnAt(x, width) - s.col;
      else if (strip) days += weekColumnAt(x, width) - weekday(s.cur);
      // Горизонтальный перенос с небольшим дрейфом время не меняет
      const drift = !s.vert && Math.abs(x - s.sx) > Math.abs(y - s.sy);
      const minutes = !s.moved || strip || drift || c.bar || !c.hourPx ? 0
        : Math.round(((y - s.sy + scrollY() - s.from) / c.hourPx) * 4) * 15;
      return { x: c.x + x - s.sx, y: c.y + y - s.sy, days, minutes, edge: held ? 0 : zone, cancel };
    };
    const page = (dir: -1 | 1) => {
      s.et = undefined; s.ed = 0; s.lock = dir;
      s.cur = s.view === 'month' ? adjacentMonth(s.cur, dir) : isoOf(dayNo(s.cur) + dir * (o.current.view === 'week' ? 7 : 1));
      const l = link();
      if (l) l.hold = scrollY();
      o.current.onPage(s.cur);
      update(s.px, s.py);
    };
    /** Шаг автопрокрутки: чем ближе к краю окна, тем быстрее; 0 — не прокручивать */
    const pull = (x: number, y: number) => {
      const { width, height, top, bottom } = o.current;
      const lo = top + HEAD, hi = height - bottom;
      if (s.phase !== 'drag' || !s.vert || !s.card || s.card.bar || !s.card.hourPx) return 0;
      if (x < EDGE || x > width - EDGE || y < lo || y >= hi) return 0;
      const z = Math.min(SCROLL_ZONE, (hi - lo) / 3);
      if (y < lo + z) return -Math.ceil(((lo + z - y) / z) * SCROLL_STEP);
      return y > hi - z ? Math.ceil(((y - hi + z) / z) * SCROLL_STEP) : 0;
    };
    const tick = () => {
      s.vt = undefined;
      const v = pull(s.px, s.py);
      if (!v) return;
      // update поставит следующий таймер только после фактического сдвига.
      if (link()?.port?.to(scrollY() + v)) update(s.px, s.py);
    };
    const update = (x: number, y: number) => {
      const w = o.current.width;
      if (s.lock && (s.lock < 0 ? x >= EDGE + BACK : x <= w - EDGE - BACK)) s.lock = 0;
      const p = calc(x, y);
      if (p.edge !== s.ed) {
        off(s.et);
        const e = p.edge;
        s.et = e ? setTimeout(() => page(e), EDGE_MS) : undefined;
        s.ed = e;
      }
      if (!pull(x, y)) { off(s.vt); s.vt = undefined; }
      else if (s.vt === undefined) s.vt = setTimeout(tick, SCROLL_MS);
      setPreview(p);
    };
    const start = () => {
      if (s.phase !== 'pressed') return;
      s.blocked = true;
      if (!s.card || !o.current.canMove(s.card.key)) return reset(false);
      setCard(s.card);
      off(s.t); s.t = undefined;
      s.at = 0; s.from = scrollY(); s.view = o.current.view;
      const l = link();
      if (l) { l.drag = true; l.hold = null; }
      s.phase = 'drag'; s.origin = s.cur = o.current.date; s.lock = 0; s.ed = 0;
      s.col = weekColumnAt(s.sx, o.current.width);
      update(s.px, s.py);
    };
    const cancel = () => {
      if (s.phase === 'idle') return;
      s.blocked = true;
      reset(true);
    };
    const press = ({ pageX: x, pageY: y }: Contact, c?: ArmCard) => {
      if (s.phase === 'drag') return;
      off(s.t);
      s.blocked = false;
      s.card = c ?? null;
      s.phase = 'pressed'; s.sx = s.px = x; s.sy = s.py = y; s.moved = false; s.vert = false;
      s.t = setTimeout(start, LONG_PRESS_MS);
    };
    const move = (x: number, y: number, n: number) => {
      if (s.phase === 'idle') return;
      if (n > 1) return cancel();
      s.px = x; s.py = y;
      if (Math.hypot(x - s.sx, y - s.sy) > SLOP) s.moved = true;
      if (s.phase === 'pressed' && s.moved) return cancel();
      if (Math.abs(y - s.sy) > DRIFT) s.vert = true;
      if (s.phase === 'drag') update(x, y);
    };
    const release = (x: number, y: number) => {
      if (s.phase === 'pressed') {
        if (Math.hypot(x - s.sx, y - s.sy) > SLOP) s.blocked = true;
        return reset(false);
      }
      if (s.phase !== 'drag' || !s.card) return;
      const p = calc(x, y);
      const key = s.card.key, origin = s.origin;
      const landing = s.card.date ? isoOf(dayNo(s.card.date) + p.days) : s.cur;
      // Край ждёт перелистывания (и повторно после ухода в центр) — отпускание отменяет перенос
      // Нулевой сдвиг (в том числе после нескольких перелистываний) — назад на исходный период
      if (p.cancel || p.edge || (!p.days && !p.minutes)) return reset(true);
      reset(false);
      o.current.onDrop(key, p.days, p.minutes, origin, landing);
    };
    const handlers = {
      onTouchStart: (e: GestureResponderEvent) => { if (e.nativeEvent.touches.length > 1) cancel(); },
      onTouchMove: (e: GestureResponderEvent) => {
        const { pageX, pageY, touches } = e.nativeEvent;
        move(pageX, pageY, touches.length);
      },
      onTouchEnd: (e: GestureResponderEvent) => release(e.nativeEvent.pageX, e.nativeEvent.pageY),
      onTouchCancel: cancel,
    };
    return { control: { press, canTap: () => !s.blocked }, handlers, move, release, cancel };
  });

  // При переходе через край старая карточка размонтируется. Слушаем до отпускания
  // на уровне окна, блокируем прокрутку браузера только после захвата.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    type Event = Contact & { target: typeof win; touches?: Contact[]; changedTouches?: Contact[]; cancelable: boolean; preventDefault(): void };
    type Handler = (e: Event) => void;
    const win = globalThis as unknown as {
      addEventListener(type: string, fn: Handler, options: { capture: boolean; passive: boolean }): void;
      removeEventListener(type: string, fn: Handler, capture: boolean): void;
    };
    const move: Handler = (e) => {
      if (s.phase === 'idle') return;
      const pt = e.touches?.[0] ?? e;
      api.move(pt.pageX, pt.pageY, e.touches?.length ?? 1);
      if (s.phase === 'drag' && e.cancelable) e.preventDefault();
    };
    const end: Handler = (e) => {
      if (s.phase === 'idle') return;
      const pt = e.changedTouches?.[0] ?? e;
      if (s.phase === 'drag' && e.cancelable) e.preventDefault();
      api.release(pt.pageX, pt.pageY);
    };
    // После перелистывания touchend приходит в уже снятый с экрана узел
    // и больше не всплывает до window. Подписка живёт ровно одно касание.
    const options = { capture: true, passive: false };
    let detach: (() => void) | undefined;
    const begin: Handler = (e) => {
      if ((e.touches?.length ?? 0) > 1) return api.cancel();
      detach?.();
      const node = e.target;
      const finish: Handler = (ev) => { detach?.(); end(ev); };
      const stop = () => { detach?.(); api.cancel(); };
      detach = () => {
        node.removeEventListener('touchmove', move, true);
        node.removeEventListener('touchend', finish, true);
        node.removeEventListener('touchcancel', stop, true);
        detach = undefined;
      };
      node.addEventListener('touchmove', move, options);
      node.addEventListener('touchend', finish, options);
      node.addEventListener('touchcancel', stop, options);
    };
    const listeners: Record<string, Handler> = {
      touchstart: begin, mousemove: move, mouseup: end, blur: api.cancel,
      contextmenu: (e) => { if (s.phase !== 'idle') e.preventDefault(); },
    };
    for (const [type, fn] of Object.entries(listeners)) win.addEventListener(type, fn, options);
    return () => {
      detach?.();
      for (const [type, fn] of Object.entries(listeners)) win.removeEventListener(type, fn, true);
    };
  }, [api, s]);

  // Смена вида или поворот (размеры окна) — отмена
  useEffect(() => () => api.cancel(), [opts.view, opts.width, opts.height, api]);
  useEffect(() => {
    if (!card) return;
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') api.cancel(); });
    const g = globalThis as unknown as Partial<KeyTarget>;
    const web = Platform.OS === 'web' && typeof g.addEventListener === 'function';
    const key = (e: { key: string }) => { if (e.key === 'Escape') api.cancel(); };
    if (web) g.addEventListener!('keydown', key);
    return () => {
      sub.remove();
      if (web) g.removeEventListener!('keydown', key);
    };
  }, [card, api]);

  return { control: api.control, card, handlers: Platform.OS === 'web' ? {} : api.handlers, preview, cancel: api.cancel };
}
