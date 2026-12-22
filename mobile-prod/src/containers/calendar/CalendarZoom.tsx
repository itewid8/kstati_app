/**
 * Переходы календаря — как в «Календаре» iOS и Fantastical: двигается только содержимое вида, панели стоят.
 *
 * Щипок (день ↔ неделя ↔ месяц ↔ год): пока пальцы на экране, содержимое следует за ними — масштаб вокруг точки
 * щипка и лёгкое растворение (поток UI). Отпустили дальше порога или резко — вид меняется сразу, без пустого кадра,
 * и новый «вырастает» из точки щипка пружиной, которой передана скорость пальцев; иначе — пружиной назад.
 * Переключатель ДЕНЬ/НЕДЕЛЯ/МЕСЯЦ/ГОД даёт тот же переход из центра.
 *
 * Свайп влево-вправо — соседний период: содержимое идёт за пальцем; дальше четверти ширины или быстрым жестом —
 * уезжает, новый период въезжает с другой стороны пружиной. Стрелки ‹ › и «СЕГОДНЯ» дают тот же въезд.
 * Уменьшение движения в системе — переключение без анимации.
 */
import { useDensity } from '@/ui/density';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';
import type { ViewStyle } from 'react-native';
import { mondayOf } from '@/adapters/calendar/events';
import { instancesIn, parseKey } from '@/adapters/common/tasks';
import { moveBy } from '@/adapters/quick/task';
import { zoomTarget } from '@/adapters/calendar/zoom';
import {
  ZOOM_VIEWS,
  zoomCommits,
  zoomDir,
  zoomFollow,
  zoomNext,
  zoomProgress,
  zoomShift,
  type ZoomDir,
  dayNo,
  GRID,
  isoOf,
  type ZoomView,
} from '@/lib/calendarLayout';
import { toISODate } from '@/lib/dates';
import { instance, weekdayOf } from '@/lib/recur';
import { lastDay, overlaps, spanLabel } from '@/lib/span';
import type { Task } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';
import { useStore } from '@/lib/store';
import { CalendarContentWrap } from '@/screens/calendar/components/CalendarScaffold';
import { CalendarTouch, DragScroll, useCalendarTouch, type DragScrollState, type ArmCard } from '@/screens/calendar/components/useDragMove';
import { WIN, fonts, useDesktop, useTheme } from '@/ui';
import { useInsets } from '../common';
import { moveCalendarTask } from '../lists/bulk';
import { openQuickActions } from '../quick/quickStore';
import { nextDay, prevDay } from './DayContainer';
import { nextMonth, prevMonth } from './MonthContainer';
import { nextWeek, prevWeek } from './WeekContainer';
import { nextYear, prevYear } from './YearContainer';

/** Пружины: «мягкая» для появления вида, «упругая» для возврата под пальцем (близко к UISpringTimingParameters) */
const ENTER = { damping: 26, stiffness: 260, mass: 1 } as const;
const BACK = { damping: 20, stiffness: 300, mass: 0.8 } as const;
const FADE_IN = { duration: 200, easing: Easing.out(Easing.cubic) } as const;

/** Насколько больше/меньше появляется новый вид: крупнее период — «опускается» из большего, мельче — растёт из меньшего */
const ENTER_SCALE = 0.14;
/** Свайп: доля ширины и скорость (px/с), после которых период меняется */
const PAGE_DISTANCE = 0.22;
const PAGE_VELOCITY = 550;
/** Новый период въезжает с этой доли ширины */
const PAGE_ENTER = 0.32;

const STEP: Record<ZoomView, readonly [() => void, () => void]> = {
  day: [prevDay, nextDay],
  week: [prevWeek, nextWeek],
  month: [prevMonth, nextMonth],
  year: [prevYear, nextYear],
};

/** Какой период виден при этой дате: выбор другого дня внутри месяца/недели/года период не меняет — без въезда */
export const periodOf = (view: ZoomView, date: string) =>
  view === 'year' ? date.slice(0, 4) : view === 'month' ? date.slice(0, 7) : view === 'week' ? mondayOf(date) : date;

const LayerStyle = createContext<AnimatedStyle<ViewStyle> | null>(null);

/** Слой содержимого вида (CalendarScaffold оборачивает им сетку): на нём — масштаб, сдвиг, прозрачность */
function ZoomLayer({ children }: { children?: ReactNode }) {
  const style = useContext(LayerStyle);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="box-none">
      {children}
    </Animated.View>
  );
}

type Props = {
  view: ZoomView;
  children: ReactNode;
  /** Текущая прокрутка сетки года (пишет экран года); читается только при щипке из года */
  yearScroll?: { readonly current: number };
};

