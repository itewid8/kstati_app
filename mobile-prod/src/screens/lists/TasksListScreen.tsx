/** Список и календарь используют одни и те же шапку и переключатель. */
import { SectionReveal } from '@/ui/RowMotion';
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor, TaskKind } from '@/lib/types';
import { BottomNav, ListMotion, RowMotion, SectionBox, SelectBar, Snowfall, WIN, WINTER, fonts, size as S, space, tint, type as T, useTheme, type LiftTarget, type NavTab } from '@/ui';
import { selectionHeader, type SelectionProps } from './selection';
import { CAL, CalendarTop, NO_INSETS } from '@/screens/calendar/components/CalendarScaffold';
import { PeriodDay, PeriodTitle } from '@/screens/calendar/components/PeriodBar';
import { ViewSwitch, VIEW_HEIGHT, type TasksSwitchValue } from '@/screens/calendar/components/ViewSwitch';
import { MONTHS_GEN, MONTHS_SHORT, WEEKDAYS, addDays, parts, weekday } from '@/screens/calendar/format';
import { TaskRow } from './components/TaskRow';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type Owners = readonly [PersonColor] | readonly [PersonColor, PersonColor];

export type TaskItem = {
  kind: 'task';
  id: ID;
  title: string;
  /** «09:30», «—» */
  time: string;
  owners: Owners;
  names?: string;
  done: boolean;
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  /** Тип дела (значок после названия); нет — обычное */
  taskType?: TaskKind;
  /** Повторяется — значок ↻ после названия */
  repeat?: boolean;
};

export type PlanStep = {
  id: ID;
  title: string;
  /** «СР 06» */
  when: string;
  done: boolean;
};

export type PlanItem = {
  kind: 'plan';
  id: ID;
  title: string;
  /** «1/3» — дописывается к названию через « · » */
  progress?: string;
  /** «7—9» */
  range: string;
  /** Цвет плана: полоса и заливка */
  color: PersonColor;
  /** План закрыт (вручную: сам по подзадачам не закрывается) */
  done?: boolean;
  steps: PlanStep[];
};

export type TaskListEntry = TaskItem | PlanItem;

export type TaskSection = {
  id: ID;
  /** «СЕГОДНЯ» */
  label: string;
  /** «ПН 05», «07—11» */
  date: string;
  items: TaskListEntry[];
  /** Свёрнут: видна только шапка (нажать — раскрыть) */
  collapsed?: boolean;
};

/** Куда переключились из списка: вид календаря */
export type TasksView = TasksSwitchValue;

export type TasksListScreenProps = SelectionProps & {
  groupLabel: string;
  /** Сегодня (YYYY-MM-DD) — строка даты на месте строки периода календаря */
  today?: string;
  me: { letter: string; color: PersonColor };
  sections: TaskSection[];
  hasNews?: boolean;
  insets?: { top: number; bottom: number };
  /** Последняя прокрутка (ref владельца): восстанавливается один раз после монтирования */
  scroll?: { current: { y: number } };

  filter?: string;
  onResetFilter?: () => void;
  onDay?: (day: string) => void;
  onPickGroup?: () => void;
  onChangeView?: (view: TasksView) => void;
  /** Раскрытые планы (подзадачи видны); остальные свёрнуты */
  expandedPlans?: readonly ID[];
  /** Раскрыть или свернуть подзадачи плана */
  onTogglePlan?: (id: ID) => void;
  /** Свернуть или раскрыть раздел */
  onToggleSection?: (id: ID) => void;
  /** Дело или шаг плана отмечен/снят */
  onToggleTask?: (id: ID, done: boolean) => void;
  onOpenTask?: (id: ID) => void;
  onOpenPlan?: (id: ID) => void;
  /** Удержание выбирает дело, план или шаг */
  onLongPressTask?: (id: ID, lift: LiftTarget) => void;
  onAdd?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const sectionTitle: Record<string, string> = {
  past: 'Ранее', today: 'Сегодня', tomorrow: 'Завтра', week: 'На неделе',
  later: 'Позже', none: 'Без даты', done: 'Выполненные',
};

/** «Вс» */
const weekdayLabel = (iso: string) => {
  const name = WEEKDAYS[weekday(iso)] ?? '';
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
};
/** Номер месяца с нуля — индекс в массивах названий */
const monthIndex = (iso: string) => Number(iso.slice(5, 7)) - 1;
/** «Вс, 20 дек» */
const dayLabel = (iso: string) =>
  `${weekdayLabel(iso)}, ${Number(parts(iso).d)} ${(MONTHS_SHORT[monthIndex(iso)] ?? '').toLowerCase()}`;

/** «Вс 20» */
const dayCount = (iso: string) => `${weekdayLabel(iso)} ${Number(parts(iso).d)}`;
/** Высота строки «показаны дела …» под переключателем */
const FILTER_ROW = 40;

/** Счётчик рядом с заголовком; план считается одной записью */
const sectionMeta = (sec: TaskSection) => {
  const total = sec.items.length;
  if (!total) return '';
  if (sec.id === 'past' || sec.id === 'done') return String(total);
  return `${sec.items.filter((item) => item.done).length} из ${total}`;
};

/** Снеговик у правого края переключателя, справа от «Готово» */
const LIST_GAP = { width: 60, right: 8 };
/** Делений больше не нарисовать: дальше сплошная полоса */
const MAX_TICKS = 12;

/** «Готово, 1 из 4»: сколько сегодняшних дел сделано */
function Progress({ done, total }: { done: number; total: number }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`Готово, ${done} из ${total}`} style={styles.progress}>
      <View style={styles.progressHead}>
        <Text style={[styles.progressText, { color: c.muted }]}>Готово</Text>
        <Text style={[styles.progressText, styles.progressCount, { color: c.text }]}>{`${done} из ${total}`}</Text>
      </View>
      <View style={styles.ticks}>
        {total > MAX_TICKS ? (
          <>
            <View style={{ flex: done, backgroundColor: c.text }} />
            <View style={{ flex: total - done, backgroundColor: c.hair }} />
          </>
        ) : Array.from({ length: total }, (_, i) => <View key={i} style={[styles.tick, { backgroundColor: i < done ? c.text : c.hair }]} />)}
      </View>
    </View>
  );
}

