/**
 * «Активность» (C-Activity): что сделали я и другие во всех группах, по дням. Без нижней навигации,
 * назад — кнопкой в верхней панели. Под заголовком — фильтры и «Прочитать все», дни прокручиваются до низа экрана.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import { Icon, fonts, useTheme } from '@/ui';
import { feedAvatar } from '@/ui/useTheme';
import { FeedRow } from './components/FeedRow';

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
const HEADER_TOP = 6;
const HEADER_HEIGHT = 44;
const NARROW_WIDTH = 350;
/** До этой ширины шапка набрана мельче */
const COMPACT_WIDTH = 360;
const PERSONAL_LABEL = 'Личное';

type Filter = 'all' | 'new' | 'mine' | 'others';

const FILTERS: { id: Filter; label: string; flex: number; empty: string; hint: string }[] = [
  { id: 'all', label: 'Все', flex: 0.8, empty: 'Событий нет', hint: 'Здесь появятся изменения за последние 30 дней.' },
  { id: 'new', label: 'Новые', flex: 1.48, empty: 'Новых событий нет', hint: 'Вы уже всё просмотрели.' },
  { id: 'mine', label: 'Мои', flex: 0.92, empty: 'Ваших событий нет', hint: 'Здесь появятся ваши действия за последние 30 дней.' },
  { id: 'others', label: 'Другие', flex: 1.23, empty: 'Событий других людей нет', hint: 'Здесь появятся действия других за последние 30 дней.' },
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

type IconProps = { color: string };

function ChevronDown({ color }: IconProps) {
  return (
    <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
      <Path d="M2.5 4.5 6 8l3.5-3.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function Check({ color }: IconProps) {
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
      <Path d="m3.5 9.5 3.5 3.5 7.5-8" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function DoubleCheck({ color }: IconProps) {
  return (
    <Svg width={18} height={14} viewBox="0 0 18 14" fill="none">
      <Path
        d="m1.5 7.5 3.5 3.5 7-8M8.5 10.5l.5.5 7-8"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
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
      {...feedAvatar(event.person.color, theme)}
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
            borderColor: c.hair,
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
                style={({ pressed }) => [styles.option, pressed ? { backgroundColor: c.alt } : null]}
              >
                <Text
                  numberOfLines={2}
                  style={[styles.optionText, checked ? styles.strong : null, { color: c.text }]}
                >
                  {o.label}
                </Text>
                <View style={styles.optionCheck}>{checked ? <Check color={c.text} /> : null}</View>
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
  compact: boolean;
  insets: { top: number; bottom: number };
  onClose: () => void;
};

function UnavailableModal({ event, side, compact, insets, onClose }: UnavailableModalProps) {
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
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Назад" style={styles.back}>
            <Icon name="back" size={22} color={c.text} />
          </Pressable>
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={[styles.title, compact ? styles.titleCompact : null, styles.noticeHeader, { color: c.text }]}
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
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={[
            styles.noticeButton,
            { marginHorizontal: side, marginBottom: insets.bottom + 17, backgroundColor: c.text },
          ]}
        >
          <Text style={[styles.noticeButtonText, { color: c.bg }]}>Вернуться в ленту</Text>
        </Pressable>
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
  const { c, dark } = useTheme();
  const { width } = useWindowDimensions();
  const narrow = width <= NARROW_WIDTH;
  const compact = width <= COMPACT_WIDTH;
  const side = narrow ? 13 : 17;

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
  const emptyHint =
    offline && !isFiltered ? 'Подключитесь к интернету, чтобы загрузить события.' : emptyState?.hint;
  const canMark = fresh > 0;
  const markColor = canMark ? c.accent : c.muted;
  const badgeColor = dark ? '#51312d' : '#ffddd6';

  const showAll = () => {
    setFilter('all');
    setPicked('all');
  };
  const emptyAction = isFiltered ? showAll : onBack;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + HEADER_TOP }]}>
      <View style={[styles.header, { marginHorizontal: side }]}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Назад" style={styles.back}>
            <Icon name="back" size={22} color={c.text} />
          </Pressable>
        ) : null}
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={[styles.title, compact ? styles.titleCompact : null, { color: c.text }]}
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
              style={styles.scope}
            >
              <Text numberOfLines={1} style={[styles.scopeText, compact ? styles.scopeTextCompact : null, { color: c.text }]}>
                {scopeLabel}
              </Text>
              <ChevronDown color={c.text} />
            </Pressable>
          ) : (
            <Text numberOfLines={1} style={[styles.scopeText, compact ? styles.scopeTextCompact : null, { color: c.muted }]}>
              {caption}
            </Text>
          )}
        </View>
      </View>

      <View
        style={[styles.filters, { marginHorizontal: side, backgroundColor: c.alt }]}
        accessibilityRole="tablist"
      >
        {FILTERS.map((f) => {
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
              style={[styles.filter, { flex: f.flex }]}
            >
              {selected ? <View style={[styles.filterFill, { backgroundColor: c.text }]} /> : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.filterText,
                  narrow ? styles.filterTextNarrow : null,
                  selected ? styles.strong : null,
                  { color: selected ? c.bg : c.muted },
                ]}
              >
                {f.label}
              </Text>
              {isNew ? (
                <View style={[styles.badge, fresh > 0 ? { backgroundColor: selected ? c.bg : badgeColor } : null]}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.badgeText,
                      { color: fresh > 0 ? (selected ? c.text : c.red) : selected ? c.bg : c.muted },
                    ]}
                  >
                    {fresh}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.summary, { marginHorizontal: side, borderBottomColor: c.hair }]}>
        <Text style={[styles.period, narrow ? styles.summaryTextNarrow : null, { color: c.muted }]}>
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
            <DoubleCheck color={markColor} />
            <Text style={[styles.readAllText, narrow ? styles.summaryTextNarrow : null, { color: markColor }]}>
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
            <Text style={[styles.emptyHint, { color: c.muted }]}>{emptyHint}</Text>
            {emptyAction ? (
              <Pressable
                onPress={emptyAction}
                accessibilityRole="button"
                style={[styles.emptyButton, { backgroundColor: c.alt }]}
              >
                <Text style={[styles.emptyButtonText, { color: c.text }]}>
                  {isFiltered ? 'Показать все события' : 'Назад'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {shown.map((d, dayIndex) => (
          <View key={d.id} style={dayIndex === 0 ? styles.firstDay : styles.day}>
            <View style={styles.dayHead}>
              <Text accessibilityRole="header" style={[styles.dayLabel, { color: c.text }]}>
                {d.label}
              </Text>
              <Text style={[styles.dayDate, { color: c.muted }]}>{d.shortDate ?? d.date}</Text>
            </View>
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
          </View>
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
          compact={compact}
          insets={insets}
          onClose={() => setUnavailableId(null)}
        />
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  strong: { fontFamily: fonts.sans600 },

  header: { height: hit(HEADER_HEIGHT), flexDirection: 'row', alignItems: 'center' },
  back: { width: hit(44), height: hit(44), marginLeft: -12, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 0, marginLeft: 2, fontFamily: fonts.sans600, fontSize: 24, lineHeight: 28, letterSpacing: -0.84 },
  titleCompact: { fontSize: 21, lineHeight: 25 },
  scopeBox: { flex: 1, minWidth: 0, marginLeft: px(12), alignItems: 'flex-end' },
  scope: { maxWidth: '100%', minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(5) },
  scopeText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  scopeTextCompact: { fontSize: 13, lineHeight: 17 },

  filters: { height: hit(44), marginTop: px(5), flexDirection: 'row', borderRadius: 9, paddingHorizontal: 2, gap: 1 },
  filter: { minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: px(5) },
  filterFill: { position: 'absolute', top: 3, bottom: 3, left: 1, right: 1, borderRadius: 7 },
  filterText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17, letterSpacing: -0.17 },
  filterTextNarrow: { fontSize: 13, lineHeight: 16 },
  badge: { minWidth: 19, flexShrink: 0, borderRadius: 6, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.sans600, fontSize: 12, lineHeight: 19, fontVariant: ['tabular-nums'] },

  summary: { minHeight: hit(45), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: px(5), borderBottomWidth: 1 },
  period: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },
  readAll: { minHeight: hit(43), flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(5) },
  readAllText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  summaryTextNarrow: { fontSize: 12.5 },

  scroll: { flex: 1 },
  firstDay: { marginTop: px(13) },
  day: { marginTop: px(18) },
  dayHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: px(8), marginBottom: 2 },
  dayLabel: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 21, letterSpacing: -0.37 },
  dayDate: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },

  empty: { alignItems: 'center', paddingTop: px(48), paddingHorizontal: px(12) },
  emptyTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22, textAlign: 'center' },
  emptyHint: { marginTop: px(6), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  emptyButton: { minHeight: hit(44), marginTop: px(18), paddingHorizontal: px(16), borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  emptyButtonText: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18, textAlign: 'center' },

  noticeHeader: { flexShrink: 1 },
  notice: { paddingTop: 20, paddingBottom: px(20), rowGap: px(6) },
  noticeTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  noticeHint: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 },
  noticeButton: { minHeight: hit(50), borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  noticeButtonText: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20, textAlign: 'center' },

  scrim: { backgroundColor: 'rgba(0,0,0,0.32)' },
  menu: { position: 'absolute', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  menuScroll: { flexGrow: 0, flexShrink: 1 },
  option: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(10), paddingHorizontal: px(14), paddingVertical: px(8) },
  optionText: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  optionCheck: { width: 18, height: 18, flexShrink: 0 },
}));
