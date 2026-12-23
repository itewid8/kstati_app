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
import { useDensity } from '@/ui/density';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { dayNo, hourRange, layoutDayLanes, type DayMinute, type IsoDate, type LaneBlock } from '@/lib/calendarLayout';
import type { ID, PersonColor } from '@/lib/types';
import { SagGarland, Snowfall, WINTER, useDesktop, BottomNav, Icon, IconButton, WIN, LONG_PRESS_MS, Marquee, fonts, size as S, space, tint, useLift, useTheme, type LiftTarget, type NavTab } from '@/ui';
import { MONTH_SHORT } from '@/lib/recur';
import { feedAvatar } from '@/ui/useTheme';
import { NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { useLongPressId } from './components/longPress';
import { WEEKDAYS, addDays, parts, timeRange, weekday } from './format';

export type PlanStepEvent = {
  id: ID;
  title: string;
  /** «Ласточка, вагон 5» — видно, если блок не ниже 40px */
  note?: string;
  date: IsoDate;
  start: DayMinute;
  end: DayMinute;
  done?: boolean;
  /** Чья подзадача; нет — цвет плана */
  color?: PersonColor;
};

/** Любая подзадача плана, в том числе без даты, без времени и вне периода */
export type PlanItem = {
  id: ID;
  title: string;
  date?: IsoDate;
  time?: string;
  done: boolean;
  color?: PersonColor;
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
  owners?: readonly { letter: string; color: PersonColor }[];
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
  onEdit?: () => void;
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
  headerTop: WINTER ? 66 : 58,
  /** Высота шапки до измерения */
  headerFallback: 160,
  gridSide: space.side,
  colGap: 4,
  dayHead: 34,
  /** Час и наименьшая карточка: в ней помещаются название, две строки времени и отметка */
  hourPx: 36,
  minStep: 88,
  tabIcon: 15,
  toggle: 34,
  toggleHit: 44,
  /** Галочка и две строки времени — если карточка не уже */
  checkMinW: 64,
  checkHit: 40,
  /** Дней на странице сетки — не больше, колонка — не уже */
  maxDays: 3,
  minCol: 80,
} as const;
const DONE_FACTOR = 0.5;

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

/** «Ср» */
function weekdayLabel(d: IsoDate): string {
  const name = `${WEEKDAYS[weekday(d)]}`;
  return name.slice(0, 1).toUpperCase() + name.slice(1).toLowerCase();
}

/** «07.10» */
const shortDate = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

function itemMeta(item: PlanItem): string {
  const date = item.date ? `${weekdayLabel(item.date)} ${shortDate(item.date)}` : 'Без даты';
  if (item.time) return `${date} · ${item.time}`;
  return item.date ? `${date} · без времени` : date;
}

type PlanRowProps = {
  item: PlanItem;
  onOpenStep?: (id: ID) => void;
  onToggleStep?: (id: ID) => void;
};

const PlanRow = memo(function PlanRow({ item, onOpenStep, onToggleStep }: PlanRowProps) {
  const { c, person } = useTheme();
  const meta = itemMeta(item);
  return (
    <View style={[styles.row, { borderBottomColor: c.hair }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${meta}`} disabled={!onOpenStep} onPress={() => onOpenStep?.(item.id)} style={styles.rowBody}>
        <View style={styles.rowWhen}>
          <Text style={[styles.rowDay, { color: c.muted }]}>{item.date ? `${Number(item.date.slice(8))} ${MONTH_SHORT[Number(item.date.slice(5, 7)) - 1]}` : '—'}</Text>
          {item.time ? <Text style={[styles.rowMeta, { color: c.muted }]}>{item.time}</Text> : null}
        </View>
        <View style={[styles.rowStripe, { backgroundColor: item.color ? person(item.color) : c.hairStrong }]} />
        <Text style={[styles.rowTitle, { color: item.done ? c.muted : c.text }]}>{item.title}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Выполнено: ${item.title}`}
        accessibilityState={{ checked: item.done, disabled: !onToggleStep }} aria-checked={item.done}
        disabled={!onToggleStep}
        onPress={() => onToggleStep?.(item.id)}
        style={styles.rowCheck}
      >
        <PlanBox done={item.done} />
      </Pressable>
    </View>
  );
});

/** Квадрат отметки: в карточке сетки и в строке */
function PlanBox({ done }: { done: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.box, { borderColor: done ? c.text : c.muted, backgroundColor: done ? c.text : c.panel }]}>
      {done ? <Icon name="check" size={13} strokeWidth={2.2} color={c.bg} /> : null}
    </View>
  );
}

