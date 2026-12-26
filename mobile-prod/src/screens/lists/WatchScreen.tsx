/**
 * «Смотреть» (C-Watch): очередь фильмов и сериалов. Открыта одна секция, она занимает
 * всё место; свёрнутая «Посмотрели» прижата к низу. Прокрутка у каждой секции своя. Галочка в строке — быстрая отметка «посмотрели».
 */
import { personTile } from '@/ui/useTheme';
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SteadySection } from '@/ui/SectionBox';
import { SelectMark } from '@/ui/SelectBar';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  Icon,
  ListMotion,
  ListRow,
  RowMotion,
  SunkSprite,
  fonts,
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
import { spacing, controlSize, radius } from '@/ui/tokens';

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
  /** Цвет того, кто добавил — полоса слева */
  addedByColor: PersonColor;
  /** Уже посмотрели, но до нового фокуса остаётся в очереди */
  checked?: boolean;
};

export type WatchedItem = {
  id: ID;
  title: string;
  meta?: string;
  rating?: string;
  addedByColor?: PersonColor;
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
      <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>{shown}</Text>
      <View
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.measure}
      >
        <Text numberOfLines={1} onLayout={(e) => setFull(e.nativeEvent.layout.width)} style={T.rowMeta}>{text}</Text>
      </View>
    </View>
  );
}

const FILTERS: ReadonlyArray<FilterTab<WatchFilter>> = [
  { key: 'all', label: 'Всё' },
  { key: 'movies', label: 'Фильмы' },
  { key: 'series', label: 'Сериалы' },
];

type QueueRowProps = {
  item: Pick<WatchItem, 'id' | 'title' | 'rating'> & { meta?: string; addedByColor?: PersonColor };
  /** Справа: год или дата просмотра */
  side: string;
  checked: boolean;
  onToggleWatched?: (id: ID, watched: boolean) => void;
  onOpenItem?: (id: ID) => void;
  onLongPressItem?: (id: ID, lift?: LiftTarget) => void;
};

