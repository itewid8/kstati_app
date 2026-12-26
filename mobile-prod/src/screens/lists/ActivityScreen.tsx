/**
 * «Активность» (C-Activity): что сделали я и другие во всех группах, по дням. Без нижней навигации,
 * назад — кнопкой в верхней панели. Под заголовком — фильтры и «Прочитать все», дни прокручиваются до низа экрана.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import { Icon, IconButton, PushButton, SectionBox, fonts, size as S, space, type as T, useTheme } from '@/ui';
import { personTile } from '@/ui/useTheme';
import { FeedRow } from './components/FeedRow';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type FeedPerson = {
  /** Имя автора */
  name: string;
  /** «К» */
  letter: string;
  color: PersonColor;
};

export type FeedEvent = {
  id: ID;
  person: FeedPerson;
  /** Действие после имени: «добавила дело «Баня» на сб 10 окт · 15:00» */
  text: string;
  /** «17:40» */
  time: string;
  /** Название группы, если есть */
  group: string;
  /** Ещё не просмотрено */
  fresh?: boolean;
  /** Сделал я сам (по actor, а не по имени) */
  mine?: boolean;
  /** Группа события; нет — личное */
  groupId?: string;
  /** Короткое действие: «добавила дело» (иначе text) */
  action?: string;
  /** Название записи: «Баня» */
  target?: string;
  /** Подробность под названием: «сб 10 окт · 15:00» */
  info?: string;
  /** Запись удалена */
  gone?: boolean;
  /** Доступа к записи больше нет: данные не показываем */
  blocked?: boolean;
};

export type FeedDay = {
  id: ID;
  /** «Сегодня», «Вчера», «Суббота» */
  label: string;
  /** «Пн 05» */
  date: string;
  /** Короткая дата рядом с днём (иначе date) */
  shortDate?: string;
  events: FeedEvent[];
};

export type ActivityScreenProps = {
  /** «Все группы» */
  caption: string;
  days: FeedDay[];
  /** Число новых событий (по умолчанию — fresh в days); 0 — без отметки */
  newCount?: number;
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  /** Тап — edit=false, удержание — edit=true */
  onOpenEvent?: (id: ID, edit: boolean) => void;
  /** «Прочитать все»: id всех новых событий выбранной области */
  onMarkAllSeen?: (ids: ID[]) => void;
  /** Группы для выбора области; без них выбора нет, справа caption */
  groups?: readonly { id: string; name: string }[];
  /** Открыть на «Новые», если новые есть */
  initialNew?: boolean;
  offline?: boolean;
};

const NO_INSETS = { top: 0, bottom: 0 };
const HEADER_TOP = S.innerTop;
const HEADER_HEIGHT = S.topBarHeight;
const NARROW_WIDTH = 350;
const PERSONAL_LABEL = 'Личное';

type Filter = 'all' | 'new' | 'mine' | 'others';

const FILTERS: { id: Filter; label: string; flex: number; empty: string }[] = [
  { id: 'all', label: 'Все', flex: 0.8, empty: 'Событий нет' },
  { id: 'new', label: 'Новые', flex: 1.48, empty: 'Новых событий нет' },
  { id: 'mine', label: 'Мои', flex: 0.92, empty: 'Ваших событий нет' },
  { id: 'others', label: 'Другие', flex: 1.23, empty: 'Событий других людей нет' },
];

/** Область: всё, личное или группа. Префикс — чтобы id группы не совпал со служебным значением */
type Scope = 'all' | 'personal' | `group:${string}`;
type ScopeOption = { key: Scope; label: string };

function inScope(e: FeedEvent, scope: Scope): boolean {
  if (scope === 'all') return true;
  if (scope === 'personal') return !e.groupId;
  return !!e.groupId && `group:${e.groupId}` === scope;
}

function matches(e: FeedEvent, filter: Filter): boolean {
  if (filter === 'new') return !!e.fresh;
  if (filter === 'mine') return !!e.mine;
  if (filter === 'others') return !e.mine;
  return true;
}

type EventRowProps = {
  event: FeedEvent;
  /** Подписывать события без группы как «Личное» */
  markPersonal: boolean;
  separator: boolean;
  /** Запись удалена или закрыта: показать пояснение */
  onUnavailable: (id: ID) => void;
  onOpenEvent?: (id: ID, edit: boolean) => void;
};

