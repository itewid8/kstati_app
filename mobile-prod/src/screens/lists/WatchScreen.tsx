/**
 * «Смотреть» (C-Watch): очередь фильмов и сериалов. Открыта одна секция, она занимает
 * всё место; свёрнутая «Посмотрели» прижата к низу. Прокрутка у каждой секции своя. Галочка в строке — быстрая отметка «посмотрели».
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SelectMark } from '@/ui/SelectBar';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  Icon,
  ListMotion,
  ListRow,
  RowMotion,
  ScreenTitle,
  SectionBox,
  SelectBar,
  TopBar,
  fonts,
  size as S,
  space,
  type as T,
  useTheme,
  type LiftTarget,
  type NavTab,
  type TopBarAction,
  useDesktop,
  Snowfall,
  WIN,
  WINTER,
} from '@/ui';
import { selectAction, type SelectionProps } from './selection';
import { FilterTabs, type FilterTab } from './components/FilterTabs';

export type WatchFilter = 'all' | 'movies' | 'series';

export type WatchItem = {
  id: ID;
  title: string;
  /** «ФИЛЬМ · ФАНТАСТИКА» */
  meta: string;
  /** Рейтинг КП: «8,1» */
  rating?: string;
  /** «2024» */
  year: string;
  /** Цвет того, кто добавил (в строке очереди не показывается) */
  addedByColor: PersonColor;
  /** Уже посмотрели, но до нового фокуса остаётся в очереди */
  checked?: boolean;
};

export type WatchedItem = {
  id: ID;
  title: string;
  meta?: string;
  rating?: string;
  /** «14 декабря»; пусто у возвращённого */
  date: string;
  /** Галочка (по умолчанию true); false — возвращён, но до нового фокуса остаётся в «Посмотрели» */
  checked?: boolean;
};

export type WatchSection = 'queue' | 'watched';

