/**
 * «Хочу» — вишлисты людей из групп. Чисто презентационный экран: данные и состояние секций
 * приходят пропсами, действия уходят колбэками. Секция «В списке» прижата к верху,
 * «Подарено» — к низу над навигацией. Длинный список прокручивается
 * внутри своей рамки, шапка секции остаётся на месте.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { Icon } from '@/ui/Icon';
import { SelectMark } from '@/ui/SelectBar';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  DoneRow,
  ListRow,
  fonts,
  ListMotion,
  RowMotion,
  SectionBox,
  SelectBar,
  Tabs,
  ScreenTitle,
  TopBar,
  size as S,
  space,
  useTheme,
  type LiftTarget,
  type NavTab,
  type TabItem,
  type TopBarAction,
  useDesktop,
  Snowfall,
  WIN,
  WINTER,
} from '@/ui';
import { selectAction, type SelectionProps } from './lists/selection';

export type WishPerson = {
  id: ID;
  /** Подпись вкладки — «Я» или имя участника */
  label: string;
  color: PersonColor;
};

export type WishRow = {
  id: ID;
  title: string;
  /** Подпись под названием: заметка и домен ссылки, «SONY WH-1000XM5 · OZON.RU» */
  note: string;
  link?: string | null;
  /** Цвет владельца — полоса слева */
  ownerColor: PersonColor;
  /** Уже получена владельцем, но до открытия «Подарено» остаётся на месте */
  checked?: boolean;
  /** Подпись действия: «Уже у меня», «Я подарю», «Отменить» */
  action?: string;
  /** Безопасные ссылки, не больше трёх */
  links?: string[];
  /** Своя запись: галочка; чужая (false): шеврон */
  own?: boolean;
};

export type GiftedRow = {
  /** Вернуть в список можно только свою */
  own?: boolean;
  /** Подпись действия для галочки */
  action?: string;
  id: ID;
  title: string;
  /** Подпись дарителя после получения */
  from: string;
  /** Галочка своей (по умолчанию true); false — возвращена, но до сворачивания остаётся в «Подарено» */
  checked?: boolean;
};

export type WishSection = 'wishes' | 'gifted';

/** Вкладка «ВСЕ» */
export const ALL_PEOPLE = 'all';