export const TasksListScreen = memo(function TasksListScreen(props: TasksListScreenProps) {
  const styles = useStyles();
  const { groupLabel, me, sections, insets = NO_INSETS, selected, today, filter } = props;
  const { c, person, scheme } = useTheme();
  const density = useDensity();
  const { scroll } = props;
  const scrollView = useRef<ScrollView>(null);
  const restored = useRef(false);
  const restoreScroll = (_width: number, height: number) => {
    if (restored.current || height <= 0) return;
    restored.current = true;
    const y = scroll?.current.y ?? 0;
    if (y > 0) scrollView.current?.scrollTo({ y, animated: false });
  };
  const top = insets.top + WIN.calendar;
  const expanded = useMemo(() => new Set(props.expandedPlans ?? []), [props.expandedPlans]);
  const allowed = useMemo(() => props.pickable ? new Set(props.pickable) : null, [props.pickable]);
  const order = useMemo(() => selected && new Map(selected.map((id, i) => [id, i + 1])), [selected]);
  const actions = (id: ID, done: boolean, plan = false) => {
    if (order) {
      const toggle = () => props.onToggleSelect?.(id);
      return { selected: order.get(id) ?? 0, locked: !!allowed && !allowed.has(id), onToggle: toggle, onPress: toggle };
    }
    return {
      onToggle: () => props.onToggleTask?.(id, !done),
      onPress: () => (plan ? props.onOpenPlan : props.onOpenTask)?.(id),
      onLongPress: props.onLongPressTask ? (lift: LiftTarget) => props.onLongPressTask?.(id, lift) : undefined,
    };
  };
  const todaySection = sections.find((sec) => sec.id === 'today');
  const selectHeader = selectionHeader(props);
  const renderEntry = (item: TaskListEntry, i: number) => {
    const first = i === 0;
    if (item.kind === 'task') {
      const [a, b] = item.owners;
      return (
        <RowMotion key={item.id}>
          <TaskRow {...item} first={first} strip={b ? [person(a), person(b)] : person(a)} {...actions(item.id, item.done)} />
        </RowMotion>
      );
    }
    const strip = person(item.color);
    const fill = tint(strip, scheme === 'dark' ? 0.16 : 0.12);
    const open = expanded.has(item.id);
    return (
      <RowMotion key={item.id}>
        <TaskRow kind="plan" first={first} title={item.progress ? `${item.title} · ${item.progress}` : item.title}
          time={item.range} strip={strip} fill={fill} done={!!item.done}
          expanded={item.steps.length ? open : undefined} onExpand={() => props.onTogglePlan?.(item.id)}
          {...actions(item.id, !!item.done, true)} />
        <SectionReveal open={open}>
          {item.steps.map((step) => (
            <TaskRow key={step.id} kind="step" title={step.title} time={step.when}
              strip={strip} fill={fill} done={step.done} {...actions(step.id, step.done)} />
          ))}
        </SectionReveal>
      </RowMotion>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {WINTER ? <Snowfall /> : null}
      <CalendarTop top={top} me={me} groupLabel={groupLabel} hasNews={props.hasNews} onOpenGroup={props.onPickGroup}
        onOpenFeed={props.onOpenFeed} onOpenSettings={props.onOpenSettings} onAdd={props.onAdd} />
      <View style={[styles.edge, styles.row, { top: top + CAL.periodTop, height: CAL.periodHeight }]}>
        {selected ? (
          <View style={styles.selectBar}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              accessibilityLiveRegion="polite"
              style={[T.section, styles.selectCount, { color: c.text }]}
            >{`Выбрано · ${selected.length}`}</Text>
            {[selectHeader.action, selectHeader.secondaryAction].map((a, n) =>
              a ? (
                <Pressable
                  key={n}
                  onPress={a.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={a.accessibilityLabel ?? a.label}
                  hitSlop={{ top: 12, bottom: 12, left: 3, right: 3 }}
                  style={({ pressed }) => [styles.selectBtn, pressed && styles.selectBtnPressed]}
                >
                  <Text numberOfLines={1} style={[T.section, { color: c.text }]}>{a.label}</Text>
                </Pressable>
              ) : null,
            )}
          </View>
        ) : today ? (
          <>
            <PeriodDay today day={Number(parts(today).d)} month={MONTHS_GEN[monthIndex(today)] ?? ''} year={parts(today).y}
              label={`Список дел, ${weekdayLabel(today)}, ${Number(parts(today).d)} ${MONTHS_GEN[monthIndex(today)] ?? ''} ${parts(today).y}`} />
            {todaySection?.items.length ? <Progress done={todaySection.items.filter((x) => x.done).length} total={todaySection.items.length} /> : null}
          </>
        ) : <PeriodTitle text="Список дел" />}
      </View>
      <ViewSwitch value="list" onChange={props.onChangeView} snow={WINTER} snowGap={selected ? undefined : LIST_GAP} style={[styles.edge, { top: top + CAL.viewTop }]} />
      {filter ? (
        <View style={[styles.edge, styles.row, { top: top + CAL.viewTop + VIEW_HEIGHT, height: FILTER_ROW }]}>
          <Text numberOfLines={1} style={[styles.filter, { color: c.muted }]}>{filter}</Text>
          <Pressable style={[styles.reset, { borderColor: c.border, backgroundColor: c.panel }, selected && styles.off]} hitSlop={8} accessibilityRole="button" onPress={props.onResetFilter} disabled={!!selected}>
            <Text style={[T.section, { color: c.text }]}>Показать всех</Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView ref={scrollView} onContentSizeChange={restoreScroll} scrollEventThrottle={16}
        onScroll={(e) => { if (scroll && restored.current) scroll.current.y = Math.max(0, e.nativeEvent.contentOffset.y); }}
        style={[styles.scroll, { top: top + CAL.viewTop + VIEW_HEIGHT + (filter ? FILTER_ROW : 0), bottom: insets.bottom + density.bottom + WIN.bottom }]}
        contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ListMotion key={groupLabel}>
          {sections.length === 0 ? (
            <SectionBox title={filter ? 'По фильтру' : 'Дела'} snow={WINTER ? 19 : undefined}><Text style={[styles.empty, { color: c.muted }]}>Дел нет</Text></SectionBox>
          ) : null}
          {sections.map((sec, i) => {
            const title = sectionTitle[sec.id] ?? sec.label;
            const meta = sectionMeta(sec);
            const day = today && (sec.id === 'today' || sec.id === 'tomorrow') ? addDays(today, sec.id === 'today' ? 0 : 1) : undefined;
            return (
              <SectionBox
                key={sec.id}
                title={title}
                name={meta ? `${title}, ${meta}` : title}
                variant={sec.id === 'past' || sec.id === 'done' ? 'muted' : 'inverted'}
                count={day ? dayCount(day) : sec.id === 'week' ? sec.date : String(sec.items.length)}
                onCount={day ? { label: `Открыть день ${dayLabel(day)}`, onPress: () => props.onDay?.(day), disabled: !!selected } : undefined}
                collapsed={!!sec.collapsed}
                onToggle={() => props.onToggleSection?.(sec.id)}
                snow={WINTER && i === 0 ? 19 : undefined}
                style={styles.section}
              >
                {sec.items.map(renderEntry)}
              </SectionBox>
            );
          })}
        </ListMotion>
      </ScrollView>
      {selected ? (
        <SelectBar count={selected.length} actions={props.selectActions ?? []} style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      ) : (
        <BottomNav active="tasks" onSelect={props.onNavigate} onRec={props.onRec} onAdd={props.onAdd} addLabel="Добавить"
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  // Период и переключатель — на тех же полях при любом масштабе, как в календаре.
  edge: { position: 'absolute', left: space.side, right: space.side },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[14] },
  selectBar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[14] / 2 },
  selectCount: { flex: 1, minWidth: 0 },
  selectBtn: { flexShrink: 0 },
  selectBtnPressed: { opacity: 0.6 },
  /** Справа место снеговика на переключателе */
  progress: { flex: 1, minWidth: 0, marginRight: 60, gap: spacing[6] },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  progressCount: { fontFamily: fonts.mono600 },
  ticks: { height: controlSize[12], flexDirection: 'row', gap: spacing[2] },
  tick: { flex: 1 },
  filter: { flex: 1, minWidth: 0, ...T.rowMeta },
  reset: { height: controlSize[26], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[8], justifyContent: 'center' },
  off: { opacity: 0.4 },
  scroll: { position: 'absolute', left: 0, right: 0 },
  /** Зимой сверху место под сугроб первой секции */
  list: { paddingTop: WINTER ? spacing[26] : spacing[10], paddingHorizontal: px(space.side), paddingBottom: px(spacing[10]) },
  section: { borderRadius: radius.section, marginBottom: px(spacing[9]) },
  empty: { ...T.empty, padding: px(spacing[12]) },
}));
