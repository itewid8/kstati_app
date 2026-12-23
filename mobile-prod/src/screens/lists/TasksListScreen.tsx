/** Список и календарь используют одни и те же шапку и переключатель. */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor, TaskKind } from '@/lib/types';
import { BottomNav, Icon, ListMotion, RowMotion, Snowfall, WIN, WINTER, fonts, size as S, space, tint, useTheme, type LiftTarget, type NavTab } from '@/ui';
import type { SelectionProps } from './selection';
import { CAL, CalendarTop, NO_INSETS } from '@/screens/calendar/components/CalendarScaffold';
import { PeriodTitle } from '@/screens/calendar/components/PeriodBar';
import { ViewSwitch, VIEW_HEIGHT, type TasksSwitchValue } from '@/screens/calendar/components/ViewSwitch';
import { MONTHS_GEN, MONTHS_SHORT, WEEKDAYS, addDays, parts, weekday } from '@/screens/calendar/format';
import { TaskRow } from './components/TaskRow';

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
  /** Удержание дела, плана или шага (быстрые действия): id и нажатая строка */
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

/** Счётчик рядом с заголовком; план считается одной записью */
const sectionMeta = (sec: TaskSection) => {
  const total = sec.items.length;
  if (!total) return '';
  if (sec.id === 'past' || sec.id === 'done') return String(total);
  return `${sec.items.filter((item) => item.done).length} из ${total}`;
};

