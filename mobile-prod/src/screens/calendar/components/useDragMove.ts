/**
 * Перетаскивание блока мышью (веб, компьютер): нажали левой кнопкой и повели дальше 5 px — блок едет за мышью,
 * отпустили — onDrop(dx, dy). Щелчок после перетаскивания не открывает дело. На телефоне ничего не делает.
 */
import { createContext, useEffect, useRef, useState } from 'react';
import { AppState, PanResponder, Platform, type PanResponderInstance, type View } from 'react-native';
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

/** Мобильный захват: тап по карточке → arm, второе касание на верхнем слое → перенос */
export type ArmCard = { key: string; title: string; x: number; y: number; w: number; h: number; hourPx: number; dayIdx: number; bar: boolean };
export const CalendarTouch = createContext<((card: ArmCard) => void) | null>(null);

/** Связь переноса с прокруткой открытого экрана. to ограничивает позицию и сообщает, сдвинулась ли она */
export type ScrollPort = { get: () => number; to: (y: number) => boolean };
/** hold — позиция для следующего открытого периода (одноразовая); drag — идёт перенос */
export type DragScrollState = { port: ScrollPort | null; hold: number | null; drag: boolean };
export const DragScroll = createContext<{ current: DragScrollState } | null>(null);

type Edge = -1 | 0 | 1;
type TouchPreview = { x: number; y: number; days: number; minutes: number; edge: Edge; cancel: boolean };
type TouchOpts = {
  view: string; date: string; width: number; height: number; top: number; bottom: number;
  onPage: (date: string) => void; onQuick: (key: string) => void;
  onDrop: (key: string, days: number, minutes: number, origin: string, landing: string) => void;
  canMove: (key: string) => boolean;
  scroll?: { current: DragScrollState };
};
type Tm = ReturnType<typeof setTimeout>;
type KeyTarget = { addEventListener(t: string, fn: (e: { key: string }) => void): void; removeEventListener(t: string, fn: (e: { key: string }) => void): void };
const off = (t?: Tm) => { if (t !== undefined) clearTimeout(t); };
const ARM_MS = 270, HOLD_MS = 120, SLOP = 5, EDGE = 21, EDGE_MS = 430, BACK = 11;
// Автопрокрутка: отступ шапки, высота зоны у края, наибольший шаг за тик; DRIFT — допустимый вертикальный дрейф
const HEAD = 184, SCROLL_ZONE = 56, SCROLL_STEP = 10, SCROLL_MS = 16, DRIFT = 12;

