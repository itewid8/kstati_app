import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { Icon, SnowCap, WINTER, radius, spacing, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';

export type FolderRow = { id:string; title:string; folder:boolean; time:string; preview:string; count:number; color:string; readOnly:boolean; owner?:string; shared?:boolean };
export type BoardProps = {
 rows: FolderRow[]; path: {id:string|null; title:string}[]; view:'icons'|'list'; selected:readonly string[]|null; allSelected:boolean;
 onView:(v:'icons'|'list')=>void; onGo:(id:string|null)=>void; onOpen:(row:FolderRow)=>void; onHold:(id:string)=>void; onToggle:(id:string)=>void; onAll:()=>void; onCancel:()=>void;
 onDrop:(ids:string[],to:string|null,place?:{before?:string;after?:string})=>void;
 onCreate?:()=>void; onMore?:()=>void; body?:string; onBody?:()=>void; onArchive?:()=>void; archiveCount?:number;
};

type Rect = { x: number; y: number; w: number; h: number };
type Target = { key: string; edge: 'in' | 'before' | 'after'; to: string | null; place?: { before?: string; after?: string } };
type WebTouch = { identifier: number; clientX: number; clientY: number; target: WebTarget };
type WebEvent = { type: string; cancelable: boolean; changedTouches?: ArrayLike<WebTouch>; touches?: ArrayLike<WebTouch>; preventDefault: () => void; stopImmediatePropagation: () => void };
type WebTarget = { addEventListener: WebListener; removeEventListener: WebListener };
type WebListener = (name: string, fn: (e: WebEvent) => void, options: { capture: boolean; passive: boolean }) => void;

const WEB = Platform.OS === 'web';
const scope = globalThis as unknown as { scrollX?: number; scrollY?: number; addEventListener?: WebListener; removeEventListener?: WebListener };
const noSelect = WEB ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as unknown as ViewStyle) : null;