/** Снеговик слева от «Выбрать» / «Отмена» */
const LIST_GAP = { width: 60, right: 62 };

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
  const { width } = useWindowDimensions();
  const side = width < 360 ? 8 : 12;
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
  const renderEntry = (item: TaskListEntry) => {
    if (item.kind === 'task') {
      const [a, b] = item.owners;
      return (
        <RowMotion key={item.id}>
          <TaskRow {...item} strip={b ? [person(a), person(b)] : person(a)} {...actions(item.id, item.done)} />
        </RowMotion>
      );
    }
    const strip = person(item.color);
    const fill = tint(strip, scheme === 'dark' ? 0.16 : 0.12);
    const open = expanded.has(item.id);
    return (
      <RowMotion key={item.id}>
        <TaskRow kind="plan" title={item.progress ? `${item.title} · ${item.progress}` : item.title}
          time={item.range} strip={strip} fill={fill} done={!!item.done}
          expanded={item.steps.length ? open : undefined} onExpand={() => props.onTogglePlan?.(item.id)}
          {...actions(item.id, !!item.done, true)} />
        {open ? item.steps.map((step) => (
          <TaskRow key={step.id} kind="step" title={step.title} time={step.when}
            strip={strip} fill={fill} done={step.done} {...actions(step.id, step.done)} />
        )) : null}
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
          <Text numberOfLines={1} accessibilityLiveRegion="polite" style={[styles.picked, { color: c.text }]}>{`Выбрано · ${selected.length}`}</Text>
        ) : today ? (
          <View accessible accessibilityRole="header" style={styles.today}
            accessibilityLabel={`Список дел, ${weekdayLabel(today)}, ${Number(parts(today).d)} ${MONTHS_GEN[monthIndex(today)] ?? ''} ${parts(today).y}`}>
            <Text style={[styles.dayNumber, { color: c.text }]}>{Number(parts(today).d)}</Text>
            <View>
              <Text numberOfLines={1} style={[styles.month, { color: c.text }]}>{MONTHS_GEN[monthIndex(today)]}</Text>
              <Text numberOfLines={1} style={[styles.year, { color: c.muted }]}>{`${weekdayLabel(today)} · ${parts(today).y}`}</Text>
            </View>
          </View>
        ) : <PeriodTitle text="Список дел" />}
        {selected || (allowed?.size ?? sections.length) ? (
          <Pressable style={styles.action} accessibilityRole="button" onPress={selected ? props.onCancelSelect : props.onStartSelect}>
            <Text style={[styles.actionText, { color: c.accent }]}>{selected ? 'Отмена' : 'Выбрать'}</Text>
          </Pressable>
        ) : null}
      </View>
      <ViewSwitch value="list" onChange={props.onChangeView} snow={WINTER} snowGap={LIST_GAP} style={[styles.edge, { top: top + CAL.viewTop }]} />
      {filter ? (
        <View style={[styles.edge, styles.row, { left: side, right: side, top: top + CAL.viewTop + VIEW_HEIGHT, height: 44 }]}>
          <Text numberOfLines={1} style={[styles.filter, { color: c.muted }]}>{filter}</Text>
          <Pressable style={styles.action} accessibilityRole="button" onPress={props.onResetFilter} disabled={!!selected}>
            <Text style={[styles.actionText, { color: selected ? c.muted : c.accent }]}>Показать всех</Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView ref={scrollView} onContentSizeChange={restoreScroll} scrollEventThrottle={16}
        onScroll={(e) => { if (scroll && restored.current) scroll.current.y = Math.max(0, e.nativeEvent.contentOffset.y); }}
        style={[styles.edge, { left: side, right: side, top: top + CAL.viewTop + VIEW_HEIGHT + (filter ? 44 : 4), bottom: insets.bottom + density.bottom + WIN.bottom }]}
        contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <ListMotion key={groupLabel}>
          {sections.length === 0 ? (
            <Text style={[styles.empty, { color: c.muted }]}>{filter ? 'По этому фильтру дел нет' : 'Пока нет дел'}</Text>
          ) : null}
          {sections.map((sec) => {
            const title = sectionTitle[sec.id] ?? sec.label;
            const meta = sectionMeta(sec);
            const day = today && (sec.id === 'today' || sec.id === 'tomorrow') ? addDays(today, sec.id === 'today' ? 0 : 1) : undefined;
            return (
              <View key={sec.id}>
                <View style={[styles.row, sec.id === 'past' && sec.collapsed && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hair }]}>
                  <Pressable accessibilityRole="button" accessibilityLabel={meta ? `${title}, ${meta}` : title} accessibilityState={{ expanded: !sec.collapsed }} aria-expanded={!sec.collapsed}
                    onPress={() => props.onToggleSection?.(sec.id)} style={styles.section}>
                    <Text numberOfLines={1} style={[styles.heading, { color: sec.id === 'past' ? c.muted : c.text }]}>{title}</Text>
                    {meta ? <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{meta}</Text> : null}
                    <Icon name={sec.collapsed ? 'forward' : 'chevronDown'} size={15} color={c.muted} />
                  </Pressable>
                  {day ? (
                    <Pressable disabled={!!selected} style={[styles.action, styles.dayLink]} accessibilityRole="button"
                      accessibilityLabel={`Открыть день ${dayLabel(day)}`} accessibilityState={{ disabled: !!selected }} onPress={() => props.onDay?.(day)}>
                      <Text numberOfLines={1} style={[styles.date, { color: selected ? c.muted : c.accent }]}>{dayLabel(day)}</Text>
                      <Icon name="forward" size={12} color={selected ? c.muted : c.accent} />
                    </Pressable>
                  ) : sec.id === 'week' ? (
                    <Text numberOfLines={1} style={[styles.date, { color: c.muted }]}>{sec.date}</Text>
                  ) : null}
                </View>
                {!sec.collapsed && sec.items.map(renderEntry)}
              </View>
            );
          })}
        </ListMotion>
      </ScrollView>
      {selected ? (
        <View style={[styles.bulk, { paddingBottom: insets.bottom + S.navBottom, backgroundColor: c.panel, borderTopColor: c.hair }]}>
          {props.selectActions?.map((a, i) => (
            <Pressable key={a.label} accessibilityRole="button" disabled={!a.n} accessibilityState={{ disabled: !a.n }} onPress={a.onPress}
              style={[styles.bulkItem, { borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, borderLeftColor: c.hair }]}>
              <Text numberOfLines={1} style={[styles.actionText, { color: a.danger ? c.red : c.accent }, !a.n && { opacity: 0.45 }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <BottomNav active="tasks" onSelect={props.onNavigate} onRec={props.onRec} onAdd={props.onAdd} addLabel="Добавить"
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  // Период и переключатель — ровно 12 от краёв при любом масштабе, как в календаре.
  edge: { position: 'absolute', left: 12, right: 12 },
  today: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  dayNumber: { fontFamily: fonts.sans600, fontSize: 26, lineHeight: 32 },
  month: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 18 },
  year: { fontFamily: fonts.sans400, fontSize: 10.5, lineHeight: 12 },
  picked: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(8) },
  action: { minHeight: Math.max(40, hit(44)), justifyContent: 'center', paddingLeft: px(4) },
  dayLink: { flexDirection: 'row', alignItems: 'center', gap: px(2) },
  actionText: { fontFamily: fonts.sans500, fontSize: 13 },
  heading: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  meta: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  filter: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 13 },
  date: { fontFamily: fonts.sans500, fontSize: 12 },
  section: { flex: 1, minWidth: 0, height: Math.max(40, hit(44)), flexDirection: 'row', alignItems: 'center', gap: px(5) },
  empty: { fontFamily: fonts.sans400, fontSize: 14, paddingVertical: px(40), textAlign: 'center' },
  bulk: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  bulkItem: { flex: 1, height: Math.max(40, hit(50)), paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
}));
