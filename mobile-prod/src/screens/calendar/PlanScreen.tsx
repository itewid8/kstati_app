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
import { SagGarland, Snowfall, WINTER, useDesktop, BottomNav, Icon, IconButton, WIN, LONG_PRESS_MS, Marquee, fonts, size as S, space, tint, type as T, useLift, useTheme, type LiftTarget, type NavTab } from '@/ui';
import { MONTH_SHORT } from '@/lib/recur';
import { personTile } from '@/ui/useTheme';
import { NO_INSETS, useScreenSize } from './components/CalendarScaffold';
import { useLongPressId } from './components/longPress';
import { WEEKDAYS, addDays, parts, timeRange, weekday } from './format';
import { spacing, controlSize, radius } from '@/ui/tokens';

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
  tabIcon: 14,
  /** Больше подзадач — шкала сплошная */
  maxSegments: 24,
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
          {item.time ? <Text style={[T.rowMeta, { color: c.muted }]}>{item.time}</Text> : null}
        </View>
        <View style={[styles.rowStripe, { backgroundColor: item.color ? person(item.color) : c.hairStrong }]} />
        <Text style={[T.rowTitle, styles.rowTitle, { color: item.done ? c.muted : c.text }]}>{item.title}</Text>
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
    <View style={[styles.box, { borderColor: c.hairStrong, backgroundColor: done ? c.text : 'transparent' }]}>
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
          <View style={[styles.dayHead, { backgroundColor: c.bg, borderColor: c.border }]}>
            {days.map((d) => (
              <Text key={d} numberOfLines={1} style={[styles.dayLabel, { width: col, color: c.text }]}>{`${weekdayLabel(d)} ${parts(d).d}`}</Text>
            ))}
          </View>
          <View style={{ height: gridH - lift }}>
            {days.map((d, i) => (
              <View key={d} pointerEvents="none" style={[styles.track, { left: P.gridSide + i * (col + P.colGap), width: col, backgroundColor: i % 2 ? c.alt : 'transparent' }]} />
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
            return (
              <View key={g.key} onLayout={(e) => { rows.current[g.key] = e.nativeEvent.layout.y - P.dayHead; }}>
                <View style={[styles.sectionHead, { backgroundColor: c.text }]}>
                  <Text style={[T.sectionTitle, { color: c.bg }]}>{g.label}</Text>
                  <Text style={[T.sectionTitle, { color: c.bg }]}>{`${list.filter((x) => x.done).length} / ${list.length}`}</Text>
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
          ListEmptyComponent={<Text style={[T.rowMeta, styles.empty, { color: c.muted }]}>подзадач нет</Text>}
          style={[styles.side, { top: listTop, bottom: listBottom }]}
        />
      )}

      {WINTER && !desktop ? <Snowfall /> : null}
      {WINTER && !desktop ? <SagGarland width={screen.width} top={top + S.topBarTop + 40} /> : null}
      <View style={[styles.side, styles.bar, { top: top + S.topBarTop }]}>
        <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel="Назад" onPress={onBack} />
        <Marquee style={[T.caption, styles.flex, { color: c.muted }]}>
          {caption}
        </Marquee>
        {onEdit ? <IconButton icon="edit" iconSize={S.iconSmall} accessibilityLabel="Изменить план" onPress={onEdit} /> : null}
        <IconButton icon="dots" iconSize={S.iconSmall} accessibilityLabel="Ещё" onPress={onMore} />
      </View>

      <View style={[styles.side, { top: top + P.headerTop }]} onLayout={onHeaderLayout}>
        <View style={styles.head}>
          <View style={[styles.headStrip, { backgroundColor: fill }]} />
          <View style={styles.flex}>
            <Text style={[T.innerTitle, { color: c.text }]}>{title}</Text>
            <Text style={[T.rowMeta, styles.meta, { color: c.muted }]}>{rangeLabel}</Text>
          </View>
          <View accessible accessibilityLabel={`Участники: ${ownerLabel}`} style={styles.owners}>
            {(owners ?? []).slice(0, 4).map((o, i) => {
              const a = personTile(o.color, theme);
              return (
                <View key={i} style={[styles.owner, i > 0 && styles.ownerNext, { backgroundColor: c.bg, borderColor: c.bg }]}>
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: a.color }]} />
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
          {all.length <= P.maxSegments ? (
            all.map((item, i) => <View key={item.id} style={[styles.segment, { borderColor: c.border, backgroundColor: i < done ? fill : c.hairStrong }]} />)
          ) : (
            <View style={[styles.segment, { borderColor: c.border, backgroundColor: c.hairStrong }]}>
              <View style={[styles.progressFill, { width: `${(done / all.length) * 100}%`, backgroundColor: fill }]} />
            </View>
          )}
          <Text style={[styles.progressText, { color: c.text }]}>{`${done}/${all.length}`}</Text>
        </View>
        <View style={styles.modes}>
          <View accessibilityRole="tablist" style={styles.tabs}>
            {([['list', 'Список', 'bullets'], ['grid', 'Сетка', 'grid']] as const).map(([key, label, icon], i) => {
              const on = mode === key;
              return (
                <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => show(key, null)} style={styles.mode}>
                  <View style={[styles.modePill, i > 0 && styles.modeNext, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }]}>
                    <Icon name={icon} size={P.tabIcon} color={on ? c.bg : c.text} />
                    <Text style={[on ? T.tabActive : T.tab, { color: on ? c.bg : c.text }]}>{label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {onAddStep ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Добавить подзадачу" onPress={onAddStep} style={[styles.add, { borderColor: c.border, backgroundColor: c.panel }]}>
              <Icon name="plus" size={14} strokeWidth={2} color={c.text} />
              <Text style={[T.small, { color: c.text }]}>Подзадача</Text>
            </Pressable>
          ) : null}
        </View>
        {groups.length > 0 ? (
          <View style={styles.chips}>
            {groups.map((g) => {
              const on = !grid && activeGroup === g.key;
              const ink = on ? c.bg : c.text;
              return (
                <Pressable
                  key={g.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${g.label}: ${g.count}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => jump(g.key)}
                  style={[styles.chip, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }]}
                >
                  <Text style={[T.small, { color: ink }]}>{`${g.label} · ${g.count}`}</Text>
                  <Icon name="chevronDown" size={11} color={ink} />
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
              style={[styles.pagerButton, { borderColor: c.border, backgroundColor: c.panel }, from === 0 && styles.dim]}
            >
              <Icon name="back" size={16} color={c.text} />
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
              style={[styles.pagerButton, { borderColor: c.border, backgroundColor: c.panel }, from === lastFirst && styles.dim]}
            >
              <Icon name="chevronRight" size={16} color={c.text} />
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
  head: { paddingLeft: spacing[10], flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  headStrip: { position: 'absolute', left: 0, top: 2, bottom: 1, width: S.strip },
  meta: { marginTop: spacing[4] },
  owners: { flexDirection: 'row' },
  owner: { width: controlSize[30], height: controlSize[30], borderRadius: radius.compact, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ownerNext: { marginLeft: -spacing[6] },
  ownerText: { fontFamily: fonts.mono600, fontSize: 12, lineHeight: 16 },
  progress: { marginTop: spacing[10], flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  segment: { flex: 1, height: 8, borderRadius: radius.mark, borderWidth: S.border },
  progressFill: { height: '100%' },
  progressText: { marginLeft: spacing[6], fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },
  modes: { marginTop: spacing[6], alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing[4] },
  tabs: { flexDirection: 'row' },
  mode: { height: P.toggleHit, justifyContent: 'center' },
  modePill: { height: P.toggle, borderRadius: radius.compact, borderWidth: S.border, paddingHorizontal: spacing[10], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[6] },
  modeNext: { borderLeftWidth: 0 },
  add: { height: P.toggle, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[10], flexDirection: 'row', alignItems: 'center', gap: spacing[6] },
  chips: { marginTop: spacing[4], marginBottom: spacing[8], flexDirection: 'row', flexWrap: 'wrap', gap: spacing[6] },
  chip: { minHeight: controlSize[34], borderRadius: radius.compact, borderWidth: S.border, paddingHorizontal: spacing[10], flexDirection: 'row', alignItems: 'center', gap: spacing[6] },
  pager: { marginBottom: spacing[8],  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { width: controlSize[36], height: controlSize[36], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  pagerText: { fontFamily: fonts.mono600, fontSize: 12, lineHeight: 16 },
  dim: { opacity: 0.3 },
  scroll: { position: 'absolute', left: 0, right: 0 },
  scrollBody: { paddingBottom: spacing[12] },
  dayHead: { height: P.dayHead, flexDirection: 'row', alignItems: 'center', gap: P.colGap, paddingHorizontal: P.gridSide, borderBottomWidth: S.border },
  dayLabel: { textAlign: 'center', textTransform: 'uppercase', fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },
  track: { position: 'absolute', top: 4, bottom: 0,},
  step: { position: 'absolute', overflow: 'hidden', paddingTop: spacing[7], paddingLeft: spacing[7], borderRadius: radius.compact, paddingRight: spacing[2] },
  tip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: S.strip },
  stepTitle: { fontFamily: fonts.sans600, fontSize: 13, lineHeight: 16, letterSpacing: -0.35 },
  stepTime: { position: 'absolute', left: 7, bottom: 7, fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },
  stepBox: { position: 'absolute', right: 7, bottom: 8 },
  stepCheckHit: { position: 'absolute', width: P.checkHit, height: P.checkHit },
  box: { width: controlSize[20], height: controlSize[20], borderRadius: radius.mark, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { minHeight: S.sectionHeader, paddingHorizontal: P.gridSide, flexDirection: 'row', alignItems: 'center', borderRadius: radius.compact, justifyContent: 'space-between' },
  sectionRows: { paddingHorizontal: P.gridSide },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: S.hairline },
  rowBody: { flex: 1, minHeight: controlSize[50], paddingVertical: spacing[7], flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  rowWhen: { width: controlSize[50] },
  rowDay: { fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },
  rowStripe: { width: 3, alignSelf: 'stretch',},
  rowTitle: { flex: 1, minWidth: 0 },
  rowCheck: { width: controlSize[44], height: controlSize[48], alignItems: 'flex-end', justifyContent: 'center' },
  empty: { paddingVertical: spacing[16] },
});