type StepProps = {
  step: PlanStepEvent;
  lane: LaneBlock;
  x: number;
  y: number;
  color: string;
  /** Копия при подъёме: чекбокс нарисован, но не нажимается */
  preview?: boolean;
  onToggleStep?: (id: ID) => void;
  onOpenStep?: (id: ID) => void;
  onLongPressStep?: (id: ID, lift: LiftTarget) => void;
};

const PlanStepBlock = memo(function PlanStepBlock(props: StepProps) {
  const { step, lane, x, y, color, preview, onToggleStep, onOpenStep, onLongPressStep } = props;
  const { c } = useTheme();
  const open = useCallback(() => onOpenStep?.(step.id), [onOpenStep, step.id]);
  const hold = useLongPressId(step.id, onLongPressStep);
  // Копия — в начале координат рамки
  const lift = useLift(hold, 'block', () => <PlanStepBlock {...props} preview x={-lane.x} y={-lane.y} onOpenStep={undefined} onLongPressStep={undefined} />);
  const time = timeRange(step);
  const hasCheckbox = !!onToggleStep && lane.w >= P.checkMinW;
  // Название — всё, что выше двух строк времени
  const titleLines = Math.max(1, Math.floor((lane.h - 46) / 16));
  return (
    <>
      <Pressable
        ref={lift.ref}
        accessibilityRole="button"
        accessibilityLabel={`${step.title}, ${time}`}
        accessibilityState={{ checked: !!step.done }}
        onPress={onOpenStep ? open : undefined}
        onLongPress={lift.onLongPress}
        {...lift.menu}
        delayLongPress={LONG_PRESS_MS}
        style={[styles.step, { left: x + lane.x, top: y + lane.y, width: lane.w, height: lane.h, backgroundColor: c.bg }]}
      >
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tint(color, step.done ? c.tintAlpha * DONE_FACTOR : c.tintAlpha) }]} />
        <View style={[styles.tip, { backgroundColor: color }]} />
        <Text numberOfLines={titleLines} style={[styles.stepTitle, { color: step.done ? c.muted : c.text }]}>{step.title}</Text>
        <Text style={[styles.stepTime, { color: c.muted }]}>{lane.w >= P.checkMinW ? time.replace(/\s*[–—-]\s*/, '\n') : time.split(/\s*[–—-]\s*/)[0]}</Text>
        {hasCheckbox ? <View pointerEvents="none" style={styles.stepBox}><PlanBox done={!!step.done} /></View> : null}
      </Pressable>
      {/* Зона нажатия — сосед карточки, а не вложенная кнопка; сам чекбокс нарисован в карточке */}
      {hasCheckbox && !preview ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Выполнено: ${step.title}`}
          accessibilityState={{ checked: !!step.done }} aria-checked={!!step.done}
          onPress={() => onToggleStep?.(step.id)}
          style={[styles.stepCheckHit, { left: x + lane.x + lane.w - P.checkHit, top: y + lane.y + lane.h - P.checkHit }]}
        />
      ) : null}
    </>
  );
});

export const PlanScreen = memo(function PlanScreen(props: PlanScreenProps) {
  const {
    caption,
    title,
    color,
    rangeLabel,
    ownerLabel,
    owners,
    startDate,
    endDate,
    steps,
    items,
    insets = NO_INSETS,
    onBack,
    onAddStep,
    onAdd,
    onEdit,
    onMore,
    onChangeMode,
    onToggleStep,
    onOpenStep,
    onLongPressStep,
    onNavigate,
    onRec,
  } = props;
  const theme = useTheme();
  const { c, person } = theme;
  const density = useDensity();
  const [screen, onLayout] = useScreenSize();
  const [headerH, setHeaderH] = useState<number>(P.headerFallback);
  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => setHeaderH(e.nativeEvent.layout.height), []);
  const fill = person(color);
  const orange = theme.dark ? '#f0b27a' : '#a45111';
  const top = insets.top;
  const desktop = useDesktop();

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
  const gridW = screen.width - 2 * P.gridSide;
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

  const col = (gridW - P.colGap * (days.length - 1)) / days.length;
  const listTop = top + P.headerTop + headerH;
  const listBottom = insets.bottom + density.bottom + WIN.bottom;

  const range = useMemo(() => hourRange(steps), [steps]);
  const lanes = useMemo(
    () =>
      days.map((d) => {
        const list = steps.filter((s) => s.date === d).sort((a, b) => a.start - b.start);
        return { list, blocks: layoutDayLanes(list, { width: col, hourPx: P.hourPx, h0: range.h0, hEnd: range.hEnd, minHeight: P.minStep }) };
      }),
    [days, steps, col, range],
  );
  // Высота — по карточкам: пустых часов снизу нет
  const gridH = Math.max(P.minStep, ...lanes.flatMap((l) => l.blocks.map((x) => x.y + x.h))) + 6;
  const first = Math.min(...lanes.flatMap((l) => l.blocks.map((x) => x.y)), gridH);
  const lift = Number.isFinite(first) ? Math.max(0, first - 4) : 0;

  const scroll = useRef<ScrollView>(null);
  const rows = useRef<Partial<Record<GroupKey, number>>>({});
  const jump = (key: GroupKey) => {
    if (!grid) return show('list', activeGroup === key ? null : key);
    scroll.current?.scrollTo({ y: rows.current[key] ?? 0, animated: true });
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]} onLayout={onLayout}>
      {grid ? (
        <ScrollView ref={scroll} stickyHeaderIndices={[0]} style={[styles.scroll, { top: listTop, bottom: listBottom }]} contentContainerStyle={styles.scrollBody}>
          <View style={[styles.dayHead, { backgroundColor: c.alt, borderColor: c.hair }]}>
            {days.map((d) => (
              <Text key={d} numberOfLines={1} style={[styles.dayLabel, { width: col, color: c.text }]}>{`${weekdayLabel(d)} ${parts(d).d}`}</Text>
            ))}
          </View>
          <View style={{ height: gridH - lift }}>
            {days.map((d, i) => (
              <View key={d} pointerEvents="none" style={[styles.track, { left: P.gridSide + i * (col + P.colGap), width: col, backgroundColor: c.alt }]} />
            ))}
            {lanes.map(({ list, blocks }, i) =>
              blocks.map((lane) => {
                const step = list.find((s) => s.id === lane.id);
                return step ? (
                  <PlanStepBlock
                    key={lane.id}
                    step={step}
                    lane={lane}
                    x={P.gridSide + i * (col + P.colGap)}
                    y={-lift}
                    color={person(step.color ?? color)}
                    onOpenStep={onOpenStep}
                    onLongPressStep={onLongPressStep}
                    onToggleStep={onToggleStep}
                  />
                ) : null;
              }),
            )}
          </View>
          {groups.map((g) => {
            const list = all.filter((s) => groupOf(s, startDate, endDate) === g.key);
            const warn = g.key === 'outside';
            return (
              <View key={g.key} onLayout={(e) => { rows.current[g.key] = e.nativeEvent.layout.y - P.dayHead; }}>
                <View style={[styles.sectionHead, { borderColor: c.hair, backgroundColor: warn ? tint(theme.dark ? '#d58a3a' : '#e5b13a', 0.14) : c.alt }]}>
                  <Text style={[styles.sectionText, { color: warn ? orange : c.text }]}>{g.label}</Text>
                  <Text style={[styles.rowMeta, { color: warn ? orange : c.muted }]}>{`${list.filter((x) => x.done).length} / ${list.length}`}</Text>
                </View>
                <View style={styles.sectionRows}>{list.map((item) => <PlanRow key={item.id} item={item} onOpenStep={onOpenStep} onToggleStep={onToggleStep} />)}</View>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <PlanRow item={item} onOpenStep={onOpenStep} onToggleStep={onToggleStep} />}
          ListEmptyComponent={<Text style={[styles.empty, { color: c.muted }]}>Подзадач пока нет</Text>}
          style={[styles.side, { top: listTop, bottom: listBottom }]}
        />
      )}

      {WINTER && !desktop ? <Snowfall /> : null}
      {WINTER && !desktop ? <SagGarland width={screen.width} top={top + S.topBarTop + 40} /> : null}
      <View style={[styles.side, styles.bar, { top: top + S.topBarTop }]}>
        <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel="Назад" onPress={onBack} />
        <Marquee style={[styles.caption, styles.flex, { color: c.muted }]}>
          {caption}
        </Marquee>
        {onEdit ? <IconButton icon="edit" iconSize={S.iconSmall} accessibilityLabel="Изменить план" onPress={onEdit} /> : null}
        <IconButton icon="dots" iconSize={S.iconSmall} accessibilityLabel="Ещё" onPress={onMore} />
      </View>

      <View style={[styles.side, { top: top + P.headerTop }]} onLayout={onHeaderLayout}>
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: c.text }]}>{title}</Text>
            <Text style={[styles.meta, { color: c.muted }]}>{rangeLabel}</Text>
          </View>
          <View accessible accessibilityLabel={`Участники: ${ownerLabel}`} style={styles.owners}>
            {(owners ?? []).slice(0, 4).map((o, i) => {
              const a = o.color === 'pink' ? { color: tint(person(o.color), theme.dark ? 0.32 : 0.2), ink: person(o.color) } : feedAvatar(o.color, theme);
              return (
                <View key={i} style={[styles.owner, i > 0 && styles.ownerNext, { backgroundColor: c.bg, borderColor: c.bg }]}>
                  <View style={[StyleSheet.absoluteFill, { borderRadius: 6, backgroundColor: a.color }]} />
                  <Text style={[styles.ownerText, { color: a.ink }]}>{o.letter}</Text>
                </View>
              );
            })}
          </View>
        </View>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Сделано ${done} из ${all.length}`}
          accessibilityValue={{ min: 0, max: all.length, now: done }}
          style={styles.progress}
        >
          <View style={[styles.progressTrack, { backgroundColor: c.alt }]}>
            <View style={[styles.progressFill, { width: `${all.length ? (done / all.length) * 100 : 0}%`, backgroundColor: fill }]} />
          </View>
          <Text style={[styles.progressText, { color: c.muted }]}>{`${done} из ${all.length}`}</Text>
        </View>
        <View style={styles.modes}>
          <View accessibilityRole="tablist" style={styles.tabs}>
            {([['list', 'Список', 'bullets'], ['grid', 'Сетка', 'grid']] as const).map(([key, label, icon], i) => {
              const on = mode === key;
              return (
                <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => show(key, null)} style={styles.mode}>
                  <View style={[styles.modePill, i ? styles.pillRight : styles.pillLeft, { backgroundColor: on ? c.text : c.alt }]}>
                    <Icon name={icon} size={P.tabIcon} color={on ? c.bg : c.text} />
                    <Text style={[styles.modeText, { color: on ? c.bg : c.text }]}>{label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {onAddStep ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Добавить подзадачу" onPress={onAddStep} style={[styles.mode, styles.add]}>
              <Icon name="plus" size={17} strokeWidth={1.8} color={c.accent} />
              <Text style={[styles.addText, { color: c.accent }]}>Подзадача</Text>
            </Pressable>
          ) : null}
        </View>
        {groups.length > 0 ? (
          <View style={styles.chips}>
            {groups.map((g) => {
              const ink = g.key === 'outside' ? orange : c.text;
              return (
                <Pressable
                  key={g.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${g.label}: ${g.count}`}
                  accessibilityState={{ selected: !grid && activeGroup === g.key }}
                  onPress={() => jump(g.key)}
                  style={styles.chip}
                >
                  <Text style={[styles.chipText, !grid && activeGroup === g.key && { fontFamily: fonts.sans600 }, { color: ink }]}>{`${g.label} · ${g.count}`}</Text>
                  <Icon name="chevronDown" size={14} color={ink} />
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
  side: { position: 'absolute', left: space.side, right: space.side },
  flex: { flex: 1 },
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: space.barGap },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  caption: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  title: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  meta: { marginTop: 2, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  owners: { flexDirection: 'row' },
  owner: { width: 30, height: 30, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ownerNext: { marginLeft: -6 },
  ownerText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  progress: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTrack: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: 3 },
  progressText: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  modes: { marginTop: 6, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 4 },
  tabs: { flexDirection: 'row' },
  mode: { height: P.toggleHit, justifyContent: 'center' },
  modePill: { height: P.toggle, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pillLeft: { borderTopLeftRadius: 7, borderBottomLeftRadius: 7 },
  pillRight: { borderTopRightRadius: 7, borderBottomRightRadius: 7 },
  modeText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pagerArrow: { fontFamily: fonts.sans500, fontSize: 24, lineHeight: 28 },
  pagerText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  dim: { opacity: 0.3 },
  scroll: { position: 'absolute', left: 0, right: 0 },
  scrollBody: { paddingBottom: 12 },
  dayHead: { height: P.dayHead, flexDirection: 'row', alignItems: 'center', gap: P.colGap, paddingHorizontal: P.gridSide, borderTopWidth: S.hairline, borderBottomWidth: S.hairline },
  dayLabel: { textAlign: 'center', fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  track: { position: 'absolute', top: 4, bottom: 0, borderRadius: 5 },
  step: { position: 'absolute', overflow: 'hidden', borderRadius: 5, paddingTop: 7, paddingLeft: 9, paddingRight: 6 },
  tip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2 },
  stepTitle: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16 },
  stepTime: { position: 'absolute', left: 9, bottom: 7, fontFamily: fonts.mono400, fontSize: 12, lineHeight: 15 },
  stepBox: { position: 'absolute', right: 7, bottom: 8 },
  stepCheckHit: { position: 'absolute', width: P.checkHit, height: P.checkHit },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { minHeight: 30, paddingHorizontal: P.gridSide, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: S.hairline, borderBottomWidth: S.hairline },
  sectionText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  sectionRows: { paddingHorizontal: P.gridSide },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: S.hairline },
  rowBody: { flex: 1, minHeight: 50, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowWhen: { width: 50 },
  rowDay: { fontFamily: fonts.mono400, fontSize: 12, lineHeight: 16 },
  rowStripe: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  rowTitle: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  rowMeta: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  rowCheck: { width: 44, height: 48, alignItems: 'flex-end', justifyContent: 'center' },
  empty: { paddingVertical: 16, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
});