export type WishesScreenProps = SelectionProps & {
  /** «ВИШЛИСТЫ · 4 ЧЕЛОВЕКА» */
  caption: string;
  /** Кнопка профиля: буква и свой цвет */
  me: { letter: string; color: PersonColor };
  /** Вкладки людей (без «ВСЕ» — она добавляется первой) */
  people: WishPerson[];
  /** id выбранного человека или ALL_PEOPLE */
  selectedPersonId: ID;
  wishes: WishRow[];
  gifted: GiftedRow[];
  wishesOpen: boolean;
  giftedOpen: boolean;
  /** Сколько ещё не получено (по умолчанию wishes.length) */
  wishesCount?: number;
  /** Сколько получено всего (по умолчанию gifted.length) */
  giftedCount?: number;
  hasNews?: boolean;
  /** Отступы safe area (на телефоне — useSafeAreaInsets) */
  insets?: { top: number; bottom: number };

  onSelectPerson?: (id: ID) => void;
  /** Отметить подарено (gifted = true) или вернуть в список (false) */
  onToggleGift?: (id: ID, gifted: boolean) => void;
  onOpenLink?: (wish: WishRow) => void;
  onOpenWish?: (id: ID) => void;
  /** Удержание хотелки (быстрые действия): id и нажатая строка */
  onLongPressWish?: (id: ID, lift?: LiftTarget) => void;
  onToggleSection?: (section: WishSection) => void;
  onAdd?: () => void;
  groupLabel?: string;
  onPickGroup?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

/** Невидимо, но место занято; на web visibility убирает и из обхода Tab */
const HIDDEN: ViewStyle = Platform.OS === 'web' ? ({ visibility: 'hidden' } as unknown as ViewStyle) : { opacity: 0 };

type WishItemProps = {
  /** Имя владельца — только на вкладке «Все» */
  owner?: string;
  wish: WishRow;
  onToggleGift?: (id: ID, gifted: boolean) => void;
  onOpenLink?: (wish: WishRow) => void;
  onOpenWish?: (id: ID) => void;
  onLongPressWish?: (id: ID, lift?: LiftTarget) => void;
};

const WishItem = memo(function WishItem({ wish, owner, onToggleGift, onOpenLink, onOpenWish, onLongPressWish, selected, canSelect, onToggleSelect }: WishItemProps & {
  selected?: boolean;
  canSelect?: boolean;
  onToggleSelect?: (id: ID) => void;
}) {
  const styles = useStyles();
  const { c, person } = useTheme();
  const selecting = selected !== undefined;
  const links = wish.links?.length ?? 0;
  const steady = {
    rowSize: 56,
    // Гасит marginRight: -3 у галочки и шеврона: иначе фокус прокручивает список вбок
    rightInset: 3,
    titleStyle: styles.title,
    label: [wish.title, owner, wish.note].filter(Boolean).join(', '),
    metaContent: owner || wish.note ? (
      <View style={styles.metaRow}>
        {owner ? <Text numberOfLines={1} style={[styles.meta, styles.owner, { color: person(wish.ownerColor) }]}>{owner}</Text> : null}
        {wish.note ? <Text numberOfLines={1} style={[styles.meta, styles.note, { color: c.muted }]}>{owner ? `· ${wish.note}` : wish.note}</Text> : null}
      </View>
    ) : undefined,
    end: wish.own === false ? <View style={styles.end}><Icon name="chevronRight" size={20} color={c.muted} /></View> : undefined,
  };
  // При выборе кнопки не видны и не нажимаются, но место держат: текст не перестраивается
  const right = (
    <View
      style={[styles.right, selecting && HIDDEN]}
      pointerEvents={selecting ? 'none' : 'auto'}
      aria-hidden={selecting}
      accessibilityElementsHidden={selecting}
      importantForAccessibility={selecting ? 'no-hide-descendants' : 'auto'}
    >
      {links ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={links > 1 ? `Выбрать ссылку, всего ${links}` : 'Открыть ссылку'}
          onPress={onOpenLink && !selecting ? () => onOpenLink(wish) : undefined}
          style={styles.link}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
            <Path
              d="M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"
              stroke={c.accent}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text style={[styles.meta, { color: c.accent }]}>{links}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  if (selected !== undefined) {
    const mine = wish.own !== false && !!canSelect;
    const toggle = mine && onToggleSelect ? () => onToggleSelect(wish.id) : undefined;
    return (
      <ListRow
        title={wish.title}
        {...steady}
        checkAtEnd
        end={wish.own === false ? steady.end : <SelectMark title={wish.title} selected={selected} done={!!wish.checked} onPress={toggle} />}
        checked={selected}
        checkLabel="Выбрать"
        onToggle={toggle}
        onPress={toggle}
        right={right}
        style={[styles.row, !mine && styles.off]}
      />
    );
  }
  return (
    <ListRow
      title={wish.title}
      {...steady}
      checkAtEnd
      checked={wish.own !== false && !!wish.checked}
      checkLabel={wish.action ?? (wish.checked ? 'Вернуть в список' : 'Подарено')}
      onToggle={onToggleGift ? () => onToggleGift(wish.id, !wish.checked) : undefined}
      onPress={onOpenWish ? () => onOpenWish(wish.id) : undefined}
      onLongPress={onLongPressWish ? (lift) => onLongPressWish(wish.id, lift) : undefined}
      right={right}
      style={styles.row}
    />
  );
});

export const WishesScreen = memo(function WishesScreen(props: WishesScreenProps) {
  const styles = useStyles();
  const {
    me,
    people,
    selectedPersonId,
    wishes,
    gifted,
    wishesOpen,
    giftedOpen,
    wishesCount = wishes.length,
    giftedCount = gifted.length,
    hasNews,
    insets = NO_INSETS,
    onSelectPerson,
    onToggleGift,
    onOpenLink,
    onOpenWish,
    onLongPressWish,
    onToggleSection,
    onAdd,
    onOpenFeed,
    onOpenSettings,
    onNavigate,
    onRec,
  } = props;
  const { c, person, personInk } = useTheme();

  // «＋» на телефоне — в нижней навигации перед микрофоном; на компьютере нижней навигации нет, он остаётся в шапке
  const density = useDensity();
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

  const tabs = useMemo<TabItem<ID>[]>(
    () => [{ key: ALL_PEOPLE, label: 'Все' }, ...people.map((p) => ({ key: p.id, label: p.label, dot: person(p.color) }))],
    [people, person],
  );

  const names = useMemo(() => new Map(people.map(p => [p.id, p.label])), [people]);
  const selecting = !!props.selected;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);
  const pickSet = useMemo(() => (props.pickable ? new Set(props.pickable) : null), [props.pickable]);
  const canPick = useCallback((id: ID) => !pickSet || pickSet.has(id), [pickSet]);
  const available = [...(wishesOpen ? wishes : []), ...(giftedOpen ? gifted : [])].filter((w) => w.own !== false && canPick(w.id));
  const allSelected = available.length > 0 && available.every((w) => picked.has(w.id));
  const clearSelection = () => {
    const ids = [...picked];
    if (props.onSelectMany) props.onSelectMany(ids);
    else ids.forEach((id) => props.onToggleSelect?.(id));
  };
  const headerAction = selecting
    ? props.onCancelSelect ? { label: 'Отмена', onPress: props.onCancelSelect } : undefined
    : selectAction(props, available.length > 0);
  const toggleWishes = useCallback(() => onToggleSection?.('wishes'), [onToggleSection]);
  const toggleGifted = useCallback(() => onToggleSection?.('gifted'), [onToggleSection]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      {WINTER ? <Snowfall /> : null}
      <TopBar lead={desktop?{ kind: 'title', text: 'Хочу' }:{ kind: 'group',label: props.groupLabel || 'Личное',onPress:props.onPickGroup }} actions={actions} snow="buttons" style={[styles.top, { top: insets.top + S.topBarTop + WIN.bar }]} />
      {!desktop && <ScreenTitle title="Хочу" style={[styles.top, { top: insets.top + density.titleTop + WIN.head }]} />}
      <Tabs items={tabs} value={selectedPersonId} onChange={onSelectPerson} style={[styles.tabs, { top: insets.top + (desktop?S.tabsTopCompact+WIN.tabsCompact:density.tabsTop+WIN.tabs) }]} />

      <View style={[styles.content, { top: insets.top + (desktop?S.contentTopCompact+WIN.contentCompact:density.contentTop+WIN.content), bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        {/* Другой человек — новый список целиком, без анимации строк */}
        <ListMotion key={selectedPersonId}>
        <SectionBox
          title="В списке"
          count={String(wishesCount)}
          collapsed={!wishesOpen}
          onToggle={selecting ? undefined : toggleWishes}
          action={wishesOpen ? headerAction : undefined}
          steady
          reserveToggle
          scrollable

        >
          {!wishes.length ? <Text style={{ color: c.muted, paddingVertical: 20, textAlign: 'center' }}>Здесь появятся желания</Text> : null}
          {wishes.map((w) => (
            <RowMotion key={w.id}>
              <WishItem
                wish={w}
                owner={selectedPersonId === ALL_PEOPLE ? names.get(w.id.split('/')[0] ?? '') : undefined}
                onToggleGift={onToggleGift}
                onOpenLink={onOpenLink}
                onOpenWish={onOpenWish}
                onLongPressWish={onLongPressWish}
                selected={selecting ? picked.has(w.id) : undefined}
                canSelect={canPick(w.id)}
                onToggleSelect={props.onToggleSelect}
              />
            </RowMotion>
          ))}
        </SectionBox>
        <View style={styles.spacer} />
        <SectionBox
          title="Подарено"
          variant="muted"
          count={String(giftedCount)}
          collapsed={!giftedOpen}
          // Когда «Отмена» стоит в этой шапке, секцию не сворачиваем: иначе из выбора не выйти
          onToggle={selecting && !wishesOpen ? undefined : toggleGifted}
          action={!wishesOpen && giftedOpen ? headerAction : undefined}
          steady
          reserveToggle
          scrollable
          style={styles.gifted}
        >
          {gifted.map((g) => (
            <RowMotion key={g.id}>
              {g.own === false ? (
                // Чужая: только просмотр — шеврон вместо галочки, в выборе не участвует
                <ListRow
                  title={g.title}
                  rowSize={56}
                  rightInset={3}
                  titleStyle={styles.title}
                  label={[g.title, g.from].filter(Boolean).join(', ')}
                  metaContent={g.from ? <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{g.from}</Text> : undefined}
                  end={<View style={styles.end}><Icon name="chevronRight" size={20} color={c.muted} /></View>}
                  checkAtEnd
                  checked={false}
                  checkLabel={g.action ?? 'Уже получено'}
                  onPress={!selecting && onOpenWish ? () => onOpenWish(g.id) : undefined}
                  onLongPress={!selecting && onLongPressWish ? () => onLongPressWish(g.id) : undefined}
                  style={[styles.row, selecting && styles.off]}
                />
              ) : selecting ? (
                <ListRow
                  title={g.title}
                  rowSize={56}
                  rightInset={3}
                  titleStyle={styles.title}
                  label={[g.title, g.from].filter(Boolean).join(', ')}
                  metaContent={g.from ? <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{g.from}</Text> : undefined}
                  end={
                    <SelectMark
                      title={g.title}
                      selected={picked.has(g.id)}
                      done={g.checked ?? true}
                      onPress={canPick(g.id) && props.onToggleSelect ? () => props.onToggleSelect?.(g.id) : undefined}
                    />
                  }
                  checkAtEnd
                  checked={picked.has(g.id)}
                  checkLabel="Выбрать"
                  onToggle={canPick(g.id) && props.onToggleSelect ? () => props.onToggleSelect?.(g.id) : undefined}
                  onPress={canPick(g.id) && props.onToggleSelect ? () => props.onToggleSelect?.(g.id) : undefined}
                  style={[styles.row, !canPick(g.id) && styles.off]}
                />
              ) : (
              <DoneRow
                title={g.title}
                meta={g.from}
                checked={g.checked ?? true}
                onPress={() => onOpenWish?.(g.id)}
                onLongPress={onLongPressWish ? () => onLongPressWish(g.id) : undefined}
                checkLabel={g.action ?? (g.checked === false ? 'Подарено' : 'Вернуть в список')}
                onToggle={onToggleGift ? () => onToggleGift(g.id, g.checked === false) : undefined}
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
          count={picked.size}
          steady={{
            doneLabel: 'Уже у меня',
            undoLabel: 'В «Хочу»',
            allLabel: 'Выбрать все свои',
            allSelected,
            onSelectAll: props.onSelectAll,
            onClear: clearSelection,
          }}
          style={desktop ? [styles.nav, { bottom: insets.bottom + S.navBottom }] : [styles.dock, { bottom: insets.bottom }]}
        />
      ) : (
        <BottomNav active="wishes" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.nav, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  screen: { flex: 1 },
  top: { position: 'absolute', left: px(space.side), right: px(space.side) },
  tabs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  content: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Не меньше 10px между секциями, когда «Хочу» длинный */
  /** Зимой над «Подарено» стоит снеговик в сугробе */
  spacer: { flexGrow: 1, flexShrink: 0, minHeight: 12 },
  /** «Подарено» не выше ~5 строк, дальше прокрутка */
  gifted: { flexShrink: 0, maxHeight: '45%' },
  nav: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Панель выбора на телефоне — от края до края */
  dock: { position: 'absolute', left: 0, right: 0 },
  off: { opacity: 0.4 },
  right: { flexDirection: 'row', alignItems: 'center' },
  /** Текст начинается у левого края разделителя */
  row: { paddingLeft: 0 },
  title: { fontFamily: fonts.sans400, fontWeight: '400', fontSize: 16, lineHeight: 22 },
  meta: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  owner: { flexShrink: 0, maxWidth: '50%' },
  note: { flex: 1, minWidth: 0 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, minWidth: hit(S.rowAction), height: hit(S.row) },
  /** Та же зона, что у галочки */
  end: { width: hit(S.rowAction), marginRight: -3, alignItems: 'center', justifyContent: 'center' },
}));
