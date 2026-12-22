/**
 * «Хочу» — вишлисты людей из групп. Чисто презентационный экран: данные и состояние секций
 * приходят пропсами, действия уходят колбэками. Раскладка как в C-Wishes: «Хочу» прижата к верху
 * (top 150), «Подарено» — к низу (bottom 98, над навигацией). Длинный список прокручивается
 * внутри своей рамки, шапка секции остаётся на месте.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  DoneRow,
  ListRow,
  RowLinkButton,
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
  /** Подпись вкладки: «Я», «КАРИНА» */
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
  /** Уже подарена/получена, но до нового фокуса остаётся в «Хочу» */
  checked?: boolean;
  /** Подпись действия: «Уже у меня», «Я подарю», «Отменить» */
  action?: string;
};

export type GiftedRow = {
  /** Подпись действия для галочки */
  action?: string;
  id: ID;
  title: string;
  /** «ОТ КАРИНЫ» */
  from: string;
  /** Галочка (по умолчанию true); false — возвращена, но до нового фокуса остаётся в «Подарено» */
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
  /** Сколько ещё не подарено (по умолчанию wishes.length) */
  wishesCount?: number;
  /** Сколько подарено всего (по умолчанию gifted.length) */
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
  wish: WishRow;
  onToggleGift?: (id: ID, gifted: boolean) => void;
  onOpenLink?: (wish: WishRow) => void;
  onOpenWish?: (id: ID) => void;
  onLongPressWish?: (id: ID, lift?: LiftTarget) => void;
};

const WishItem = memo(function WishItem({ wish, onToggleGift, onOpenLink, onOpenWish, onLongPressWish, selected, canSelect, onToggleSelect }: WishItemProps & {
  selected?: boolean;
  canSelect?: boolean;
  onToggleSelect?: (id: ID) => void;
}) {
  const styles = useStyles();
  const { c } = useTheme();
  const selecting = selected !== undefined;
  // При выборе кнопки не видны и не нажимаются, но место держат: текст не перестраивается
  const right = (
    <View
      style={[styles.right, selecting && HIDDEN]}
      pointerEvents={selecting ? 'none' : 'auto'}
      aria-hidden={selecting}
      accessibilityElementsHidden={selecting}
      importantForAccessibility={selecting ? 'no-hide-descendants' : 'auto'}
    >
      {wish.link ? <RowLinkButton onPress={onOpenLink ? () => onOpenLink(wish) : undefined} /> : null}
      {wish.action && onToggleGift ? (
        // Для скринридера то же действие уже есть у галочки
        <Pressable accessible={false} focusable={false} onPress={() => onToggleGift(wish.id, !wish.checked)} style={styles.action}>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 12 }}>{wish.action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  if (selected !== undefined) {
    const toggle = canSelect && onToggleSelect ? () => onToggleSelect(wish.id) : undefined;
    return (
      <ListRow
        title={wish.title}
        meta={wish.note}
        checkAtEnd
        checked={selected}
        checkLabel="Выбрать"
        onToggle={toggle}
        onPress={toggle}
        rightInset={6}
        right={right}
        style={!canSelect && styles.off}
      />
    );
  }
  return (
    <ListRow
      title={wish.title}
      meta={wish.note}
      checkAtEnd
      checked={!!wish.checked}
      checkLabel={wish.action ?? (wish.checked ? 'Вернуть в список' : 'Подарено')}
      onToggle={onToggleGift ? () => onToggleGift(wish.id, !wish.checked) : undefined}
      onPress={onOpenWish ? () => onOpenWish(wish.id) : undefined}
      onLongPress={onLongPressWish ? (lift) => onLongPressWish(wish.id, lift) : undefined}
      rightInset={6}
      right={right}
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

  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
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
          titleSize={16}
          count={String(wishesCount)}
          collapsed={!wishesOpen}
          onToggle={selecting ? undefined : toggleWishes}
          action={selectAction(props, wishes.some((w) => canPick(w.id)) || (giftedOpen && gifted.some((g) => canPick(g.id))))}
          scrollable

        >
          {!wishes.length ? <Text style={{ color: c.muted, paddingVertical: 20, textAlign: 'center' }}>Здесь появятся желания</Text> : null}
          {wishes.map((w) => (
            <RowMotion key={w.id}>
              <WishItem
                wish={selectedPersonId === ALL_PEOPLE ? {
                  ...w, note: [names.get(w.id.split('/')[0] ?? ''), w.note].filter(Boolean).join(' · ')
                } : w}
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
          titleSize={16}
          variant="muted"
          count={String(giftedCount)}
          collapsed={!giftedOpen}
          onToggle={toggleGifted}
          scrollable
          style={styles.gifted}
        >
          {gifted.map((g) => (
            <RowMotion key={g.id}>
              {selecting ? (
                <View style={!canPick(g.id) && styles.off}>
                  <DoneRow
                    title={g.title}
                    meta={g.from}
                    checked={picked.has(g.id)}
                    checkLabel="Выбрать"
                    onToggle={canPick(g.id) && props.onToggleSelect ? () => props.onToggleSelect!(g.id) : undefined}
                  />
                </View>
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
          style={[styles.nav, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="wishes" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.nav, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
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
  off: { opacity: 0.4 },
  right: { flexDirection: 'row', alignItems: 'center' },
  action: { paddingVertical: 10, paddingHorizontal: 4 },
}));
