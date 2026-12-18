/**
 * «Смотреть» (C-Watch): очередь фильмов и сериалов. Раскладка как у «Хочу»: «В очереди» прижата
 * к верху (top 150), «Посмотрели» — к низу (bottom 98). Обе секции сворачиваются по шапке,
 * длинный список прокручивается внутри рамки. Галочка в строке — быстрая отметка «посмотрели».
 */
import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
  pad2,
  size as S,
  space,
  type as T,
  useTheme,
  type LiftTarget,
  type NavTab,
  type TopBarAction,
  useDesktop,
  Snowfall,
  SunkSprite,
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
  /** Кто добавил — полоса слева */
  addedByColor: PersonColor;
};

export type WatchedItem = {
  id: ID;
  title: string;
  /** «28 СЕН» */
  date: string;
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
  onLongPressItem?: (id: ID, lift: LiftTarget) => void;
  onToggleSection?: (section: WatchSection) => void;
  onAdd?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
const FILTERS: ReadonlyArray<FilterTab<WatchFilter>> = [
  { key: 'all', label: 'ВСЁ' },
  { key: 'movies', label: 'ФИЛЬМЫ', flex: 1.4 },
  { key: 'series', label: 'СЕРИАЛЫ', flex: 1.4 },
];

type QueueRowProps = {
  item: WatchItem;
  onToggleWatched?: (id: ID, watched: boolean) => void;
  onOpenItem?: (id: ID) => void;
  onLongPressItem?: (id: ID, lift: LiftTarget) => void;
};

const QueueRow = memo(function QueueRow({ item, onToggleWatched, onOpenItem, onLongPressItem, selected, onToggleSelect }: QueueRowProps & {
  selected?: boolean;
  onToggleSelect?: (id: ID) => void;
}) {
  const { c, person } = useTheme();
  if (selected !== undefined) {
    const toggle = onToggleSelect ? () => onToggleSelect(item.id) : undefined;
    return (
      <ListRow
        title={item.title}
        meta={item.meta}
        strip={person(item.addedByColor)}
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
      meta={item.meta}
      strip={person(item.addedByColor)}
      checkLabel="Посмотрели"
      onToggle={onToggleWatched ? () => onToggleWatched(item.id, true) : undefined}
      onPress={onOpenItem ? () => onOpenItem(item.id) : undefined}
      onLongPress={onLongPressItem ? (lift) => onLongPressItem(item.id, lift) : undefined}
      right={<Text style={[T.rowValue, { color: c.text }]}>{item.year}</Text>}
    />
  );
});

export const WatchScreen = memo(function WatchScreen(props: WatchScreenProps) {
  const {
    groupLabel,
    me,
    filter,
    queue,
    watched,
    queueOpen,
    watchedOpen,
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
      <ScreenTitle title="Смотреть" style={[styles.abs, { top: insets.top + S.titleTop + WIN.head }]} />
      <FilterTabs
        items={FILTERS}
        value={filter}
        onChange={onChangeFilter}
        onOpenFilters={onOpenFilters}
        snow={WINTER}
        style={[styles.abs, { top: insets.top + S.tabsTop + WIN.tabs }]}
      />

      <View style={[styles.abs, { top: insets.top + S.contentTop + WIN.content, bottom: insets.bottom + S.contentBottom + WIN.bottom }]}>
        <ListMotion key={filter}>
        <SectionBox
          title="В ОЧЕРЕДИ"
          count={pad2(queue.length)}
          collapsed={!queueOpen && !selecting}
          onToggle={selecting ? undefined : toggleQueue}
          action={selectAction(props, queue.length > 0)}
          scrollable
          snow={WINTER ? 19 : undefined}
        >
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
          title="ПОСМОТРЕЛИ"
          variant="muted"
          count={pad2(watchedCount)}
          collapsed={!watchedOpen}
          onToggle={toggleWatched}
          scrollable
          snow={WINTER ? 7 : undefined}
          decor={WINTER ? <WatchScene /> : null}
          style={styles.watched}
        >
          {watched.map((w) => (
            <RowMotion key={w.id}>
              {selecting ? (
                <ListRow
                  title={w.title}
                  meta={w.date}
                  checked={picked.has(w.id)}
                  checkLabel="Выбрать"
                  onToggle={props.onToggleSelect ? () => props.onToggleSelect!(w.id) : undefined}
                  onPress={props.onToggleSelect ? () => props.onToggleSelect!(w.id) : undefined}
                />
              ) : (
              <DoneRow
                title={w.title}
                meta={w.date}
                checkLabel="Вернуть в очередь"
                onToggle={onToggleWatched ? () => onToggleWatched(w.id, false) : undefined}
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

/** Зимняя сцена на сугробе «Посмотрели»: две ёлки и снеговик (как в макете) */
const WatchScene = () => (
  <>
    <SunkSprite kind="tree" cell={2.4} frac={0.18} lip={3} seed={67} side="left" x={75} />
    <SunkSprite kind="man" cell={2} frac={0.25} lip={3} seed={68} side="left" x={152} />
    <SunkSprite kind="tree" cell={1.8} frac={0.18} lip={3} seed={69} side="right" x={77} />
  </>
);

const styles = StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: space.side, right: space.side },
  /** Зимой над «Посмотрели» — ёлки и снеговик в сугробе */
  spacer: { flexGrow: 1, minHeight: WINTER ? 70 : 10 },
  /** «Посмотрели» не выше ~5 строк, дальше прокрутка */
  watched: { flexShrink: 0, maxHeight: S.border * 2 + S.sectionHeader + S.doneRow * 5 },
});
