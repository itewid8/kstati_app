import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { Icon, SnowCap, WINTER, radius, spacing, type as T, useTheme } from '@/ui';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';

export type FolderRow = { id:string; title:string; folder:boolean; time:string; preview:string; count:number; color:string; readOnly:boolean; owner?:string; shared?:boolean; compactTime?:string };
export type BoardProps = {
 rows: FolderRow[]; path: {id:string|null; title:string}[]; view:'icons'|'list'; selected:readonly string[]|null; allSelected:boolean;
 onView:(v:'icons'|'list')=>void; onGo:(id:string|null)=>void; onOpen:(row:FolderRow)=>void; onHold:(id:string)=>void; onToggle:(id:string)=>void; onAll:()=>void; onCancel:()=>void;
 onDrop:(ids:string[],to:string|null,place?:{before?:string;after?:string})=>void;
 onCreate?:()=>void; onMore?:()=>void;
};

type Rect = { x: number; y: number; w: number; h: number };
type Target = { key: string; edge: 'in' | 'before' | 'after'; to: string | null; place?: { before?: string; after?: string } };
type WebTouch = { identifier: number; clientX: number; clientY: number; target: WebTarget };
type WebEvent = { type: string; cancelable: boolean; changedTouches?: ArrayLike<WebTouch>; touches?: ArrayLike<WebTouch>; preventDefault: () => void; stopImmediatePropagation: () => void };
type WebTarget = { addEventListener: WebListener; removeEventListener: WebListener };
type WebListener = (name: string, fn: (e: WebEvent) => void, options: { capture: boolean; passive: boolean }) => void;

const WEB = Platform.OS === 'web';
const scope = globalThis as unknown as { scrollX?: number; scrollY?: number; addEventListener?: WebListener; removeEventListener?: WebListener };
const COLUMNS = 4;
const CELL_BORDER = 1.5;
const CELL_TOP = 2.5;
const ART_H = 36;
const META_GAP = 1;
// Часть высоты ряда, которая не зависит от масштаба текста.
const ROW_FIXED = 2 * spacing[2] + 2 * CELL_BORDER + CELL_TOP + ART_H + spacing[7] + META_GAP;
// Ширина символа моноширинного шрифта в долях кегля, с небольшим запасом.
const MONO_CHAR = 0.62;
const PAGER_H = 28;
const noSelect = WEB ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as unknown as ViewStyle) : null;