const QueueRow = memo(function QueueRow({ item, side, checked, onToggleWatched, onOpenItem, onLongPressItem, selected, order, onToggleSelect }: QueueRowProps & {
  selected?: boolean;
  /** Номер в порядке выбора, с 1 */
  order?: number;
  onToggleSelect?: (id: ID) => void;
}) {
  const styles = useStyles();
  const { c, person } = useTheme();
  const meta = displayMeta(item.meta ?? '');
  const selecting = selected !== undefined;
  const pick = onToggleSelect ? () => onToggleSelect(item.id) : undefined;
  const mark = onToggleWatched ? () => onToggleWatched(item.id, !checked) : undefined;
  const open = onOpenItem ? () => onOpenItem(item.id) : undefined;
  return (
    <ListRow
      title={item.title}
      metaContent={meta || item.rating ? (
        <View style={styles.meta}>
          {item.rating ? <Text numberOfLines={1} style={[T.rowMeta, styles.rating, { color: c.text }]}>{`КП ${item.rating}`}</Text> : null}
          {meta ? <ShortMeta text={meta} /> : null}
        </View>
      ) : null}
      strip={item.addedByColor ? person(item.addedByColor) : undefined}
      checked={selecting ? selected : checked}
      checkLabel={selecting ? 'Выбрать' : checked ? 'Вернуть в очередь' : 'Посмотрели'}
      onToggle={selecting ? pick : mark}
      onPress={selecting ? pick : open}
      onLongPress={!selecting && onLongPressItem ? (lift) => onLongPressItem(item.id, lift) : undefined}
      right={
        side ? <Text numberOfLines={1} style={[T.rowValue, styles.side, { color: checked ? c.muted : c.text }]}>{side}</Text> : null
      }
      end={selected !== undefined ? <SelectMark title={item.title} selected={selected} order={order} done={checked} onPress={pick} /> : undefined}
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
  const theme = useTheme();
  const { c } = theme;
  const avatar = useMemo(() => personTile(me.color, theme), [me.color, theme]);

  const density = useDensity();
  const { width } = useWindowDimensions();

  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
  const desktop = useDesktop();
  const actions = useMemo<TopBarAction[]>(
    () => [
      ...(desktop ? ([{ key: 'add', icon: 'plus', accessibilityLabel: 'Добавить', onPress: onAdd }] satisfies TopBarAction[]) : []),
      { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
      {
        key: 'me',
        letter: me.letter,
        fill: avatar.color,
        ink: avatar.ink,
        accessibilityLabel: 'Настройки',
        onPress: onOpenSettings,
      },
    ],
    [desktop, onAdd, onOpenFeed, onOpenSettings, hasNews, me.letter, avatar],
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
  const picked = useMemo(() => new Map<ID, number>((props.selected ?? []).map((id, i) => [id, i + 1])), [props.selected]);
  const visible = [...(queueOpen ? queue : []), ...(watchedOpen ? watched : [])];
  const allSelected = visible.length > 0 && visible.every((item) => picked.has(item.id));
  const clearSelection = () => {
    const ids = [...picked.keys()];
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
        snow="full"
        style={[styles.abs, { top: insets.top + S.topBarTop + WIN.bar }]}
      />
      <FilterTabs
        items={FILTERS}
        value={filter}
        onChange={selecting ? undefined : onChangeFilter}
        onOpenFilters={selecting ? undefined : onOpenFilters}
        filtersActive={tags.length > 0}
        snow={WINTER}
        style={[styles.abs, { top: insets.top + density.listTabs + WIN.tabs }]}
      />

      <View style={[styles.abs, { top: insets.top + density.listTop + WIN.content, bottom: insets.bottom + density.bottom + WIN.bottom }]}>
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
                  style={[styles.tag, { borderColor: c.border, backgroundColor: c.panel }]}
                >
                  <Text style={[styles.tagText, { color: c.text }]}>{tag.label}</Text>
                  <Icon name="close" size={12} color={c.text} />
                </Pressable>
              ))}
            </ScrollView>
            {props.onResetFilters ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Сбросить" disabled={selecting} onPress={props.onResetFilters} style={styles.reset}>
                <Text style={[styles.tagText, { color: c.text }]}>Сбросить</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <ListMotion key={props.listKey ?? filter}>
        <SteadySection
          title="В очереди"
          snow={WINTER ? 19 : undefined}
          count={String(queueCount)}
          open={queueOpen}
          onToggle={selecting ? undefined : toggleQueue}
          action={queueOpen ? headerAction(queue.length) : undefined}
        >
          {!queue.length ? empty('Очередь пуста') : null}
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
                order={picked.get(item.id)}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </SteadySection>
        <View style={styles.spacer} />
        <SteadySection
          title="Посмотрели"
          snow={WINTER ? 7 : undefined}
          decor={WINTER && !selecting ? <WatchScene narrow={width < 360} /> : null}
          variant="muted"
          count={String(watchedCount)}
          open={watchedOpen}
          onToggle={selecting ? undefined : toggleWatched}
          action={watchedOpen ? headerAction(watched.length) : undefined}
        >
          {!watched.length ? empty('Ничего нет') : null}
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
                order={picked.get(w.id)}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </SteadySection>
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
            history: watchedOpen && !queueOpen,
            allSelected,
            onSelectAll: props.onSelectAll,
            onClear: clearSelection,
          }}
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="watch" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

/** Зимняя сцена на сугробе «Посмотрели»: две ёлки и снеговик */
const WatchScene = ({ narrow }: { narrow: boolean }) => (
  <>
    <SunkSprite kind="tree" cell={2.4} frac={0.18} lip={3} seed={67} side="left" x={75} />
    <SunkSprite kind="man" cell={2} frac={0.25} lip={3} seed={68} side="left" x={152} />
    {narrow ? null : <SunkSprite kind="tree" cell={1.8} frac={0.18} lip={3} seed={69} side="right" x={77} />}
  </>
);

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  empty: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 18, padding: px(spacing[12]) },
  /** Зимой над «Посмотрели» — ёлки и снеговик в сугробе */
  spacer: { flexGrow: 1, minHeight: WINTER ? 70 : 10 },
  meta: { flexDirection: 'row', gap: px(spacing[8]) },
  metaRest: { flex: 1, minWidth: 0, overflow: 'hidden' },
  rating: { flexShrink: 0 },
  /** Невидимый замер полной строки, на раскладку не влияет */
  measure: { position: 'absolute', left: 0, top: 0, width: 1000, flexDirection: 'row', opacity: 0 },
  side: { flexShrink: 0 },
  tags: { height: controlSize[40], flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  tagScroll: { flex: 1, minWidth: 0 },
  tagList: { alignItems: 'center', gap: px(spacing[6]) },
  tag: { height: controlSize[32], borderRadius: radius.compact, borderWidth: S.border, paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  tagText: { fontFamily: fonts.mono500, fontSize: 10, letterSpacing: 0.4 },
  reset: { height: controlSize[40], justifyContent: 'center', paddingLeft: px(spacing[4]) },
}));