export function useCalendarTouch(opts: TouchOpts) {
  const o = useRef(opts);
  o.current = opts;
  const [card, setCard] = useState<ArmCard | null>(null);
  const [preview, setPreview] = useState<TouchPreview | null>(null);
  const s = useRef({
    phase: 'idle' as 'idle' | 'armed' | 'pressed' | 'drag', card: null as ArmCard | null,
    t: undefined as Tm | undefined, et: undefined as Tm | undefined, ed: 0 as Edge, lock: 0 as Edge,
    sx: 0, sy: 0, px: 0, py: 0, col: 0, origin: '', cur: '', moved: false,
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
    const quick = () => {
      const k = s.card?.key;
      reset(false);
      if (k) o.current.onQuick(k);
    };
    const arm = (c: ArmCard) => {
      if (s.phase === 'pressed' || s.phase === 'drag') return;
      off(s.t);
      s.phase = 'armed'; s.card = c; setCard(c);
      s.t = setTimeout(quick, ARM_MS);
    };
    const calc = (x: number, y: number): TouchPreview => {
      const c = s.card!;
      const { view, width, height, top, bottom } = o.current;
      const cancel = y >= height - bottom;
      // Удержание без сдвига >SLOP: ни края, ни полосы дат, ни смены времени; в зоне отмены край не листает
      const zone: Edge = !s.moved || cancel ? 0 : x < EDGE ? -1 : x > width - EDGE ? 1 : 0;
      // Только что перелистнули, палец у того же края или ещё не дальше зоны разблокировки — крайний столбец нового периода
      const held = s.lock !== 0 && (zone === s.lock || zone === 0);
      // Пока край держит перелистнутый период, полоса дат не добавляет смещение.
      const strip = s.moved && !held && view === 'day' && y >= top + MONTH_GRID.weekdaysTop && y < top + MONTH_GRID.weekdaysTop + 48;
      let days = dayNo(s.cur) - dayNo(s.origin);
      if (s.moved && view === 'week') days += held ? (s.lock > 0 ? 0 : 6) - c.dayIdx : weekColumnAt(x, width) - s.col;
      else if (strip) days += weekColumnAt(x, width) - weekday(s.cur);
      // Горизонтальный перенос с небольшим дрейфом время не меняет
      const drift = !s.vert && Math.abs(x - s.sx) > Math.abs(y - s.sy);
      const minutes = !s.moved || strip || drift || c.bar || !c.hourPx ? 0
        : Math.round(((y - s.sy + scrollY() - s.from) / c.hourPx) * 4) * 15;
      return { x: c.x + x - s.sx, y: c.y + y - s.sy, days, minutes, edge: held ? 0 : zone, cancel };
    };
    const page = (dir: -1 | 1) => {
      s.et = undefined; s.ed = 0; s.lock = dir;
      s.cur = isoOf(dayNo(s.cur) + dir * (o.current.view === 'week' ? 7 : 1));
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
      off(s.t); s.t = undefined;
      s.at = 0; s.from = scrollY(); s.view = o.current.view;
      const l = link();
      if (l) { l.drag = true; l.hold = null; }
      s.phase = 'drag'; s.origin = s.cur = o.current.date; s.lock = 0; s.ed = 0;
      s.col = weekColumnAt(s.sx, o.current.width);
      update(s.px, s.py);
    };
    const grant = (x: number, y: number) => {
      if (s.phase !== 'armed' || !s.card) return;
      off(s.t);
      if (!o.current.canMove(s.card.key)) return quick();
      s.phase = 'pressed'; s.sx = s.px = x; s.sy = s.py = y; s.moved = false; s.vert = false;
      s.t = setTimeout(start, HOLD_MS);
    };
    const move = (x: number, y: number, n: number) => {
      if (n > 1) return reset(true);
      s.px = x; s.py = y;
      if (!s.moved && Math.hypot(x - s.sx, y - s.sy) > SLOP) s.moved = true;
      if (Math.abs(y - s.sy) > DRIFT) s.vert = true;
      if (s.phase === 'pressed' && s.moved) start();
      else if (s.phase === 'drag') update(x, y);
    };
    const release = (x: number, y: number) => {
      if (s.phase === 'pressed') return quick();
      if (s.phase !== 'drag' || !s.card) return;
      const p = calc(x, y);
      const key = s.card.key, origin = s.origin, landing = s.cur;
      // Край ждёт перелистывания (и повторно после ухода в центр) — отпускание отменяет перенос
      // Нулевой сдвиг (в том числе после нескольких перелистываний) — назад на исходный период
      if (p.cancel || p.edge || (!p.days && !p.minutes)) return reset(true);
      reset(false);
      o.current.onDrop(key, p.days, p.minutes, origin, landing);
    };
    const handlers: PanResponderInstance['panHandlers'] = PanResponder.create({
      onStartShouldSetPanResponder: () => s.phase === 'armed',
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      // Второй палец коснулся — отмена сразу, без ожидания движения
      onPanResponderStart: (_e, g) => { if (g.numberActiveTouches > 1 && s.phase !== 'idle') reset(true); },
      onPanResponderGrant: (e) => grant(e.nativeEvent.pageX, e.nativeEvent.pageY),
      onPanResponderMove: (e, g) => move(e.nativeEvent.pageX, e.nativeEvent.pageY, g.numberActiveTouches),
      onPanResponderRelease: (e) => release(e.nativeEvent.pageX ?? s.px, e.nativeEvent.pageY ?? s.py),
      onPanResponderTerminate: () => reset(true),
    }).panHandlers;
    const cancel = () => { if (s.phase !== 'idle') reset(true); };
    return { arm, handlers, cancel };
  });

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

  return { arm: api.arm, card, handlers: api.handlers, preview, cancel: api.cancel };
}
