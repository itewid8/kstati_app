/**
 * План — дело с подзадачами (C-Plan), вид «СЕТКА». Презентационный экран: план и его подзадачи приходят пропсами.
 *
 * Раскладка как в макете: панель «назад · подпись · …» (top 8), шапка плана с 58 (полоса цвета плана слева,
 * название 24/26, период и владелец, прогресс по всем подзадачам, переключатель Список / Сетка и «+ Подзадача»),
 * под ней список либо колонки дней периода (x 40 … правое поле 16) с подписями и сеткой часов до верха навигации.
 * Длинный период листается: одновременно видно не больше P.maxDays дней.
 * Видимые часы — hourRange по подзадачам (±1 ч). Пересекающиеся подзадачи одного дня стоят рядом (layoutDayLanes).
 * Сделанная подзадача — заливка вдвое бледнее, приглушённое название и галочка (место под неё есть всегда).
 */
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { dayNo, hourRange, layoutDayLanes, type DayMinute, type IsoDate, type LaneBlock } from '@/lib/calendarLayout';
import type { ID, PersonColor } from '@/lib/types';
import { BottomNav, IconButton, WIN, LONG_PRESS_MS, Marquee, fonts, size as S, space, tint, useLift, useTheme, type LiftTarget, type NavTab } from '@/ui';
import { NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { HourLines } from './components/HourLines';
import { useLongPressId } from './components/longPress';
import { WEEKDAYS, addDays, pad2, parts, timeRange, weekday } from './format';

export type PlanStepEvent = {
  id: ID;
  title: string;
  /** «Ласточка, вагон 5» — видно, если блок не ниже 40px */
  note?: string;
  date: IsoDate;
  start: DayMinute;
  end: DayMinute;
  done?: boolean;
};

/** Любая подзадача плана, в том числе без даты, без времени и вне периода */
export type PlanItem = {
  id: ID;
  title: string;
  date?: IsoDate;
  time?: string;
  done: boolean;
};

export type PlanMode = 'grid' | 'list';

export type PlanScreenProps = {
  /** «ПЛАН · МЫ С КАРИНОЙ» */
  caption: string;
  /** Неразрывные пробелы в названии сохраняются: «Командировка в Казань» */
  title: string;
  color: PersonColor;
  /** «7 ОКТ 06:00 → 9 ОКТ 15:00» */
  rangeLabel: string;
  /** «КАРИНА» */
  ownerLabel: string;
  /** Период плана — колонки сетки */
  startDate: IsoDate;
  endDate: IsoDate;
  steps: readonly PlanStepEvent[];
  /** Все подзадачи: список и прогресс. Не переданы — берутся steps */
  items?: readonly PlanItem[];
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onAddStep?: () => void;
  /** «＋» в нижней навигации — новое дело (как в календаре) */
  onAdd?: () => void;
  onMore?: () => void;
  /** Уведомление о смене вида; сам вид переключается внутри экрана */
  onChangeMode?: (mode: PlanMode) => void;
  /** Галочка в списке */
  onToggleStep?: (id: ID) => void;
  onOpenStep?: (id: ID) => void;
  /** Удержание подзадачи (быстрые действия): id и нажатый блок */
  onLongPressStep?: (id: ID, lift: LiftTarget) => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const P = {
  headerTop: 58,
  /** Высота шапки до измерения (одна строка названия) и зазор до колонок */
  headerFallback: 120,
  headerGap: 2,
  gridLeft: 40,
  gridRight: space.side,
  hourLabelLeft: space.side,
  /** От верха колонок: подписи дней, первая линия часов (она же разделитель) */
  labelTop: 4,
  gridTop: 24,
  segment: 4,
  /** Видимая плашка переключателя и её зона нажатия */
  toggle: 32,
  toggleHit: 44,
  /** Галочка видна, если блок не уже */
  checkMinW: 64,
  /** Описание видно, если блок не ниже */
  noteMinH: 40,
  /** Дней на странице сетки — не больше, колонка — не уже */
  maxDays: 7,
  minCol: 44,
  /** Сегментов в полосе прогресса — не больше */
  maxSegments: 20,
} as const;
const DONE_FACTOR = 0.5;
const TIP = 1.5;

type GroupKey = 'noDate' | 'noTime' | 'outside';
const GROUPS: readonly { key: GroupKey; label: string }[] = [
  { key: 'noDate', label: 'Без даты' },
  { key: 'noTime', label: 'Без времени' },
  { key: 'outside', label: 'Вне периода' },
];

/** Почему подзадачи нет в сетке; null — она в сетке */
function groupOf(item: PlanItem, start: IsoDate, end: IsoDate): GroupKey | null {
  if (!item.date) return 'noDate';
  if (item.date < start || item.date > end) return 'outside';
  return item.time ? null : 'noTime';
}

/** «07.10» */
const shortDate = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

function itemMeta(item: PlanItem): string {
  const date = item.date ? `${WEEKDAYS[weekday(item.date)]} `.toLowerCase() + shortDate(item.date) : 'Без даты';
  if (item.time) return `${date} · ${item.time}`;
  return item.date ? `${date} · без времени` : date;
}

type PlanRowProps = {
  item: PlanItem;
  onOpenStep?: (id: ID) => void;
  onToggleStep?: (id: ID) => void;
};

const PlanRow = memo(function PlanRow({ item, onOpenStep, onToggleStep }: PlanRowProps) {
  const { c } = useTheme();
  const meta = itemMeta(item);
  return (
    <View style={[styles.row, { borderBottomColor: c.hair }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Выполнено: ${item.title}`}
        accessibilityState={{ checked: item.done, disabled: !onToggleStep }}
        disabled={!onToggleStep}
        onPress={() => onToggleStep?.(item.id)}
        style={styles.rowCheck}
      >
        <View style={[styles.box, { borderColor: item.done ? c.text : c.muted }, item.done && { backgroundColor: c.text }]}>
          {item.done ? <Text style={[styles.boxMark, { color: c.bg }]}>✓</Text> : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${meta}`}
        disabled={!onOpenStep}
        onPress={() => onOpenStep?.(item.id)}
        style={styles.rowBody}
      >
        <Text style={[styles.rowTitle, { color: item.done ? c.muted : c.text }]}>{item.title}</Text>
        <Text style={[styles.rowMeta, { color: c.muted }]}>{meta}</Text>
      </Pressable>
    </View>
  );
});

type StepProps = {
  step: PlanStepEvent;
  lane: LaneBlock;
  x: number;
  y: number;
  color: string;
  onOpenStep?: (id: ID) => void;
  onLongPressStep?: (id: ID, lift: LiftTarget) => void;
};

const PlanStepBlock = memo(function PlanStepBlock(props: StepProps) {
  const { step, lane, x, y, color, onOpenStep, onLongPressStep } = props;
  const { c } = useTheme();
  const open = useCallback(() => onOpenStep?.(step.id), [onOpenStep, step.id]);
  const hold = useLongPressId(step.id, onLongPressStep);
  // Копия — в начале координат рамки
  const lift = useLift(hold, 'block', () => <PlanStepBlock {...props} x={-lane.x} y={-lane.y} onOpenStep={undefined} onLongPressStep={undefined} />);
  const time = timeRange(step);
  const hasCheckSlot = lane.w >= P.checkMinW;
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole="button"
      accessibilityLabel={`${step.title}, ${time}`}
      accessibilityState={{ checked: !!step.done }}
      onPress={onOpenStep ? open : undefined}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      style={[
        styles.step,
        {
          left: x + lane.x,
          top: y + lane.y,
          width: lane.w,
          height: lane.h,
          paddingRight: hasCheckSlot ? 18 : 4,
          backgroundColor: tint(color, step.done ? c.tintAlpha * DONE_FACTOR : c.tintAlpha),
        },
      ]}
    >
      <View style={[styles.tip, { backgroundColor: color }]} />
      {step.done && hasCheckSlot ? <Text style={[styles.check, { color: c.text }]}>✓</Text> : null}
      <Text style={[styles.stepTitle, { color: step.done ? c.muted : c.text }]}>{step.title}</Text>
      <Text style={[styles.stepTime, { color: c.text }]}>{time}</Text>
      {step.note && lane.h >= P.noteMinH ? <Text style={[styles.stepNote, { color: c.muted }]}>{step.note}</Text> : null}
    </Pressable>
  );
});

export const PlanScreen = memo(function PlanScreen(props: PlanScreenProps) {
  const {
    caption,
    title,
    color,
    rangeLabel,
    ownerLabel,
    startDate,
    endDate,
    steps,
    items,
    insets = NO_INSETS,
    onBack,
    onAddStep,
    onAdd,
    onMore,
    onChangeMode,
    onToggleStep,
    onOpenStep,
    onLongPressStep,
    onNavigate,
    onRec,
  } = props;
  const { c, person } = useTheme();
  const [screen, onLayout] = useScreenSize();
  const [headerH, setHeaderH] = useState<number>(P.headerFallback);
  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => setHeaderH(e.nativeEvent.layout.height), []);
  const fill = person(color);
  const top = insets.top;

  const [mode, setMode] = useState<PlanMode>('grid');
  const [group, setGroup] = useState<GroupKey | null>(null);
  const [firstDay, setFirstDay] = useState(0);
  const grid = mode === 'grid';
  const show = (next: PlanMode, nextGroup: GroupKey | null) => {
    setMode(next);
    setGroup(nextGroup);
    if (next !== mode) onChangeMode?.(next);
  };

  // Длинный период: в сетке только страница дней, последняя страница прижата к концу периода
  const gridW = screen.width - P.gridLeft - P.gridRight;
  const totalDays = Math.max(1, dayNo(endDate) - dayNo(startDate) + 1);
  const pageDays = Math.min(totalDays, P.maxDays, Math.max(1, Math.floor(gridW / P.minCol)));
  const lastFirst = totalDays - pageDays;
  const from = Math.min(firstDay, lastFirst);
  const days = useMemo(
    () => Array.from({ length: pageDays }, (_, i) => addDays(startDate, from + i)),
    [startDate, from, pageDays],
  );

  const all = useMemo<readonly PlanItem[]>(
    () => items ?? steps.map((s) => ({ id: s.id, title: s.title, date: s.date, time: timeRange(s), done: !!s.done })),
    [items, steps],
  );
  const done = all.filter((s) => s.done).length;
  const segments = Math.min(all.length, P.maxSegments);
  const filled = all.length ? Math.floor((done * segments) / all.length) : 0;
  const groups = useMemo(
    () =>
      GROUPS.map((g) => ({ ...g, count: all.filter((s) => groupOf(s, startDate, endDate) === g.key).length })).filter(
        (g) => g.count > 0,
      ),
    [all, startDate, endDate],
  );
  // Группа опустела — снова все
  const activeGroup = groups.some((g) => g.key === group) ? group : null;
  const shown = useMemo(
    () => (activeGroup ? all.filter((s) => groupOf(s, startDate, endDate) === activeGroup) : all),
    [all, activeGroup, startDate, endDate],
  );

  const gx = P.gridLeft;
  const col = gridW / days.length;
  const colTop = top + P.headerTop + headerH + P.headerGap;
  const gridY = colTop + P.gridTop;
  const gridBottom = screen.height - insets.bottom - S.contentBottom - WIN.bottom;

  const range = useMemo(() => hourRange(steps), [steps]);
  const hourPx = Math.max(1, gridBottom - gridY) / (range.hEnd - range.h0);
  const lanes = useMemo(
    () =>
      days.map((d) => {
        const list = steps.filter((s) => s.date === d).sort((a, b) => a.start - b.start);
        return { list, blocks: layoutDayLanes(list, { width: col, hourPx, h0: range.h0, hEnd: range.hEnd }) };
      }),
    [days, steps, col, hourPx, range],
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]} onLayout={onLayout}>
      {grid && days.map((d, i) => (
        <View key={d} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View
            style={[
              styles.abs,
              { left: gx + i * col, width: col, top: colTop, height: gridBottom - colTop },
              i % 2 === 1 && { backgroundColor: c.alt },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.abs, styles.dayLabel, { left: gx + i * col, width: col, top: colTop + P.labelTop, color: c.text }]}
          >
            <Text style={[styles.weekday, { color: c.muted }]}>{`${WEEKDAYS[weekday(d)]} `.toLowerCase()}</Text>
            {pad2(parts(d).d)}
          </Text>
        </View>
      ))}

      {grid ? (
        <HourLines
          top={gridY}
          hourPx={hourPx}
          h0={range.h0}
          hEnd={range.hEnd}
          lineLeft={P.gridLeft}
          lineRight={P.gridRight}
          labelLeft={P.hourLabelLeft}
          labelStyle={styles.hourLabel}
        />
      ) : null}

      {grid && lanes.map(({ list, blocks }, i) =>
        blocks.map((lane) => {
          const step = list.find((s) => s.id === lane.id);
          return step ? (
            <PlanStepBlock
              key={lane.id}
              step={step}
              lane={lane}
              x={gx + i * col}
              y={gridY}
              color={fill}
              onOpenStep={onOpenStep}
              onLongPressStep={onLongPressStep}
            />
          ) : null;
        }),
      )}

      {grid ? null : (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <PlanRow item={item} onOpenStep={onOpenStep} onToggleStep={onToggleStep} />}
          ListEmptyComponent={<Text style={[styles.empty, { color: c.muted }]}>Подзадач пока нет</Text>}
          style={[styles.side, { top: colTop, height: Math.max(0, gridBottom - colTop) }]}
        />
      )}

      <View style={[styles.side, styles.bar, { top: top + S.topBarTop }]}>
        <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel="Назад" onPress={onBack} />
        <Marquee style={[styles.caption, styles.flex, { color: c.muted }]}>
          {caption}
        </Marquee>
        <IconButton icon="dots" iconSize={S.iconSmall} accessibilityLabel="Ещё" onPress={onMore} />
      </View>

      <View style={[styles.side, { top: top + P.headerTop }]} onLayout={onHeaderLayout}>
        <View style={styles.head}>
          <View style={[styles.headStrip, { backgroundColor: fill }]} />
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={[styles.meta, { color: c.text }]}>
            {`${rangeLabel} · `}
            <Text style={{ color: c.muted }}>{ownerLabel}</Text>
          </Text>
        </View>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Сделано ${done} из ${all.length}`}
          accessibilityValue={{ min: 0, max: all.length, now: done }}
          style={styles.progress}
        >
          {Array.from({ length: segments }, (_, i) => (
            <View key={i} style={[styles.segment, { backgroundColor: i < filled ? fill : c.hair }]} />
          ))}
          <Text style={[styles.progressText, { color: c.text }]}>{`${done} из ${all.length}`}</Text>
        </View>
        <View style={styles.modes}>
          <View accessibilityRole="tablist" style={styles.tabs}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: !grid }}
              onPress={() => show('list', null)}
              style={styles.mode}
            >
              <View style={[styles.modePill, !grid && { backgroundColor: c.text }]}>
                <Text style={[styles.modeText, { color: grid ? c.muted : c.bg }]}>Список</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: grid }}
              onPress={() => show('grid', null)}
              style={styles.mode}
            >
              <View style={[styles.modePill, grid && { backgroundColor: c.text }]}>
                <Text style={[styles.modeText, { color: grid ? c.bg : c.muted }]}>Сетка</Text>
              </View>
            </Pressable>
          </View>
          {onAddStep ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Добавить подзадачу" onPress={onAddStep} style={styles.mode}>
              <View style={[styles.modePill, { backgroundColor: c.alt }]}>
                <Text style={[styles.modeText, { color: c.text }]}>+ Подзадача</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
        {groups.length > 0 ? (
          <View style={styles.chips}>
            {grid ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: activeGroup === null }}
                hitSlop={4}
                onPress={() => show('list', null)}
                style={[styles.chip, { backgroundColor: activeGroup === null ? c.text : c.alt }]}
              >
                <Text style={[styles.chipText, { color: activeGroup === null ? c.bg : c.text }]}>{`Все ${all.length}`}</Text>
              </Pressable>
            )}
            {groups.map((g) => {
              const selected = !grid && activeGroup === g.key;
              return (
                <Pressable
                  key={g.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${g.label}: ${g.count}`}
                  accessibilityState={{ selected }}
                  hitSlop={4}
                  onPress={() => show('list', g.key)}
                  style={[styles.chip, { backgroundColor: selected ? c.text : c.alt }]}
                >
                  <Text style={[styles.chipText, { color: selected ? c.bg : c.text }]}>{`${g.label} ${g.count}`}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {grid && lastFirst > 0 ? (
          <View style={styles.pager}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Предыдущие дни"
              accessibilityState={{ disabled: from === 0 }}
              disabled={from === 0}
              onPress={() => setFirstDay(Math.max(0, from - pageDays))}
              style={[styles.pagerButton, from === 0 && styles.dim]}
            >
              <Text style={[styles.pagerArrow, { color: c.text }]}>‹</Text>
            </Pressable>
            <Text style={[styles.pagerText, { color: c.text }]}>
              {`${shortDate(addDays(startDate, from))} – ${shortDate(addDays(startDate, from + pageDays - 1))}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Следующие дни"
              accessibilityState={{ disabled: from === lastFirst }}
              disabled={from === lastFirst}
              onPress={() => setFirstDay(Math.min(lastFirst, from + pageDays))}
              style={[styles.pagerButton, from === lastFirst && styles.dim]}
            >
              <Text style={[styles.pagerArrow, { color: c.text }]}>›</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <BottomNav active="tasks" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.side, { bottom: insets.bottom + S.navBottom }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  abs: { position: 'absolute' },
  side: { position: 'absolute', left: space.side, right: space.side },
  flex: { flex: 1 },
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: space.barGap },
  head: { paddingLeft: 10 },
  caption: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  headStrip: { position: 'absolute', left: 0, top: 2, bottom: 1, width: S.strip, borderRadius: 2 },
  title: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  meta: { marginTop: 2, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  progress: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  segment: { flex: 1, height: P.segment, borderRadius: P.segment / 2 },
  progressText: { marginLeft: 6, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'] },
  modes: { marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 4 },
  tabs: { flexDirection: 'row', gap: 4 },
  chips: { marginTop: 2, marginBottom: 4, flexDirection: 'row', flexWrap: 'wrap', columnGap: 4, rowGap: 8 },
  chip: { minHeight: 32, paddingHorizontal: 8, borderRadius: 8, justifyContent: 'center' },
  chipText: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pagerArrow: { fontFamily: fonts.sans500, fontSize: 24, lineHeight: 28 },
  pagerText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  dim: { opacity: 0.3 },
  row: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: StyleSheet.hairlineWidth },
  rowCheck: { width: 44, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  boxMark: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18 },
  rowBody: { flex: 1, minHeight: 48, paddingVertical: 6, justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  rowMeta: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  empty: { paddingVertical: 16, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  mode: { height: P.toggleHit, justifyContent: 'center' },
  modePill: { height: P.toggle, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center' },
  modeText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  dayLabel: { paddingLeft: 4, fontFamily: fonts.sans600, fontSize: 12, lineHeight: 15 },
  weekday: { fontFamily: fonts.sans500, fontSize: 9.5 },
  hourLabel: { fontFamily: fonts.sans500, fontSize: 9.5, lineHeight: 11, letterSpacing: 0 },
  step: { position: 'absolute', overflow: 'hidden', borderRadius: 8, paddingTop: 3, paddingLeft: 7, gap: 1 },
  tip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: TIP },
  check: { position: 'absolute', top: 3, right: 5, fontFamily: fonts.sans600, fontSize: 11, lineHeight: 13 },
  stepTitle: { fontFamily: fonts.sans600, fontSize: 11, lineHeight: 13 },
  stepTime: { fontFamily: fonts.sans500, fontSize: 9.5, lineHeight: 11 },
  stepNote: { fontFamily: fonts.sans400, fontSize: 9.5, lineHeight: 11 },
});