export function FolderBoard(p: BoardProps) {
  const { c } = useTheme();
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
  const ghost = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  const reg = (key: string, node: View | null) => {
    if (node) nodes.current.set(key, node);
    else nodes.current.delete(key);
  };

  // Строки хранятся в координатах содержимого, чтобы автопрокрутка не требовала нового измерения.
  const measure = () => {
    nodes.current.get('root')?.measure((_x, _y, _w, _h, x, y) => { rects.current.page = { x, y, w: 0, h: 0 }; });
    nodes.current.forEach((node, key) => node.measureInWindow((x, y, w, h) => {
      rects.current[key] = { x, y: key.startsWith('row:') ? y + offset.current : y, w, h };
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
    const moved = q.rows.filter((r) => ids.includes(r.id));
    const here = q.path[q.path.length - 1]?.id ?? null;
    for (const row of q.rows) {
      const key = 'row:' + row.id;
      const saved = rects.current[key];
      if (!saved) continue;
      const r = { ...saved, y: saved.y - offset.current };
      if (!inside(r)) continue;
      if (row.readOnly || ids.includes(row.id)) return null;
      const pos = q.view === 'list' ? (y - r.y) / r.h : (x - r.x) / r.w;
      const edge = row.folder ? 0.25 : 0.5;
      if (moved.length > 0 && moved.every((m) => m.folder === row.folder)) {
        if (pos < edge) return { key, edge: 'before', to: here, place: { before: row.id } };
        if (pos >= 1 - edge) return { key, edge: 'after', to: here, place: { after: row.id } };
      }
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

  const autoScroll = () => {
    const v = rects.current.scroll;
    if (!v) return;
    const { x, y } = local();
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
  }, [drag, p.rows, p.view, pathW]);

  const level = p.path[p.path.length - 1]?.id ?? null;
  useEffect(() => {
    offset.current = 0;
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [level]);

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
      if (!armed.current) return;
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
      if (!armed.current) return;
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
      source = t.target;
      source.addEventListener('touchmove', touchMove, options);
      source.addEventListener('touchend', touchEnd, options);
      source.addEventListener('touchcancel', touchEnd, options);
    };
    const startOptions = { capture: true, passive: true };
    const board = WEB ? (nodes.current.get('root') as unknown as WebTarget | undefined) : undefined;
    board?.addEventListener('touchstart', touchStart, startOptions);

    if (WEB) {
      scope.addEventListener?.('touchmove', block, options);
      scope.addEventListener?.('contextmenu', block, options);
    }
    return () => {
      stopTimer();
      release();
      board?.removeEventListener('touchstart', touchStart, startOptions);
      if (WEB) {
        scope.removeEventListener?.('touchmove', block, options);
        scope.removeEventListener?.('contextmenu', block, options);
      }
    };
  }, []);

  const selecting = p.selected !== null;
  const folders = p.rows.filter((r) => r.folder);
  const notes = p.rows.filter((r) => !r.folder);
  const last = p.path.length - 1;
  // Сколько родителей помещается, если оставить место текущей папке; корень виден всегда.
  const room = pathW > 0 ? Math.max(1, Math.floor((pathW - 88) / 28)) : p.path.length;
  const shown = (i: number) => i === 0 || i === last || i > last - room;
  const parent = last > 0 ? p.path[last - 1] : undefined;
  const atRoot = (p.path[last]?.id ?? null) === null;
  const dragTitle = drag?.length === 1 ? p.rows.find((r) => r.id === drag[0])?.title || 'Без названия' : 'Выбрано ' + (drag?.length ?? 0);

  const hold = (row: FolderRow) => {
    if (row.readOnly) return;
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
    const meta = [row.owner || (row.shared ? 'Общая' : ''), row.time].filter(Boolean).join(' · ');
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
        accessibilityLabel={[row.folder ? 'Папка ' + title + ', записей: ' + row.count : title, meta].filter(Boolean).join(', ')}
        style={[list ? s.full : row.folder ? s.third : s.half, { opacity: disabled || drag?.includes(row.id) ? 0.4 : 1 }]}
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
              {!!meta && <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>{meta}</Text>}
            </View>
            {row.folder && <Text style={[T.inlineValue, { color: c.muted }]}>{row.count}</Text>}
            {mark}
          </View>
        ) : row.folder ? (
          <View style={[s.folderCell, { borderColor: border, borderRadius: radius.section, backgroundColor: checked || aim === 'in' ? c.panel : 'transparent' }]}>
            <View style={s.folder}>
              <View style={[s.tab, { backgroundColor: row.color }]} />
              <View style={[s.back, { backgroundColor: row.color }]} />
              <View style={s.paper}><Text numberOfLines={1} style={s.number}>{row.count}</Text></View>
              <View style={[s.pocket, { backgroundColor: row.color }]} />
            </View>
            <Text numberOfLines={2} style={[T.detail, s.center, { color: c.text }]}>{title}</Text>
            {!!meta && <Text numberOfLines={1} style={[T.rowMeta, s.center, { color: c.muted }]}>{meta}</Text>}
            {mark && <View style={s.corner}>{mark}</View>}
          </View>
        ) : (
          <View style={[s.card, { borderColor: border, borderRadius: radius.section, backgroundColor: c.panel, padding: spacing[10] }]}>
            <Text numberOfLines={2} style={[T.rowTitle, { color: c.text }]}>{title}</Text>
            {!!row.preview && <Text numberOfLines={4} style={[T.detail, { color: c.muted }]}>{row.preview}</Text>}
            <View style={s.grow} />
            {!!meta && <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>{meta}</Text>}
            {mark && <View style={s.corner}>{mark}</View>}
          </View>
        )}
        {(aim === 'before' || aim === 'after') && (
          <View pointerEvents='none' style={[list ? s.barH : s.barV, list ? (aim === 'before' ? { top: -1 } : { bottom: -1 }) : (aim === 'before' ? { left: -1 } : { right: -1 }), { backgroundColor: c.accent }]} />
        )}
      </Pressable>
    );
  };

  const section = (title: string, rows: FolderRow[]) => rows.length > 0 && (
    <View key={title}>
      {folders.length > 0 && notes.length > 0 && <Text accessibilityRole='header' style={[T.section, s.heading, { color: c.muted }]}>{title}</Text>}
      <View style={p.view === 'icons' ? s.grid : null}>{rows.map(renderRow)}</View>
    </View>
  );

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
            {p.onCreate && (
              <Pressable accessibilityRole='button' accessibilityLabel='Создать папку' onPress={p.onCreate} style={s.create}>
                <Icon name='plus' color={c.bg} size={14} />
                <Text numberOfLines={1} style={[s.topText, { color: c.bg }]}>Папка</Text>
              </Pressable>
            )}
            {p.onMore && (
              <Pressable accessibilityRole='button' accessibilityLabel='Меню' onPress={p.onMore} style={s.iconButton}>
                <Icon name='dots' color={c.bg} size={18} />
              </Pressable>
            )}
          </>
        )}
      </View>

      <View accessibilityRole='tablist' style={[s.switch, { backgroundColor: c.panel, borderRadius: radius.control, marginVertical: spacing[8] }]}>
        {(['list', 'icons'] as const).map((v) => {
          const on = p.view === v;
          return (
            <Pressable key={v} accessibilityRole='tab' accessibilityState={{ selected: on }} aria-selected={on} hitSlop={4} onPress={() => { if (!on) p.onView(v); }} style={[s.option, { borderRadius: radius.control, backgroundColor: on ? c.bg : 'transparent' }]}>
              <Icon name={v === 'list' ? 'list' : 'grid'} color={on ? c.text : c.muted} size={14} />
              <Text style={[s.topText, { color: on ? c.text : c.muted }]}>{v === 'list' ? 'Список' : 'Ярлыки'}</Text>
            </Pressable>
          );
        })}
      </View>

      <View ref={(n) => { reg('scroll', n); }} collapsable={false} style={s.scroll}>
        <ScrollView
          ref={scroller}
          style={s.scroll}
          scrollEnabled={!locked}
          scrollEventThrottle={16}
          onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; }}
          onContentSizeChange={(_w, h) => { contentH.current = h; }}
          contentContainerStyle={s.content}
        >
          {!!p.body && (
            <Pressable disabled={!p.onBody || selecting} accessibilityRole={p.onBody ? 'button' : 'text'} onPress={p.onBody} style={{ paddingVertical: spacing[8] }}>
              <Text style={[T.detail, { color: c.text }]}>{p.body}</Text>
            </Pressable>
          )}
          {section('Папки', folders)}
          {section('Заметки', notes)}
          {p.rows.length === 0 && !p.body && <Text style={[T.detail, s.empty, { color: c.muted }]}>Здесь пока пусто</Text>}
          {p.onArchive && atRoot && !selecting && (
            <Pressable accessibilityRole='button' onPress={p.onArchive} style={[s.archive, { borderTopColor: c.hair, marginTop: spacing[12] }]}>
              <Text style={[T.rowTitle, s.grow, { color: c.muted }]}>Архив</Text>
              {p.archiveCount !== undefined && <Text style={[T.inlineValue, { color: c.muted }]}>{p.archiveCount}</Text>}
            </Pressable>
          )}
        </ScrollView>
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
  top: { height: 36, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  topText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  topButton: { height: 36, justifyContent: 'center' },
  selection: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 6 },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  create: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  path: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  crumbParent: { flexShrink: 1000, minWidth: 28 },
  crumbCurrent: { flexShrink: 1, minWidth: 0 },
  crumbWrap: { flexDirection: 'row', alignItems: 'center' },
  crumb: { height: 32, maxWidth: 130, flexShrink: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: 4 },
  slash: { opacity: 0.5, flexShrink: 0 },
  switch: { alignSelf: 'flex-start', flexDirection: 'row', padding: 2 },
  option: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10 },
  scroll: { flex: 1 },
  content: { paddingBottom: 24 },
  heading: { marginTop: 8, marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  full: { width: '100%' },
  third: { width: '33.33%', padding: 4 },
  half: { width: '50%', padding: 4 },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingVertical: 4, borderWidth: 1.5 },
  lead: { width: 24, alignItems: 'center' },
  sheet: { width: 16, height: 20, borderWidth: 1.5, borderRadius: 3, justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  stroke: { height: 1.5 },
  folderCell: { flexGrow: 1, alignItems: 'center', gap: 3, paddingVertical: 6, borderWidth: 1.5 },
  folder: { width: 74, height: 58, marginBottom: 2 },
  tab: { position: 'absolute', left: 0, top: 0, width: 32, height: 16, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  back: { position: 'absolute', left: 0, right: 0, top: 7, bottom: 0, borderRadius: 7, borderTopLeftRadius: 0 },
  paper: { position: 'absolute', left: 7, right: 7, top: 13, height: 28, borderRadius: 3, backgroundColor: '#fff', alignItems: 'center', paddingTop: 2 },
  number: { color: '#222', fontSize: 13, lineHeight: 18, fontWeight: '700' },
  pocket: { position: 'absolute', left: 0, right: 0, top: 35, bottom: 0, borderBottomLeftRadius: 7, borderBottomRightRadius: 7 },
  card: { flexGrow: 1, minHeight: 104, gap: 4, borderWidth: 1.5 },
  corner: { position: 'absolute', top: 4, right: 4 },
  check: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  barH: { position: 'absolute', left: 0, right: 0, height: 3, borderRadius: 2 },
  barV: { position: 'absolute', top: 4, bottom: 4, width: 3, borderRadius: 2 },
  empty: { textAlign: 'center', paddingVertical: 40 },
  archive: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth },
  ghost: { position: 'absolute', left: 0, top: 0, maxWidth: 170, paddingHorizontal: 10, paddingVertical: 7, zIndex: 10, elevation: 6 },
});