export function CalendarZoom({ view, children, yearScroll }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useInsets();
  const { bottom: navInset } = useDensity();
  const reduced = useReducedMotion();
  const date = useStore((s) => s.calendarDate);

  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const dir = useSharedValue<ZoomDir>(0);
  const fx = useSharedValue(width / 2);
  const fy = useSharedValue(height / 2);

  /** Откуда пришла смена вида/даты: щипок, свайп — анимацию входа уже знаем; иначе (кнопки) — выводим сами */
  const pending = useRef<{ kind: 'zoom'; dir: ZoomDir; velocity: number } | { kind: 'page'; side: -1 | 1 } | null>(null);
  const prev = useRef({ view, date });
  /** Автоперелистывание при переносе дела: период меняется под пальцем без въезда */
  const still = useRef(false);
  const { c } = useTheme();
  /** Где контейнер на экране: карточки переноса приходят в координатах экрана */
  const box = useRef<View>(null);
  const [org, setOrg] = useState({ x: 0, y: 0 });
  const measure = useCallback(() => {
    box.current?.measureInWindow((x, y) => setOrg((o) => (o.x === x && o.y === y ? o : { x, y })));
  }, []);

  useEffect(() => {
    const was = prev.current;
    // Только размеры (поворот) — флаг тихой смены не трогаем, иначе возврат даты при отмене въедет со сдвигом
    if (was.view === view && was.date === date) return;
    const quiet = still.current;
    still.current = false;
    prev.current = { view, date };
    if (was.view === view && periodOf(view, was.date) === periodOf(view, date)) return;
    const how = pending.current;
    pending.current = null;
    if (reduced || quiet) {
      scale.value = 1;
      opacity.value = 1;
      tx.value = 0;
      ty.value = 0;
      return;
    }
    if (was.view !== view) {
      // Новый вид вырастает из точки щипка (или из центра — переключатель)
      const d: ZoomDir =
        how?.kind === 'zoom' ? how.dir : ZOOM_VIEWS.indexOf(view) > ZOOM_VIEWS.indexOf(was.view) ? 1 : -1;
      if (how?.kind !== 'zoom') {
        fx.value = width / 2;
        fy.value = height / 2;
      }
      const s0 = 1 + d * ENTER_SCALE;
      const shift = zoomShift(s0, fx.value, fy.value, width, height);
      scale.value = s0;
      tx.value = shift.x;
      ty.value = shift.y;
      opacity.value = 0.25;
      const v = how?.kind === 'zoom' ? how.velocity : 0;
      scale.value = withSpring(1, { ...ENTER, velocity: v });
      tx.value = withSpring(0, ENTER);
      ty.value = withSpring(0, ENTER);
      opacity.value = withTiming(1, FADE_IN);
      return;
    }
    // Тот же вид, другой период: въезд сбоку (свайп — со стороны, куда листали; кнопки — по направлению даты)
    const side = how?.kind === 'page' ? how.side : date > was.date ? 1 : -1;
    scale.value = 1;
    ty.value = 0;
    tx.value = side * width * PAGE_ENTER;
    opacity.value = 0.4;
    tx.value = withSpring(0, ENTER);
    opacity.value = withTiming(1, FADE_IN);
  }, [view, date, reduced, width, height, scale, opacity, tx, ty, fx, fy]);

  const commitZoom = useCallback(
    (d: ZoomDir, x: number, y: number, velocity: number) => {
      const s = useStore.getState();
      const target = zoomTarget({
        view,
        date: s.calendarDate,
        dir: d,
        x,
        y,
        frame: { width, height, top: insets.top + WIN.calendar, bottom: insets.bottom + navInset + WIN.bottom },
        today: toISODate(new Date()),
        yearScroll: view === 'year' ? (yearScroll?.current ?? 0) : 0,
      });
      if (!target) return;
      Haptics.selectionAsync().catch(() => {});
      pending.current = { kind: 'zoom', dir: d, velocity };
      s.setCalendarDate(target.date);
      s.setTasksView(target.view);
    },
    [view, width, height, insets, yearScroll, navInset],
  );

  const commitPage = useCallback(
    (side: -1 | 1) => {
      pending.current = { kind: 'page', side: side === 1 ? 1 : -1 };
      const [back, fwd] = STEP[view];
      if (side === 1) fwd();
      else back();
    },
    [view],
  );

  const armTop = insets.top + WIN.calendar;
  const armBottom = insets.bottom + navInset + WIN.bottom;
  const dragScroll = useRef<DragScrollState>({ port: null, hold: null, drag: false });
  const touch = useCalendarTouch({
    scroll: dragScroll,
    view,
    date,
    width,
    height,
    top: armTop,
    bottom: armBottom,
    onPage: (d) => {
      scale.value = 1;
      opacity.value = 1;
      tx.value = 0;
      ty.value = 0;
      const st = useStore.getState();
      if (st.calendarDate === d) return;
      still.current = true;
      st.setCalendarDate(d);
    },
    onQuick: (key) => openQuickActions({ kind: 'task', ...parseKey(key) }),
    onDrop: (key, days, minutes, origin, landing) => moveCalendarTask(key, days, minutes, origin, landing),
    canMove: (key) => {
      const s = useStore.getState();
      const t = s.tasks.find((x) => x.id === parseKey(key).id);
      if (!t || !canEditTask(t, s.groups, s.me?.id)) return false;
      // Чужую серию не двигаем даже с правами
      return !(t.repeat && t.createdBy && t.createdBy !== s.me?.id);
    },
  });
  const cancelArm = touch.cancel;
  // Экран потерял фокус — отмена переноса
  useFocusEffect(useCallback(() => () => cancelArm(), [cancelArm]));

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      runOnJS(cancelArm)();
      fx.value = e.focalX;
      fy.value = e.focalY;
      dir.value = 0;
    })
    .onUpdate((e) => {
      const d = zoomDir(e.scale);
      if (d !== 0) dir.value = d;
      const can = zoomNext(view, dir.value) !== null;
      const s = zoomFollow(e.scale, can);
      const shift = zoomShift(s, fx.value, fy.value, width, height);
      scale.value = s;
      tx.value = shift.x;
      ty.value = shift.y;
      opacity.value = can ? 1 - 0.6 * zoomProgress(e.scale, dir.value) : 1;
    })
    .onEnd((e) => {
      const d = dir.value;
      if (zoomNext(view, d) !== null && zoomCommits(e.scale, e.velocity, d)) {
        // Вид меняется сразу — без ожидания растворения старого; скорость пальцев уходит в пружину нового
        runOnJS(commitZoom)(d, fx.value, fy.value, -d * e.velocity * 0.5);
        return;
      }
      scale.value = withSpring(1, { ...BACK, velocity: e.velocity });
      tx.value = withSpring(0, BACK);
      ty.value = withSpring(0, BACK);
      opacity.value = withTiming(1, FADE_IN);
    });

  // На компьютере мышью дела переносят по сетке, а период листают стрелками
  const desktop = useDesktop();
  const page = Gesture.Pan()
    .enabled(!desktop)
    .maxPointers(1)
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .onStart(() => {
      runOnJS(cancelArm)();
    })
    .onUpdate((e) => {
      tx.value = e.translationX;
      opacity.value = 1 - Math.min(0.5, Math.abs(e.translationX) / width);
    })
    .onEnd((e) => {
      const far = Math.abs(e.translationX) > width * PAGE_DISTANCE;
      const fast = Math.abs(e.velocityX) > PAGE_VELOCITY && Math.sign(e.velocityX) === Math.sign(e.translationX);
      if (e.translationX !== 0 && (far || fast)) {
        // Палец влево — следующий период (он въедет справа)
        const side: -1 | 1 = e.translationX < 0 ? 1 : -1;
        tx.value = withTiming(-side * width * 0.6, { duration: 140, easing: Easing.in(Easing.quad) }, (done) => {
          if (done) runOnJS(commitPage)(side);
        });
        opacity.value = withTiming(0.2, { duration: 140 });
        return;
      }
      tx.value = withSpring(0, { ...BACK, velocity: e.velocityX });
      opacity.value = withTiming(1, FADE_IN);
    });

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const armOn = !desktop && (view === 'day' || view === 'week');
  const card = touch.card;
  return (
    <DragScroll.Provider value={dragScroll}>
      <CalendarTouch.Provider value={armOn ? touch.arm : null}>
        <View ref={box} onLayout={measure} style={styles.fill}>
          <GestureDetector gesture={Gesture.Simultaneous(pinch, page)}>
            <Animated.View style={styles.fill}>
              <LayerStyle.Provider value={style}>
                <CalendarContentWrap.Provider value={ZoomLayer}>{children}</CalendarContentWrap.Provider>
              </LayerStyle.Provider>
            </Animated.View>
          </GestureDetector>
          <View
            {...touch.handlers}
            pointerEvents={card ? 'auto' : 'none'}
            style={[
              styles.abs,
              card
                ? { left: card.x - org.x, top: card.y - org.y, width: card.w, height: card.h, borderRadius: 6, borderColor: c.text, borderWidth: touch.preview ? 0 : 2 }
                : styles.none,
              WEB_GRAB,
            ]}
          />
          {card && touch.preview ? (
            <DragLayer card={card} pv={touch.preview} view={view} date={date} top={armTop} bottom={armBottom} width={width} height={height} org={org} />
          ) : null}
        </View>
      </CalendarTouch.Provider>
    </DragScroll.Provider>
  );
}