export type WatchScreenProps = SelectionProps & {
  groupLabel: string;
  me: { letter: string; color: PersonColor };
  filter: WatchFilter;
  queue: WatchItem[];
  watched: WatchedItem[];
  queueOpen: boolean;
  watchedOpen: boolean;
  /** Сколько в очереди (по умолчанию queue.length) */
  queueCount?: number;
  /** Сколько посмотрели всего (по умолчанию watched.length) */
  watchedCount?: number;
  hasNews?: boolean;
  insets?: { top: number; bottom: number };

  onPickGroup?: () => void;
  onChangeFilter?: (filter: WatchFilter) => void;
  onOpenFilters?: () => void;
  /** Заданные фильтры; нажатие снимает фильтр */
  filterTags?: { key: string; label: string; onPress: () => void }[];
  onResetFilters?: () => void;
  /** Группа + фильтры: при смене прокрутка обеих секций сбрасывается */
  listKey?: string;
  /** Посмотрели (true) или вернуть в очередь (false) */
  onToggleWatched?: (id: ID, watched: boolean) => void;
  onOpenItem?: (id: ID) => void;
  /** Удержание фильма в очереди (быстрые действия): id и нажатая строка */
  onLongPressItem?: (id: ID, lift?: LiftTarget) => void;
  onToggleSection?: (section: WatchSection) => void;
  onAdd?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

/** Аббревиатуры, которые остаются заглавными */
const META_ABBR: ReadonlySet<string> = new Set(['КП', 'США']);

/** «ФИЛЬМ · ФАНТАСТИКА · США» → «Фильм · Фантастика · США»; данные не меняются */
function displayMeta(meta: string): string {
  return meta
    .split(' · ')
    .map((part) => {
      const text = part.replace(/[А-ЯЁ]+/gi, (word) =>
        word === word.toUpperCase() && !META_ABBR.has(word) ? word.toLowerCase() : word,
      );
      return text.replace(/(^|, )\S/g, (start) => start.toUpperCase());
    })
    .join(' · ');
}

/** Метаданные в одну строку: что не поместилось целиком, уходит в «+N» */
function ShortMeta({ text }: { text: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  const [room, setRoom] = useState(0);
  const [full, setFull] = useState(0);
  const shown = useMemo(() => {
    if (!room || !full || full <= room + 0.5) return text;
    const parts = text.split(/ · |, /);
    if (parts.length < 2) return text;
    // Средняя ширина знака из реального замера, с небольшим запасом
    const unit = (full / text.length) * 1.06;
    for (let k = parts.length - 1; k > 1; k--) {
      const short = `${parts.slice(0, k).join(' · ')} +${parts.length - k}`;
      if (short.length * unit <= room) return short;
    }
    return `${parts[0]} +${parts.length - 1}`;
  }, [text, room, full]);
  return (
    <View style={styles.metaRest} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <Text numberOfLines={1} style={[T.rowMeta, styles.metaText, { color: c.muted }]}>{shown}</Text>
      <View
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.measure}
      >
        <Text numberOfLines={1} onLayout={(e) => setFull(e.nativeEvent.layout.width)} style={[T.rowMeta, styles.metaText]}>{text}</Text>
      </View>
    </View>
  );
}

const FILTERS: ReadonlyArray<FilterTab<WatchFilter>> = [
  { key: 'all', label: 'Всё' },
  { key: 'movies', label: 'Фильмы' },
  { key: 'series', label: 'Сериалы' },
];

type SectionProps = Pick<ComponentProps<typeof SectionBox>, 'title' | 'count' | 'variant' | 'onToggle' | 'action'> & {
  open: boolean;
  children?: ReactNode;
};

/** Шапка и список; свёрнутый список скрыт, но смонтирован, его прокрутка восстанавливается */
function Section({ open, children, ...head }: SectionProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
  /** false — список скрыт или ещё не восстановлен: его события прокрутки не запоминаем */
  const live = useRef(false);
  const restore = () => scroll.current?.scrollTo({ y: y.current, animated: false });
  useLayoutEffect(() => {
    live.current = false;
    if (open) restore();
  }, [open]);
  return (
    <View style={open ? styles.open : styles.closed}>
      <SectionBox {...head} steady collapsed={!open} reserveToggle style={styles.closed} />
      <ScrollView
        ref={scroll}
        style={[styles.open, { backgroundColor: c.bg }, !open && styles.hidden]}
        bounces={false}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          if (live.current) y.current = e.nativeEvent.contentOffset.y;
        }}
        onLayout={(e) => {
          if (!open || live.current || !e.nativeEvent.layout.height) return;
          restore();
          live.current = true;
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

type QueueRowProps = {
  item: Pick<WatchItem, 'id' | 'title' | 'rating'> & { meta?: string };
  /** Справа: год или дата просмотра */
  side: string;
  checked: boolean;
  onToggleWatched?: (id: ID, watched: boolean) => void;
  onOpenItem?: (id: ID) => void;
  onLongPressItem?: (id: ID, lift?: LiftTarget) => void;
};

const QueueRow = memo(function QueueRow({ item, side, checked, onToggleWatched, onOpenItem, onLongPressItem, selected, onToggleSelect }: QueueRowProps & {
  selected?: boolean;
  onToggleSelect?: (id: ID) => void;
}) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const meta = displayMeta(item.meta ?? '');
  const selecting = selected !== undefined;
  const pick = onToggleSelect ? () => onToggleSelect(item.id) : undefined;
  const mark = onToggleWatched ? () => onToggleWatched(item.id, !checked) : undefined;
  const open = onOpenItem ? () => onOpenItem(item.id) : undefined;
  return (
    <ListRow
      title={item.title}
      titleStyle={styles.rowTitle}
      metaContent={meta || item.rating ? (
        <View style={styles.meta}>
          {item.rating ? <Text numberOfLines={1} style={[T.rowMeta, styles.metaText, styles.rating, { color: dark ? '#ffbf76' : '#985500' }]}>{`КП ${item.rating}`}</Text> : null}
          {meta ? <ShortMeta text={meta} /> : null}
        </View>
      ) : null}
      rowSize={56}
      rightInset={3}
      style={styles.row}
      checkAtEnd
      checked={selecting ? selected : checked}
      checkLabel={selecting ? 'Выбрать' : checked ? 'Вернуть в очередь' : 'Посмотрели'}
      onToggle={selecting ? pick : mark}
      onPress={selecting ? pick : open}
      onLongPress={!selecting && onLongPressItem ? (lift) => onLongPressItem(item.id, lift) : undefined}
      right={
        side ? <Text numberOfLines={1} style={[T.rowValue, styles.side, { color: c.muted }]}>{side}</Text> : null
      }
      end={selected !== undefined ? <SelectMark title={item.title} selected={selected} done={checked} onPress={pick} /> : undefined}
    />
  );
});

export const WatchScreen = memo(function WatchScreen(props: WatchScreenProps) {
  const styles = useStyles();
  const {
    groupLabel,
    me,
    filter,
    queue,
    watched,
    queueOpen,
    watchedOpen,
    queueCount = queue.length,
    watchedCount = watched.length,
    hasNews,
    insets = NO_INSETS,
    onPickGroup,
    onChangeFilter,
    onOpenFilters,
    onToggleWatched,
    onOpenItem,
    onLongPressItem,
    onToggleSection,
    onAdd,
    onOpenFeed,
    onOpenSettings,
    onNavigate,
    onRec,
  } = props;
  const { c, person, personInk } = useTheme();

  const density = useDensity();

  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
  const desktop = useDesktop();
  const actions = useMemo<TopBarAction[]>(
    () => [
      ...(desktop ? ([{ key: 'add', icon: 'plus', accessibilityLabel: 'Добавить', onPress: onAdd }] satisfies TopBarAction[]) : []),
      { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
      {
        key: 'me',
        letter: me.letter,
        fill: person(me.color),
        ink: personInk(me.color),
        accessibilityLabel: 'Настройки',
        onPress: onOpenSettings,
      },
    ],
    [desktop, onAdd, onOpenFeed, onOpenSettings, hasNews, me.letter, me.color, person, personInk],
  );

  const tags = props.filterTags ?? [];
  const selecting = !!props.selected;
  const headerAction = (count: number) =>
    selecting
      ? props.onCancelSelect ? { label: 'Отмена', onPress: props.onCancelSelect } : undefined
      : selectAction(props, count > 0);
  const empty = (text: string) => (
    <Text style={[styles.empty, { color: c.muted }]}>{tags.length ? 'По этим фильтрам ничего нет' : text}</Text>
  );
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);
  const visible = [...(queueOpen ? queue : []), ...(watchedOpen ? watched : [])];
  const allSelected = visible.length > 0 && visible.every((item) => picked.has(item.id));
  const clearSelection = () => {
    const ids = [...picked];
    if (props.onSelectMany) props.onSelectMany(ids);
    else ids.forEach((id) => props.onToggleSelect?.(id));
  };
  const toggleQueue = useCallback(() => onToggleSection?.('queue'), [onToggleSection]);
  const toggleWatched = useCallback(() => onToggleSection?.('watched'), [onToggleSection]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      {WINTER ? <Snowfall /> : null}
      <TopBar
        lead={{ kind: 'group', label: groupLabel, onPress: onPickGroup }}
        actions={actions}
        snow="buttons"
        style={[styles.abs, { top: insets.top + S.topBarTop + WIN.bar }]}
      />
      <ScreenTitle title="Смотреть" style={[styles.abs, { top: insets.top + density.titleTop + WIN.head }]} />
      <FilterTabs
        items={FILTERS}
        value={filter}
        onChange={selecting ? undefined : onChangeFilter}
        onOpenFilters={selecting ? undefined : onOpenFilters}
        filtersActive={tags.length > 0}
        style={[styles.abs, { top: insets.top + density.tabsTop + WIN.tabs }]}
      />

      <View style={[styles.abs, { top: insets.top + density.contentTop + WIN.content, bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        {tags.length ? (
          <View style={styles.tags}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tagScroll} contentContainerStyle={styles.tagList}>
              {tags.map((tag) => (
                <Pressable
                  key={tag.key}
                  accessibilityRole="button"
                  accessibilityLabel={`Убрать фильтр: ${tag.label}`}
                  disabled={selecting}
                  hitSlop={{ top: 4, bottom: 4 }}
                  onPress={tag.onPress}
                  style={[styles.tag, { backgroundColor: c.accentSoft }]}
                >
                  <Text style={[styles.tagText, { color: c.accent }]}>{tag.label}</Text>
                  <Icon name="close" size={12} color={c.accent} />
                </Pressable>
              ))}
            </ScrollView>
            {props.onResetFilters ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Сбросить" disabled={selecting} onPress={props.onResetFilters} style={styles.reset}>
                <Text style={[styles.tagText, { color: c.accent }]}>Сбросить</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <ListMotion key={props.listKey ?? filter}>
        <Section
          title="В очереди"
          count={String(queueCount)}
          open={queueOpen}
          onToggle={selecting ? undefined : toggleQueue}
          action={queueOpen ? headerAction(queue.length) : undefined}
        >
          {!queue.length ? empty('В очереди пока ничего нет') : null}
          {queue.map((item) => (
            <RowMotion key={item.id}>
              <QueueRow
                item={item}
                side={item.year}
                checked={!!item.checked}
                onToggleWatched={onToggleWatched}
                onOpenItem={onOpenItem}
                onLongPressItem={onLongPressItem}
                selected={selecting ? picked.has(item.id) : undefined}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </Section>
        <Section
          title="Посмотрели"
          variant="muted"
          count={String(watchedCount)}
          open={watchedOpen}
          onToggle={selecting ? undefined : toggleWatched}
          action={watchedOpen ? headerAction(watched.length) : undefined}
        >
          {!watched.length ? empty('Пока ничего не посмотрели') : null}
          {watched.map((w) => (
            <RowMotion key={w.id}>
              <QueueRow
                item={w}
                side={w.date}
                checked={w.checked ?? true}
                onToggleWatched={onToggleWatched}
                onOpenItem={onOpenItem}
                onLongPressItem={onLongPressItem}
                selected={selecting ? picked.has(w.id) : undefined}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </Section>
        </ListMotion>
      </View>

      {selecting ? (
        <SelectBar
          onCancel={props.onCancelSelect}
          actions={props.selectActions ?? []}
          count={picked.size}
          steady={{
            doneLabel: 'Посмотрели',
            undoLabel: 'В очередь',
            allSelected,
            onSelectAll: props.onSelectAll,
            onClear: clearSelection,
          }}
          style={desktop ? [styles.abs, { bottom: insets.bottom + S.navBottom }] : [styles.dock, { bottom: insets.bottom }]}
        />
      ) : (
        <BottomNav active="watch" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  /** Панель выбора на телефоне — от края до края */
  dock: { position: 'absolute', left: 0, right: 0 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Открытая секция забирает свободную высоту и прижимает «Посмотрели» к низу */
  open: { flex: 1, minHeight: 0 },
  closed: { flexShrink: 0 },
  hidden: { display: 'none' },
  empty: { fontSize: 14, paddingVertical: 20, textAlign: 'center' },
  row: { paddingLeft: 0 },
  rowTitle: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  meta: { flexDirection: 'row', gap: px(8) },
  metaRest: { flex: 1, minWidth: 0, overflow: 'hidden' },
  rating: { flexShrink: 0 },
  /** Невидимый замер полной строки, на раскладку не влияет */
  measure: { position: 'absolute', left: 0, top: 0, width: 1000, flexDirection: 'row', opacity: 0 },
  metaText: { fontSize: 13, lineHeight: 17 },
  side: { flexShrink: 0, fontSize: 13 },
  tags: { height: 40, flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  tagScroll: { flex: 1, minWidth: 0 },
  tagList: { alignItems: 'center', gap: px(6) },
  tag: { height: 32, borderRadius: 8, paddingHorizontal: px(10), flexDirection: 'row', alignItems: 'center', gap: px(6) },
  tagText: { fontSize: 13 },
  reset: { height: 40, justifyContent: 'center', paddingLeft: px(4) },
}));
