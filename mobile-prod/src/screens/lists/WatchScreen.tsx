/**
 * «Смотреть» (C-Watch): очередь фильмов и сериалов. Раскладка как у «Хочу»: «В очереди» прижата
 * к верху (top 150), «Посмотрели» — к низу (bottom 98). Обе секции сворачиваются по шапке,
 * длинный список прокручивается внутри рамки. Галочка в строке — быстрая отметка «посмотрели».
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  DoneRow,
  ListMotion,
  ListRow,
  RowMotion,
  ScreenTitle,
  SectionBox,
  SelectBar,
  TopBar,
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
  /** «ФИЛЬМ · ФАНТАСТИКА · ЗАРУБЕЖНОЕ» */
  meta: string;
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
  /** «28 СЕН» */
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

/** Минимальный зазор между секциями */
const SECTION_GAP = 12;
/** Высота «Посмотрели» с одной строкой и с пятью; дальше прокрутка */
const WATCHED_MIN = S.border * 2 + S.sectionHeader + S.doneRow;
const WATCHED_MAX = S.border * 2 + S.sectionHeader + S.doneRow * 5;
/** Доля высоты для «Посмотрели», когда очередь открыта: остальное достаётся очереди */
const WATCHED_SHARE = 0.45;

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
      return text.charAt(0).toUpperCase() + text.slice(1);
    })
    .join(' · ');
}

const FILTERS: ReadonlyArray<FilterTab<WatchFilter>> = [
  { key: 'all', label: 'Всё' },
  { key: 'movies', label: 'Фильмы', flex: 1.4 },
  { key: 'series', label: 'Сериалы', flex: 1.4 },
];

type QueueRowProps = {
  item: WatchItem;
  onToggleWatched?: (id: ID, watched: boolean) => void;
  onOpenItem?: (id: ID) => void;
  onLongPressItem?: (id: ID, lift?: LiftTarget) => void;
};

const QueueRow = memo(function QueueRow({ item, onToggleWatched, onOpenItem, onLongPressItem, selected, onToggleSelect }: QueueRowProps & {
  selected?: boolean;
  onToggleSelect?: (id: ID) => void;
}) {
  const { c } = useTheme();
  const meta = displayMeta(item.meta);
  if (selected !== undefined) {
    const toggle = onToggleSelect ? () => onToggleSelect(item.id) : undefined;
    return (
      <ListRow
        title={item.title}
        meta={meta}
        checkAtEnd
        checked={selected}
        checkLabel="Выбрать"
        onToggle={toggle}
        onPress={toggle}
        right={<Text style={[T.rowValue, { color: c.text }]}>{item.year}</Text>}
      />
    );
  }
  return (
    <ListRow
      title={item.title}
      meta={meta}
      checkAtEnd
      checked={!!item.checked}
      checkLabel={item.checked ? 'Вернуть в очередь' : 'Посмотрели'}
      onToggle={onToggleWatched ? () => onToggleWatched(item.id, !item.checked) : undefined}
      onPress={onOpenItem ? () => onOpenItem(item.id) : undefined}
      onLongPress={onLongPressItem ? (lift) => onLongPressItem(item.id, lift) : undefined}
      right={<Text style={[T.rowValue, { color: c.text }]}>{item.year}</Text>}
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

  // На низких экранах «Посмотрели» уступает место открытой очереди
  const density = useDensity();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const contentHeight =
    windowHeight - insets.top - density.contentTop - WIN.content - insets.bottom - density.bottom - WIN.bottom;
  const watchedMaxHeight = queueOpen
    ? Math.min(WATCHED_MAX, Math.max(WATCHED_MIN, Math.floor((contentHeight - SECTION_GAP) * WATCHED_SHARE)))
    : WATCHED_MAX;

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

  // Списки приходят уже отфильтрованными — точное число известно только для активного фильтра
  const found = queueCount + watchedCount;
  const narrow = windowWidth < 360;
  const filterItems = useMemo(
    () =>
      FILTERS.map((f): FilterTab<WatchFilter> =>
        f.key === filter
          ? { ...f, label: `${f.label}\u00A0${narrow && found > 99 ? '99+' : found}`, flex: (f.flex ?? 1) + (narrow ? 0.5 : 0) }
          : f,
      ),
    [filter, found, narrow],
  );

  const selecting = !!props.selected;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);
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
        items={filterItems}
        value={filter}
        onChange={onChangeFilter}
        onOpenFilters={onOpenFilters}

        style={[styles.abs, { top: insets.top + density.tabsTop + WIN.tabs }]}
      />

      <View style={[styles.abs, { top: insets.top + density.contentTop + WIN.content, bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        <ListMotion key={filter}>
        <SectionBox
          title="В очереди"
          titleSize={16}
          count={String(queueCount)}
          collapsed={!queueOpen}
          onToggle={selecting ? undefined : toggleQueue}
          action={selectAction(props, queue.length > 0 || (watchedOpen && watched.length > 0))}
          scrollable

        >
          {!queue.length ? <Text style={{ color: c.muted, fontSize: 14, paddingVertical: 20, textAlign: 'center' }}>В очереди пока ничего нет</Text> : null}
          {queue.map((item) => (
            <RowMotion key={item.id}>
              <QueueRow
                item={item}
                onToggleWatched={onToggleWatched}
                onOpenItem={onOpenItem}
                onLongPressItem={onLongPressItem}
                selected={selecting ? picked.has(item.id) : undefined}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </SectionBox>
        <View style={styles.spacer} />
        <SectionBox
          title="Посмотрели"
          titleSize={16}
          variant="muted"
          count={String(watchedCount)}
          collapsed={!watchedOpen}
          onToggle={toggleWatched}
          scrollable
          style={{ flexShrink: 0, maxHeight: watchedMaxHeight }}
        >
          {watched.map((w) => (
            <RowMotion key={w.id}>
              {selecting ? (
                <DoneRow
                  title={w.title}
                  meta={w.date}
                  checked={picked.has(w.id)}
                  checkLabel="Выбрать"
                  onToggle={props.onToggleSelect ? () => props.onToggleSelect!(w.id) : undefined}
                />
              ) : (
              <DoneRow
                title={w.title}
                meta={w.date}
                checked={w.checked ?? true}
                onPress={() => onOpenItem?.(w.id)}
                onLongPress={onLongPressItem ? () => onLongPressItem(w.id) : undefined}
                checkLabel={w.checked === false ? 'Посмотрели' : 'Вернуть в очередь'}
                onToggle={onToggleWatched ? () => onToggleWatched(w.id, w.checked === false) : undefined}
              />
              )}
            </RowMotion>
          ))}
        </SectionBox>
        </ListMotion>
      </View>

      {selecting ? (
        <SelectBar
          onCancel={props.onCancelSelect}
          actions={props.selectActions ?? []}
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="watch" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Забирает свободную высоту и прижимает «Посмотрели» к низу; зимой здесь ёлки и снеговик в сугробе */
  spacer: { flexGrow: 1, flexShrink: 0, minHeight: SECTION_GAP },
}));