export function FolderBoard(p: BoardProps) {
  const theme = useTheme();
  const { c } = theme;
  const blue = theme.person('blue');
  const live = useRef(p);
  live.current = p;

  const [locked, setLocked] = useState(false);
  const [drag, setDrag] = useState<string[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);
  const armed = useRef<string[] | null>(null);
  const moving = useRef(false);
  const quiet = useRef(false);
  const touchId = useRef<number | null>(null);
  const nodes = useRef(new Map<string, View>());
  const rects = useRef<Record<string, Rect | undefined>>({});
  const finger = useRef({ x: 0, y: 0 });
  const offset = useRef(0);
  const contentH = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const scroller = useRef<ScrollView>(null);
  const [pathW, setPathW] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const edgeSince = useRef(0);
  const swiped = useRef(false);
  const icons = p.view === 'icons';
  const lead = p.onCreate ? 1 : 0;
  const total = p.rows.length + lead;
  const resize = useFontScaler();
  const scale = useUiScale();
  const titleH = 2 * Math.round(resize(T.desktopItemTitle.lineHeight, scale));
  const metaLine = Math.round(resize(T.rowMeta.lineHeight, scale));
  // Строка автора нужна, только если в папке есть чужие записи.
  const metaH = metaLine * (p.rows.some((r) => r.owner) ? 2 : 1);
  // Единая метрика: шаг рядов и ёмкость страницы.
  const rowH = Math.ceil(ROW_FIXED + titleH + metaH);
  const metaChars = (box.w / COLUMNS - 2 * CELL_BORDER) / (resize(T.rowMeta.fontSize, scale) * MONO_CHAR);
  // Если дата со временем не помещается, оставляем только дату.
  const shortTime = (row: FolderRow) => {
    if (row.time.length <= metaChars || !row.compactTime) return row.time;
    return row.compactTime.length <= metaChars ? row.compactTime : row.compactTime.split(' ')[0];
  };
  const fit = (h: number) => COLUMNS * Math.max(1, Math.floor(h / rowH));
  // box включает место индикатора, поэтому его появление не меняет замер и не вызывает дрожания.
  const paged = box.h > 0 && total > fit(box.h);
  const gridH = paged ? Math.max(0, box.h - PAGER_H) : box.h;
  const capacity = fit(gridH);
  const pages = paged ? Math.ceil(total / capacity) : 1;
  // Обработчики жеста созданы один раз, поэтому размеры страниц читают отсюда.
  const layout = useRef({ w: 0, pages: 1 });
  layout.current = { w: box.w, pages };
  const ghost = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  const reg = (key: string, node: View | null) => {
    if (node) nodes.current.set(key, node);
    else nodes.current.delete(key);
  };

  // Строки хранятся в координатах содержимого, чтобы автопрокрутка не требовала нового измерения.
  const measure = () => {
    nodes.current.get('root')?.measure((_x, _y, _w, _h, x, y) => { rects.current.page = { x, y, w: 0, h: 0 }; });
    nodes.current.forEach((node, key) => node.measureInWindow((x, y, w, h) => {
      const shift = key.startsWith('row:') ? offset.current : 0;
      rects.current[key] = live.current.view === 'icons' ? { x: x + shift, y, w, h } : { x, y: y + shift, w, h };
    }));
  };

  // Касание приходит в координатах страницы; на Android они могут отличаться от окна на высоту статус-бара.
  const local = () => {
    const { root, page } = rects.current;
    const dx = WEB ? scope.scrollX ?? 0 : root && page ? page.x - root.x : 0;
    const dy = WEB ? scope.scrollY ?? 0 : root && page ? page.y - root.y : 0;
    return { x: finger.current.x - dx, y: finger.current.y - dy };
  };

  const hit = (): Target | null => {
    const q = live.current;
    const ids = armed.current;
    if (!ids) return null;
    const { x, y } = local();
    const inside = (r: Rect | undefined) => !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    const above = q.path.slice(0, -1);
    const parent = above[above.length - 1];
    if (parent && inside(rects.current.back)) return { key: 'back', edge: 'in', to: parent.id };
    for (const [i, step] of above.entries()) {
      if (nodes.current.has('path:' + i) && inside(rects.current['path:' + i])) return { key: 'path:' + i, edge: 'in', to: step.id };
    }
    if (!inside(rects.current.scroll)) return null;
    const here = q.path[q.path.length - 1]?.id ?? null;
    for (const row of q.rows) {
      const key = 'row:' + row.id;
      const saved = rects.current[key];
      if (!saved) continue;
      const r = q.view === 'icons' ? { ...saved, x: saved.x - offset.current } : { ...saved, y: saved.y - offset.current };
      if (!inside(r)) continue;
      if (row.readOnly || ids.includes(row.id)) return null;
      const pos = q.view === 'list' ? (y - r.y) / r.h : (x - r.x) / r.w;
      const edge = row.folder ? 0.25 : 0.5;
      if (pos < edge) return { key, edge: 'before', to: here, place: { before: row.id } };
      if (pos >= 1 - edge) return { key, edge: 'after', to: here, place: { after: row.id } };
      return row.folder ? { key, edge: 'in', to: row.id } : null;
    }
    return null;
  };

  const retarget = () => {
    const next = hit();
    const prev = targetRef.current;
    if (next?.key === prev?.key && next?.edge === prev?.edge) return;
    targetRef.current = next;
    setTarget(next);
  };

  const move = (x: number, y: number) => {
    finger.current = { x, y };
    const at = local();
    const root = rects.current.root;
    if (root) ghost.setValue({ x: Math.max(0, Math.min(at.x - root.x + 12, root.w - 170)), y: Math.max(0, at.y - root.y - 46) });
    retarget();
  };

  const goPage = (n: number) => {
    pageRef.current = n;
    setPage(n);
    offset.current = n * layout.current.w;
    scroller.current?.scrollTo({ x: offset.current, y: 0, animated: false });
  };

  const autoScroll = () => {
    const v = rects.current.scroll;
    if (!v) return;
    const { x, y } = local();
    if (live.current.view === 'icons') {
      // Страница листается, только если палец задержался у края.
      const dir = y < v.y || y > v.y + v.h ? 0 : x < v.x + 24 ? -1 : x > v.x + v.w - 24 ? 1 : 0;
      const to = pageRef.current + dir;
      if (!dir || to < 0 || to >= layout.current.pages) {
        edgeSince.current = 0;
        return;
      }
      const now = Date.now();
      if (!edgeSince.current) edgeSince.current = now;
      if (now - edgeSince.current < 600) return;
      edgeSince.current = now;
      goPage(to);
      retarget();
      return;
    }
    if (x < v.x || x > v.x + v.w || y < v.y) return;
    const step = y < v.y + 40 ? -10 : y > v.y + v.h - 40 ? 10 : 0;
    const next = Math.max(0, Math.min(contentH.current - v.h, offset.current + step));
    if (!step || next === offset.current) return;
    offset.current = next;
    scroller.current?.scrollTo({ y: next, animated: false });
    retarget();
  };

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const finish = (commit: boolean) => {
    const ids = armed.current;
    const to = targetRef.current;
    stopTimer();
    armed.current = null;
    moving.current = false;
    targetRef.current = null;
    edgeSince.current = 0;
    // Глушим только click текущего жеста: он приходит сразу за отпусканием, до следующей задачи.
    quiet.current = true;
    setTimeout(() => { quiet.current = false; }, 0);
    setDrag(null);
    setTarget(null);
    setLocked(false);
    if (commit && ids && to) live.current.onDrop(ids, to.to, to.place);
  };

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => {
      // Касания в браузере ведёт отдельная ветка ниже.
      if (touchId.current !== null || !armed.current || Math.hypot(g.dx, g.dy) < 4) return false;
      moving.current = true;
      return true;
    },
    onPanResponderGrant: (e) => {
      finger.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      setDrag(armed.current);
      stopTimer();
      timer.current = setInterval(autoScroll, 30);
    },
    onPanResponderMove: (_e, g) => move(g.moveX, g.moveY),
    onPanResponderRelease: () => finish(true),
    onPanResponderTerminate: () => finish(false),
    onPanResponderReject: () => finish(false),
    onPanResponderTerminationRequest: () => false,
  })).current;

  useEffect(() => {
    if (drag) measure();
  }, [drag, p.rows, p.view, pathW, box, capacity, rowH]);

  const level = p.path[p.path.length - 1]?.id ?? null;
  useEffect(() => {
    goPage(0);
  }, [level, p.view]);

  // После удаления или поворота экрана остаёмся на существующей странице.
  useEffect(() => {
    if (!icons || !box.w) return;
    const next = Math.min(pageRef.current, pages - 1);
    if (next !== pageRef.current || Math.abs(offset.current - next * box.w) > 1) goPage(next);
  }, [icons, pages, box.w]);

  // Web listeners подписываются один раз, а актуальные функции берут отсюда.
  const webHandlers = useRef<{
    autoScroll: typeof autoScroll;
    move: typeof move;
    finish: typeof finish;
  } | null>(null);
  useEffect(() => {
    webHandlers.current = { autoScroll, move, finish };
  });

  useEffect(() => {
    // В браузере после удержания нужно остановить собственную прокрутку и контекстное меню.
    const block = (e: WebEvent) => {
      if (!armed.current) return;
      if (e.cancelable) e.preventDefault();
      if (e.type === 'contextmenu') e.stopImmediatePropagation();
    };
    const options = { capture: true, passive: false };

    // Слушаем сам Touch.target: его события приходят, даже если элемент убрали из документа.
    let source: WebTarget | null = null;
    let from = { x: 0, y: 0 };
    const own = (e: WebEvent) => Array.from<WebTouch>(e.changedTouches ?? []).find((t) => t.identifier === touchId.current);
    const place = (t: WebTouch) => webHandlers.current?.move(t.clientX + (scope.scrollX ?? 0), t.clientY + (scope.scrollY ?? 0));
    const touchMove = (e: WebEvent) => {
      if (!armed.current) {
        // Обычный свайп: удержание в этом касании уже не должно выделять.
        const m = own(e);
        if (m && Math.hypot(m.clientX - from.x, m.clientY - from.y) > 8) swiped.current = true;
        return;
      }
      if (e.cancelable) e.preventDefault();
      const t = own(e);
      if (!t) return;
      if (!moving.current) {
        if (Math.hypot(t.clientX - from.x, t.clientY - from.y) < 4) return;
        moving.current = true;
        setDrag(armed.current);
        stopTimer();
        timer.current = setInterval(() => webHandlers.current?.autoScroll(), 30);
      }
      place(t);
    };
    const touchEnd = (e: WebEvent) => {
      const t = own(e);
      if (!t) return;
      release();
      if (!armed.current) {
        if (e.type === 'touchcancel') swiped.current = true;
        return;
      }
      if (e.cancelable) e.preventDefault();
      const commit = moving.current && e.type === 'touchend';
      if (commit) place(t);
      webHandlers.current?.finish(commit);
    };
    const release = () => {
      source?.removeEventListener('touchmove', touchMove, options);
      source?.removeEventListener('touchend', touchEnd, options);
      source?.removeEventListener('touchcancel', touchEnd, options);
      source = null;
      touchId.current = null;
    };
    const touchStart = (e: WebEvent) => {
      const active = Array.from<WebTouch>(e.touches ?? []);
      if (touchId.current !== null && active.some((t) => t.identifier === touchId.current)) return;
      release();
      const t = Array.from<WebTouch>(e.changedTouches ?? [])[0];
      if (!t) return;
      touchId.current = t.identifier;
      from = { x: t.clientX, y: t.clientY };
      swiped.current = false;
      source = t.target;
      source.addEventListener('touchmove', touchMove, options);
      source.addEventListener('touchend', touchEnd, options);
      source.addEventListener('touchcancel', touchEnd, options);
    };
    const startOptions = { capture: true, passive: true };
    const board = WEB ? (nodes.current.get('root') as unknown as WebTarget | undefined) : undefined;
    const mouseDown = () => { swiped.current = false; };
    board?.addEventListener('touchstart', touchStart, startOptions);
    board?.addEventListener('mousedown', mouseDown, startOptions);

    if (WEB) {
      scope.addEventListener?.('touchmove', block, options);
      scope.addEventListener?.('contextmenu', block, options);
    }
    return () => {
      stopTimer();
      release();
      board?.removeEventListener('touchstart', touchStart, startOptions);
      board?.removeEventListener('mousedown', mouseDown, startOptions);
      if (WEB) {
        scope.removeEventListener?.('touchmove', block, options);
        scope.removeEventListener?.('contextmenu', block, options);
      }
    };
  }, []);

  const selecting = p.selected !== null;
  const shownPage = Math.min(page, pages - 1);
  const otherView = icons ? 'list' : 'icons';
  const last = p.path.length - 1;
  // Сколько родителей помещается, если оставить место текущей папке; корень виден всегда.
  const room = pathW > 0 ? Math.max(1, Math.floor((pathW - 88) / 28)) : p.path.length;
  const shown = (i: number) => i === 0 || i === last || i > last - room;
  const parent = last > 0 ? p.path[last - 1] : undefined;
  const dragTitle = drag?.length === 1 ? p.rows.find((r) => r.id === drag[0])?.title || 'Без названия' : 'Выбрано ' + (drag?.length ?? 0);

  const hold = (row: FolderRow) => {
    if (row.readOnly || swiped.current) return;
    // Удержание могло остановить прокрутку между страницами.
    if (icons && Math.abs(offset.current - pageRef.current * box.w) > 1) goPage(pageRef.current);
    const now = p.selected;
    const own = (now ?? []).filter((id) => !p.rows.some((r) => r.id === id && r.readOnly));
    armed.current = own.includes(row.id) ? own : [...own, row.id];
    setLocked(true);
    if (now === null) p.onHold(row.id);
    else if (!now.includes(row.id)) p.onToggle(row.id);
  };
  const press = (row: FolderRow) => {
    if (armed.current || quiet.current) return;
    if (!selecting) p.onOpen(row);
    else if (!row.readOnly) p.onToggle(row.id);
  };

  const renderRow = (row: FolderRow) => {
    const key = 'row:' + row.id;
    const list = p.view === 'list';
    const checked = !!p.selected?.includes(row.id);
    const aim = target?.key === key ? target.edge : null;
    const title = row.title || 'Без названия';
    const meta = [row.owner, row.time].filter(Boolean).join(' · ');
    // «Общая» не показываем, но сообщаем скринридеру.
    const spoken = [row.owner || (row.shared ? 'Общая' : ''), row.time].filter(Boolean).join(' · ');
    const disabled = selecting && row.readOnly;
    // Смена роли меняет DOM-элемент в браузере, поэтому ждём конца жеста.
    const asCheck = selecting && !locked;
    const border = checked || aim === 'in' ? c.accent : 'transparent';
    const mark = checked ? (
      <View style={[s.check, { backgroundColor: c.accent }]}><Text style={[s.checkText, { color: c.bg }]}>✓</Text></View>
    ) : null;
    return (
      <Pressable
        key={row.id}
        ref={(n) => { reg(key, n); }}
        disabled={disabled}
        delayLongPress={350}
        onPress={() => press(row)}
        onLongPress={row.readOnly ? undefined : () => hold(row)}
        onPressOut={() => { if (touchId.current === null && armed.current && !moving.current) finish(false); }}
        accessibilityRole={asCheck ? 'checkbox' : 'button'}
        accessibilityState={asCheck ? { checked, disabled } : undefined}
        aria-checked={asCheck ? checked : undefined}
        accessibilityLabel={[row.folder ? 'Папка ' + title + ', записей: ' + row.count : title, spoken].filter(Boolean).join(', ')}
        style={[list ? s.full : s.quarter, !list && { height: rowH }, { opacity: disabled || drag?.includes(row.id) ? 0.4 : 1 }]}
      >
        {list ? (
          <View style={[s.line, { borderColor: border, borderRadius: radius.control, backgroundColor: checked || aim === 'in' ? c.panel : 'transparent' }]}>
            <View style={s.lead}>
              {row.folder ? <Icon name='folder' color={row.color} size={22} /> : (
                <View style={[s.sheet, { borderColor: c.muted }]}>
                  <View style={[s.stroke, { backgroundColor: c.muted }]} />
                  <View style={[s.stroke, { backgroundColor: c.muted }]} />
                </View>
              )}
            </View>
            <View style={s.grow}>
              <Text numberOfLines={1} style={[T.rowTitle, { color: c.text }]}>{title}</Text>
              {!!row.preview && <Text numberOfLines={1} style={[T.detail, { color: c.muted }]}>{row.preview}</Text>}
              {!!meta && <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>{meta}</Text>}
            </View>
            {row.folder && <Text style={[T.inlineValue, { color: c.muted }]}>{row.count}</Text>}
            {mark}
          </View>
        ) : (
          <View style={[s.cell, { borderColor: border, borderRadius: radius.control, backgroundColor: checked || aim === 'in' ? c.panel : 'transparent' }]}>
            <View style={s.art}>
              {row.folder ? (
                <View style={s.folder}>
                  <View style={[s.tab, { backgroundColor: row.color }]} />
                  <View style={[s.back, { backgroundColor: row.color }]} />
                  <View style={s.paper} />
                  <View style={[s.pocket, { backgroundColor: row.color }]}>
                    <Text numberOfLines={1} style={s.number}>{row.count}</Text>
                  </View>
                </View>
              ) : (
                <View style={s.note}>
                  <View style={s.noteLine} />
                  <View style={s.noteLine} />
                  <View style={[s.noteLine, s.noteShort]} />
                  <View style={[s.cut, { borderTopColor: checked ? c.panel : c.bg }]} />
                  <View style={s.fold} />
                </View>
              )}
            </View>
            <View style={[s.full, { height: spacing[7] + titleH }]}>
              <Text numberOfLines={2} style={[s.name, { color: c.text }]}>{title}</Text>
            </View>
            <View style={[s.meta, { height: metaH }]}>
              {!!row.time && <Text numberOfLines={1} style={[T.rowMeta, s.center, { color: c.muted }]}>{shortTime(row)}</Text>}
              {!!row.owner && <Text numberOfLines={1} style={[T.rowMeta, s.center, { color: c.muted }]}>{row.owner}</Text>}
            </View>
            {mark && <View style={s.corner}>{mark}</View>}
          </View>
        )}
        {(aim === 'before' || aim === 'after') && (
          <View pointerEvents='none' style={[list ? s.barH : s.barV, list ? (aim === 'before' ? { top: -1 } : { bottom: -1 }) : (aim === 'before' ? { left: -1 } : { right: -1 }), { backgroundColor: c.accent }]} />
        )}
      </Pressable>
    );
  };

  const create = p.onCreate ? (
    <Pressable
      key='create'
      disabled={selecting}
      accessibilityRole='button'
      accessibilityLabel='Создать'
      accessibilityState={{ disabled: selecting }}
      onPress={p.onCreate}
      style={[icons ? s.quarter : s.full, icons && { height: rowH }, { opacity: selecting ? 0.4 : 1 }]}
    >
      <View style={[icons ? s.cell : s.line, { borderColor: 'transparent' }]}>
        <View style={icons ? s.art : s.lead}>
          <View style={[s.plus, icons ? null : s.plusSmall, { borderColor: c.muted, backgroundColor: c.panel }]}>
            <Icon name='plus' color={blue} size={icons ? 18 : 14} />
          </View>
        </View>
        <Text numberOfLines={1} style={[icons ? s.name : T.rowTitle, { color: blue }]}>Создать</Text>
      </View>
    </Pressable>
  ) : null;
  const empty = !create && !p.rows.length ? (
    <Text style={[T.detail, s.full, s.center, { color: c.muted, paddingVertical: spacing[12] }]}>Здесь пока пусто</Text>
  ) : null;
  const pageRows = (n: number) => p.rows.slice(Math.max(0, n * capacity - lead), (n + 1) * capacity - lead);
  const pageButton = (to: number, label: string, sign: string) => {
    const off = locked || to < 0 || to >= pages;
    return (
      <Pressable disabled={off} accessibilityRole='button' accessibilityLabel={label} hitSlop={4} onPress={() => goPage(to)} style={[s.pageButton, { opacity: off ? 0.3 : 1 }]}>
        <Text style={[s.pageSign, { color: c.text }]}>{sign}</Text>
      </Pressable>
    );
  };

  return (
    <View ref={(n) => { reg('root', n); }} collapsable={false} style={[s.root, noSelect]} {...pan.panHandlers}>
      <View style={[s.top, { backgroundColor: c.text, borderRadius: radius.control }]}>
        {WINTER && <View pointerEvents='none' style={StyleSheet.absoluteFill}><SnowCap seed={19} /></View>}
        {selecting && !drag ? (
          <View style={s.selection}>
            <Text numberOfLines={1} style={[s.topText, s.shrink, { color: c.bg }]}>Выбрано {p.selected?.length ?? 0}</Text>
            <Pressable accessibilityRole='button' hitSlop={4} onPress={p.onAll} style={s.topButton}>
              <Text numberOfLines={1} style={[s.topText, { color: c.bg }]}>{p.allSelected ? 'Снять выделение' : 'Выделить всё'}</Text>
            </Pressable>
            <Pressable accessibilityRole='button' accessibilityLabel='Отменить выбор' hitSlop={4} onPress={p.onCancel} style={s.topButton}>
              <Text numberOfLines={1} style={[s.topText, { color: c.bg }]}>Отмена</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {parent && (
              <Pressable ref={(n) => { reg('back', n); }} accessibilityRole='button' accessibilityLabel={'Назад: ' + parent.title} onPress={() => p.onGo(parent.id)} style={[s.iconButton, { borderRadius: radius.control, backgroundColor: target?.key === 'back' ? c.accent : 'transparent' }]}>
                <Icon name='back' color={c.bg} size={18} />
              </Pressable>
            )}
            <View style={[s.grow, s.path]} onLayout={(e) => setPathW(e.nativeEvent.layout.width)}>
              {p.path.map((step, i) => !shown(i) ? null : (
                <View key={step.id ?? 'root'} style={[s.crumbWrap, i === last ? s.crumbCurrent : s.crumbParent]}>
                  {i > 0 && <Text style={[s.topText, s.slash, { color: c.bg }]}>{shown(i - 1) ? '/' : '/…/'}</Text>}
                  <Pressable
                    ref={(n) => { reg('path:' + i, n); }}
                    disabled={i === last}
                    accessibilityRole={i === last ? 'header' : 'button'}
                    onPress={() => p.onGo(step.id)}
                    style={[s.crumb, { borderRadius: radius.control, backgroundColor: target?.key === 'path:' + i ? c.accent : 'transparent' }]}
                  >
                    <Text numberOfLines={1} style={[s.topText, { color: c.bg, opacity: i === last ? 1 : 0.7 }]}>{step.title}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <Pressable accessibilityRole='button' accessibilityLabel={icons ? 'Показать списком' : 'Показать ярлыками'} onPress={() => p.onView(otherView)} style={s.viewButton}>
              <Icon name={icons ? 'list' : 'grid'} color={c.bg} size={14} />
              <Text numberOfLines={1} style={[s.topText, { color: c.bg }]}>{icons ? 'Список' : 'Ярлыки'}</Text>
            </Pressable>
            {p.onMore && (
              <Pressable accessibilityRole='button' accessibilityLabel='Меню' onPress={p.onMore} style={s.iconButton}>
                <Icon name='dots' color={c.bg} size={18} />
              </Pressable>
            )}
          </>
        )}
      </View>

      <View
        ref={(n) => { reg('scroll', n); }}
        collapsable={false}
        style={s.scroll}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setBox((old) => (old.w === w && old.h === h ? old : { w, h }));
        }}
      >
        <ScrollView
          key={p.view}
          ref={scroller}
          horizontal={icons}
          pagingEnabled={icons}
          showsHorizontalScrollIndicator={false}
          style={s.scroll}
          scrollEnabled={!locked}
          scrollEventThrottle={16}
          onScroll={(e) => {
            const at = e.nativeEvent.contentOffset;
            offset.current = icons ? at.x : at.y;
            if (!icons || !box.w) return;
            const n = Math.max(0, Math.min(pages - 1, Math.round(at.x / box.w)));
            if (n === pageRef.current) return;
            pageRef.current = n;
            setPage(n);
          }}
          onContentSizeChange={(_w, h) => { contentH.current = h; }}
          contentContainerStyle={icons ? null : s.content}
        >
          {icons ? Array.from({ length: box.w ? pages : 0 }, (_, n) => (
            <View key={n} style={[s.grid, { width: box.w, height: gridH }]}>
              {n === 0 && (create || empty)}
              {pageRows(n).map(renderRow)}
            </View>
          )) : (
            <>
              {create || empty}
              {p.rows.map(renderRow)}
            </>
          )}
        </ScrollView>
        {icons && paged && (
          <View style={s.pager}>
            {pageButton(shownPage - 1, 'Предыдущая страница', '‹')}
            <Text accessibilityLabel={'Страница ' + (shownPage + 1) + ' из ' + pages} style={[s.topText, { color: c.muted }]}>{shownPage + 1} / {pages}</Text>
            {pageButton(shownPage + 1, 'Следующая страница', '›')}
          </View>
        )}
      </View>

      {drag && (
        <Animated.View pointerEvents='none' style={[s.ghost, { backgroundColor: c.accent, borderRadius: radius.control, transform: ghost.getTranslateTransform() }]}>
          <Text numberOfLines={1} style={[s.topText, { color: c.bg }]}>{dragTitle}</Text>
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  top: { height: 36, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, marginBottom: 8 },
  topText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  topButton: { height: 36, justifyContent: 'center' },
  selection: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 6 },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  viewButton: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  path: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  crumbParent: { flexShrink: 1000, minWidth: 28 },
  crumbCurrent: { flexShrink: 1, minWidth: 0 },
  crumbWrap: { flexDirection: 'row', alignItems: 'center' },
  crumb: { height: 32, maxWidth: 130, flexShrink: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: 4 },
  slash: { opacity: 0.5, flexShrink: 0 },
  pager: { height: PAGER_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pageButton: { width: 36, height: 28, alignItems: 'center', justifyContent: 'center' },
  pageSign: { fontSize: 20, lineHeight: 24, fontWeight: '600' },
  scroll: { flex: 1 },
  content: { paddingBottom: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', overflow: 'hidden' },
  full: { width: '100%' },
  quarter: { width: `${100 / COLUMNS}%`, paddingVertical: spacing[2] },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingVertical: 4, borderWidth: 1.5 },
  lead: { width: 24, alignItems: 'center' },
  sheet: { width: 16, height: 20, borderWidth: 1.5, borderRadius: 3, justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  stroke: { height: 1.5 },
  // До иконки 14 px от шапки: её отступ 8 + ячейка 2 + рамка 1.5 + 2.5.
  cell: { flex: 1, alignItems: 'center', paddingTop: CELL_TOP, borderWidth: CELL_BORDER, overflow: 'hidden' },
  art: { height: ART_H, alignItems: 'center', justifyContent: 'flex-start' },
  name: { ...T.desktopItemTitle, width: '100%', marginTop: spacing[7], textAlign: 'center' },
  meta: { width: '100%', marginTop: META_GAP },
  plus: { width: 36, height: 36, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  plusSmall: { width: 24, height: 24, borderRadius: 6 },
  folder: { width: 44, height: 36 },
  tab: { position: 'absolute', left: 0, top: 0, width: 19, height: 9, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  back: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 0, borderRadius: 5, borderTopLeftRadius: 0 },
  paper: { position: 'absolute', left: 4, right: 4, top: 8, height: 14, borderRadius: 2, backgroundColor: '#fff' },
  pocket: { position: 'absolute', left: 0, right: 0, top: 14, bottom: 0, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, alignItems: 'flex-start', justifyContent: 'flex-end', paddingLeft: 5, paddingBottom: 2 },
  number: { color: '#fff', fontSize: 11, lineHeight: 13, fontWeight: '700' },
  note: { width: 32, height: 36, borderWidth: 1, borderColor: '#d9dde3', borderRadius: 5, backgroundColor: '#fff', paddingTop: 13, paddingHorizontal: 5, gap: 4 },
  noteLine: { height: 1.5, borderRadius: 1, backgroundColor: '#c3c7ce' },
  noteShort: { width: '60%' },
  cut: { position: 'absolute', top: -1, right: -1, width: 0, height: 0, borderTopWidth: 10, borderLeftWidth: 10, borderLeftColor: 'transparent' },
  fold: { position: 'absolute', top: -1, right: -1, width: 0, height: 0, borderBottomWidth: 10, borderBottomColor: '#d9dde3', borderRightWidth: 10, borderRightColor: 'transparent' },
  corner: { position: 'absolute', top: 4, right: 4 },
  check: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  barH: { position: 'absolute', left: 0, right: 0, height: 3, borderRadius: 2 },
  barV: { position: 'absolute', top: 4, bottom: 4, width: 3, borderRadius: 2 },
  ghost: { position: 'absolute', left: 0, top: 0, maxWidth: 170, paddingHorizontal: 10, paddingVertical: 7, zIndex: 10, elevation: 6 },
});