const EventRow = memo(function EventRow({ event, markPersonal, separator, onUnavailable, onOpenEvent }: EventRowProps) {
  const theme = useTheme();
  const unavailable = !!event.gone || !!event.blocked;
  const canOpen = !!onOpenEvent || unavailable;
  const open = (edit: boolean) => {
    onOpenEvent?.(event.id, edit);
    if (unavailable) onUnavailable(event.id);
  };
  return (
    <FeedRow
      letter={event.person.letter}
      {...personTile(event.person.color, theme)}
      name={event.person.name}
      text={event.action ?? event.text}
      target={event.target}
      group={markPersonal && !event.groupId ? PERSONAL_LABEL : event.group}
      info={event.info}
      meta={event.time}
      fresh={event.fresh}
      gone={event.gone}
      blocked={event.blocked}
      separator={separator}
      onPress={canOpen ? () => open(false) : undefined}
      onLongPress={canOpen ? () => open(true) : undefined}
    />
  );
});

type ScopeMenuProps = {
  options: ScopeOption[];
  value: Scope;
  top: number;
  side: number;
  bottom: number;
  onSelect: (scope: Scope) => void;
  onClose: () => void;
};

function ScopeMenu({ options, value, top, side, bottom, onSelect, onClose }: ScopeMenuProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Закрыть меню"
        style={[StyleSheet.absoluteFill, styles.scrim]}
      />
      <View
        style={[
          styles.menu,
          {
            top,
            right: side,
            width: Math.min(260, width - side * 2),
            maxHeight: Math.max(132, height - top - bottom - 16),
            backgroundColor: c.panel,
            borderColor: c.border,
          },
        ]}
      >
        <ScrollView style={styles.menuScroll} accessibilityRole="radiogroup" showsVerticalScrollIndicator={false}>
          {options.map((o) => {
            const checked = o.key === value;
            return (
              <Pressable
                key={o.key}
                onPress={() => onSelect(o.key)}
                accessibilityRole="radio"
                accessibilityLabel={o.label}
                accessibilityState={{ checked }}
                style={({ pressed }) => [styles.option, checked ? { backgroundColor: c.text } : pressed ? { backgroundColor: c.alt } : null]}
              >
                <Text
                  numberOfLines={2}
                  style={[T.rowTitle, styles.optionText, { color: checked ? c.bg : c.text }]}
                >
                  {o.label}
                </Text>
                <View style={styles.optionCheck}>{checked ? <Icon name="check" size={16} color={c.bg} /> : null}</View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

type UnavailableModalProps = {
  /** Нет — событие уже пропало из данных */
  event?: FeedEvent;
  side: number;
  insets: { top: number; bottom: number };
  onClose: () => void;
};

function UnavailableModal({ event, side, insets, onClose }: UnavailableModalProps) {
  const styles = useStyles();
  const { c } = useTheme();
  // Закрытый доступ важнее удаления: название не раскрываем
  const blocked = !!event?.blocked;
  const gone = !blocked && !!event?.gone;
  const title = blocked ? 'Нет доступа' : gone ? 'Запись удалена' : 'Запись недоступна';
  const hint = blocked
    ? 'Вам больше не доступна эта запись. Попросите автора снова открыть доступ.'
    : gone
      ? 'Открыть запись уже нельзя. Событие останется в ленте на 30 дней.'
      : 'Открыть запись уже нельзя.';
  return (
    <Modal visible statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + HEADER_TOP }]}>
        <View style={[styles.header, { marginHorizontal: side }]}>
          <IconButton icon="back" accessibilityLabel="Назад" onPress={onClose} />
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={[T.innerTitle, styles.noticeHeader, { color: c.text }]}
          >
            {title}
          </Text>
        </View>
        <ScrollView
          style={[styles.scroll, { backgroundColor: c.bg }]}
          contentContainerStyle={[styles.notice, { paddingHorizontal: side }]}
        >
          {gone && event?.target ? (
            <Text style={[styles.noticeTitle, { color: c.text }]}>{event.target}</Text>
          ) : null}
          <Text style={[styles.noticeHint, { color: c.muted }]}>{hint}</Text>
        </ScrollView>
        <PushButton kind="primary" label="Вернуться в ленту" onPress={onClose} style={{ marginHorizontal: side, marginBottom: insets.bottom + 17 }} />
      </View>
    </Modal>
  );
}

export const ActivityScreen = memo(function ActivityScreen({
  caption,
  days,
  newCount,
  insets = NO_INSETS,
  onBack,
  onOpenEvent,
  onMarkAllSeen,
  groups,
  initialNew,
  offline,
}: ActivityScreenProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const narrow = width <= NARROW_WIDTH;
  const side = space.side;

  const [filter, setFilter] = useState<Filter>(() =>
    initialNew && days.some((d) => d.events.some((e) => e.fresh)) ? 'new' : 'all',
  );
  const [picked, setPicked] = useState<Scope>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  // Только id: само событие ищем по days, чтобы фильтр «Новые» не закрыл пояснение
  const [unavailableId, setUnavailableId] = useState<ID | null>(null);
  const unavailable =
    unavailableId === null ? undefined : days.flatMap((d) => d.events).find((e) => e.id === unavailableId);
  // Запись снова доступна — пояснение больше не нужно
  if (unavailable && !unavailable.gone && !unavailable.blocked) setUnavailableId(null);

  const options = useMemo<ScopeOption[]>(
    () => [
      { key: 'all', label: 'Везде' },
      { key: 'personal', label: PERSONAL_LABEL },
      ...(groups ?? []).map((g): ScopeOption => ({ key: `group:${g.id}`, label: g.name })),
    ],
    [groups],
  );
  const current = groups ? options.find((o) => o.key === picked) : undefined;
  const scope: Scope = current?.key ?? 'all';
  const scopeLabel = current?.label ?? 'Везде';
  // Выбранная группа пропала — сбрасываем, чтобы выбор не вернулся сам вместе с ней
  if (picked !== scope) setPicked(scope);

  const scoped = useMemo(
    () => days.map((d) => ({ ...d, events: d.events.filter((e) => inScope(e, scope)) })),
    [days, scope],
  );
  const freshIds = useMemo(
    () => scoped.flatMap((d) => d.events.filter((e) => e.fresh).map((e) => e.id)),
    [scoped],
  );
  const fresh = groups ? freshIds.length : (newCount ?? freshIds.length);
  const shown = useMemo(
    () =>
      scoped
        .map((d) => ({ ...d, events: d.events.filter((e) => matches(e, filter)) }))
        .filter((d) => d.events.length > 0),
    [scoped, filter],
  );

  const isEmpty = shown.length === 0;
  const isFiltered = filter !== 'all' || scope !== 'all';
  const emptyState = FILTERS.find((f) => f.id === filter);
  const emptyHint = offline && !isFiltered ? 'Нет сети' : undefined;
  const canMark = fresh > 0;
  const markColor = canMark ? c.text : c.muted;

  const showAll = () => {
    setFilter('all');
    setPicked('all');
  };
  const emptyAction = isFiltered ? showAll : onBack;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + HEADER_TOP }]}>
      <View style={[styles.header, { marginHorizontal: side }]}>
        {onBack ? (
          <IconButton icon="back" accessibilityLabel="Назад" onPress={onBack} />
        ) : null}
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={[T.innerTitle, styles.title, { color: c.text }]}
        >
          Активность
        </Text>
        <View style={styles.scopeBox}>
          {groups ? (
            <Pressable
              onPress={() => setMenuOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Активность · ${scopeLabel}`}
              accessibilityState={{ expanded: menuOpen }}
              style={[styles.scope, { borderColor: c.border, backgroundColor: c.panel }]}
            >
              <Text numberOfLines={1} style={[T.small, styles.scopeText, { color: c.text }]}>
                {scopeLabel}
              </Text>
              <Icon name="chevronDown" size={11} color={c.text} />
            </Pressable>
          ) : (
            <Text numberOfLines={1} style={[T.small, styles.scopeText, { color: c.muted }]}>
              {caption}
            </Text>
          )}
        </View>
      </View>

      <View
        style={[styles.filters, { marginHorizontal: side, borderColor: c.border, backgroundColor: c.panel }]}
        accessibilityRole="tablist"
      >
        {FILTERS.map((f, i) => {
          const selected = f.id === filter;
          const isNew = f.id === 'new';
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              accessibilityRole="tab"
              accessibilityLabel={isNew ? `${f.label} ${fresh}` : f.label}
              accessibilityState={{ selected }}
              aria-selected={selected}
              style={[styles.filter, { flex: f.flex }, i > 0 && { borderLeftWidth: S.border, borderLeftColor: c.border }, selected && { backgroundColor: c.text }]}
            >
              <Text
                numberOfLines={1}
                style={[selected ? T.tabActive : T.tab, styles.filterText, narrow ? styles.filterTextNarrow : null, { color: selected ? c.bg : c.text }]}
              >
                {f.label}
              </Text>
              {isNew ? (
                <Text numberOfLines={1} style={[styles.badgeText, { color: selected ? c.bg : fresh > 0 ? c.red : c.muted }]}>{fresh}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.summary, { marginHorizontal: side }]}>
        <Text style={[T.caption, styles.period, { color: c.muted }]}>
          {offline ? 'Без сети' : 'За 30 дней'}
        </Text>
        {onMarkAllSeen && filter !== 'mine' && !isEmpty ? (
          <Pressable
            onPress={() => onMarkAllSeen(freshIds)}
            disabled={!canMark}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canMark }}
            style={styles.readAll}
          >
            <Icon name="check" size={14} color={markColor} />
            <Text style={[T.small, { color: markColor }]}>
              {canMark ? 'Прочитать все' : 'Все прочитаны'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        // Новая вкладка или область — список с начала
        key={`${filter}|${scope}`}
        // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
        style={[styles.scroll, { backgroundColor: c.bg }]}
        contentContainerStyle={{ paddingHorizontal: side, paddingBottom: insets.bottom + 17 }}
        showsVerticalScrollIndicator={false}
      >
        {isEmpty ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: c.text }]}>{emptyState?.empty}</Text>
            {emptyHint ? <Text style={[styles.emptyHint, { color: c.muted }]}>{emptyHint}</Text> : null}
            {emptyAction ? (
              <PushButton label={isFiltered ? 'Показать все события' : 'Назад'} onPress={emptyAction} style={styles.emptyButton} />
            ) : null}
          </View>
        ) : null}
        {shown.map((d, dayIndex) => (
          <SectionBox key={d.id} title={d.label} count={d.shortDate ?? d.date} style={dayIndex === 0 ? styles.firstDay : styles.day}>
            {d.events.map((e, i) => (
              <EventRow
                key={e.id}
                event={e}
                markPersonal={!!groups}
                separator={i > 0}
                onUnavailable={setUnavailableId}
                onOpenEvent={onOpenEvent}
              />
            ))}
          </SectionBox>
        ))}
      </ScrollView>

      {groups && menuOpen ? (
        <ScopeMenu
          options={options}
          value={scope}
          top={insets.top + HEADER_TOP + HEADER_HEIGHT}
          side={side}
          bottom={insets.bottom}
          onSelect={(next) => {
            setPicked(next);
            setMenuOpen(false);
          }}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}

      {unavailableId !== null ? (
        <UnavailableModal
          event={unavailable}
          side={side}
          insets={insets}
          onClose={() => setUnavailableId(null)}
        />
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit, tab }) => StyleSheet.create({
  screen: { flex: 1 },
  header: { height: HEADER_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  title: { flexShrink: 1 },
  scopeBox: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
  scope: { maxWidth: '100%', minHeight: HEADER_HEIGHT, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  scopeText: { flexShrink: 1 },

  filters: { height: tab, marginTop: px(spacing[12]), flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  filter: { minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: px(spacing[5]) },
  filterText: { flexShrink: 1 },
  filterTextNarrow: { letterSpacing: 0 },
  badgeText: { flexShrink: 0, fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },

  summary: { minHeight: hit(controlSize[40]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: px(spacing[5]) },
  period: { flexShrink: 1 },
  readAll: { minHeight: hit(controlSize[40]), flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[5]) },

  scroll: { flex: 1 },
  firstDay: { flexShrink: 0 },
  day: { flexShrink: 0, marginTop: px(spacing[12]) },

  empty: { alignItems: 'center', paddingTop: px(48), paddingHorizontal: px(spacing[12]) },
  emptyTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22, textAlign: 'center' },
  emptyHint: { marginTop: px(spacing[6]), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  emptyButton: { marginTop: px(spacing[18]), borderRadius: radius.control, paddingHorizontal: px(spacing[16]) },

  noticeHeader: { flexShrink: 1 },
  notice: { paddingTop: spacing[20], paddingBottom: px(spacing[20]), rowGap: px(spacing[6]) },
  noticeTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  noticeHint: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 },

  scrim: { backgroundColor: 'rgba(0,0,0,0.32)' },
  menu: { position: 'absolute', borderRadius: radius.control, borderWidth: S.border, overflow: 'hidden' },
  menuScroll: { flexGrow: 0, flexShrink: 1 },
  option: { minHeight: hit(controlSize[46]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]), paddingHorizontal: px(spacing[12]), paddingVertical: px(spacing[8]) },
  optionText: { flex: 1, minWidth: 0 },
  optionCheck: { width: controlSize[18], height: controlSize[18], borderRadius: radius.mark, flexShrink: 0 },
}));