const WEB_GRAB = Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as ViewStyle) : null;
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
type Pv = NonNullable<ReturnType<typeof useCalendarTouch>['preview']>;

/** Куда ляжет дело: новая подпись по moveBy и пересечение с другими делами (не блокирует) */
function dragLabel(key: string, days: number, minutes: number) {
  const s = useStore.getState();
  const { id, occ } = parseKey(key);
  const task = s.tasks.find((t) => t.id === id);
  if (!task?.date) return null;
  const shown = occ && task.repeat ? instance(task, occ) : task;
  const next = { ...shown, ...moveBy(shown, days, minutes) } as Task;
  const clash = instancesIn(s.tasks, (t) => t.id !== id, next.date!, lastDay(next) ?? next.date!).some((t) => overlaps(t, next));
  return { date: next.date!, text: spanLabel(next), clash };
}

/** Слой переноса поверх календаря (координаты экрана): призрак, плашка, край, отмена, дни назначения */
function DragLayer(p: { card: ArmCard; pv: Pv; view: ZoomView; date: string; top: number; bottom: number; width: number; height: number; org: { x: number; y: number } }) {
  const { card, pv, top, bottom, width, height } = p;
  const { c } = useTheme();
  const info = useMemo(() => dragLabel(card.key, pv.days, pv.minutes), [card.key, pv.days, pv.minutes]);
  const tz = { color: c.text, fontFamily: fonts.mono400, fontSize: 11 };
  const mid = Math.max(0, height - top - bottom);
  const plateW = Math.min(220, width - 16);
  const target = pv.cancel ? null : info?.date;
  const wk = p.view === 'week';
  // Столбец недели по дате назначения, а не по положению призрака
  const colW = (width - GRID.left - GRID.right) / 7;
  const col = target ? dayNo(target) - dayNo(mondayOf(p.date)) : -1;
  // Соседний период для подписи у стрелки края
  const nb = pv.edge ? isoOf(dayNo(wk ? mondayOf(p.date) : p.date) + pv.edge * (wk ? 7 : 1)) : null;
  return (
    <View pointerEvents="none" style={[styles.abs, { left: -p.org.x, top: -p.org.y, width, height }]}>
      {col >= 0 && col < 7 ? (
        <View style={[styles.abs, { left: GRID.left + col * colW, top: top + 136, width: colW, height: wk ? mid - 136 : 48, backgroundColor: c.accent, opacity: 0.18, borderRadius: 6 }]} />
      ) : null}
      {pv.edge ? (
        <View style={[styles.abs, styles.edge, { top, height: mid, left: pv.edge < 0 ? 0 : width - 28, backgroundColor: c.panel, borderColor: c.hair }]}>
          <Text style={[tz, { fontSize: 20 }]}>{pv.edge < 0 ? '‹' : '›'}</Text>
          {nb ? (
            <Text numberOfLines={2} style={[tz, { fontSize: 9, color: c.muted, textAlign: 'center' }]}>
              {wk ? `${Number(nb.slice(8))}\n${MON[Number(nb.slice(5, 7)) - 1]}` : `${WD[weekdayOf(nb) % 7]}\n${Number(nb.slice(8))}`}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.abs, styles.cancel, { top: height - bottom, height: bottom, width, backgroundColor: pv.cancel ? c.red : c.panel, borderColor: c.hair }]}>
        <Text style={[tz, { color: pv.cancel ? c.bg : c.muted }]}>{pv.cancel ? 'ОТПУСТИТЕ — ОТМЕНА' : 'СЮДА — ОТМЕНИТЬ'}</Text>
      </View>
      <View
        style={[
          styles.abs,
          { left: pv.x, top: pv.y, width: card.w, height: Math.max(card.h, 20), borderRadius: 6, borderWidth: 2 },
          { borderColor: pv.cancel ? c.muted : c.text, backgroundColor: c.panel, opacity: pv.cancel ? 0.4 : 0.9 },
        ]}
      />
      <View
        style={[
          styles.abs,
          styles.plate,
          { width: plateW, top: Math.max(top, pv.y - 50), left: Math.min(Math.max(8, pv.x + card.w / 2 - plateW / 2), width - plateW - 8) },
          { backgroundColor: c.panel, borderColor: pv.cancel ? c.red : c.text },
        ]}
      >
        <Text numberOfLines={1} style={[tz, { fontSize: 13 }]}>{card.title}</Text>
        <Text numberOfLines={1} style={[tz, pv.cancel && { color: c.red }]}>
          {pv.cancel ? 'ОТМЕНА' : (info?.text ?? '')}
          {!pv.cancel && info?.clash ? <Text style={{ color: c.red }}> · ПЕРЕСЕЧЕНИЕ</Text> : null}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  abs: { position: 'absolute' },
  none: { left: 0, top: 0, width: 0, height: 0 },
  edge: { width: 28, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  cancel: { left: 0, alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  plate: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
});
