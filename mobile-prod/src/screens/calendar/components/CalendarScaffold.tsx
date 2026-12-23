/**
 * Общая шапка, переключатель и навигация. Размер экрана измеряется через onLayout.
 * Содержимое вида можно обернуть (CalendarContentWrap — даёт контейнер): щипок между видами масштабирует
 * только содержимое, панели стоят. Вкладки людей (overlay) — поверх содержимого и тоже не масштабируются.
 */
import { router } from 'expo-router';
import { FeedbackShortcut } from '@/ui/FeedbackShortcut';
import { GroupBack, GroupReturn, groupHeaderTop } from '@/ui/GroupReturn';
import { createContext, memo, useCallback, useContext, useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { GRID, type ViewFrame } from '@/lib/calendarLayout';
import { BottomNav, Icon, fonts, KnitWatermark, SagGarland, SnowCap, Snowfall, WIN, WINTER, size as S, type as T, space, useDesktop, useTheme } from '@/ui';
import { feedAvatar } from '@/ui/useTheme';
import type { CalendarChromeProps, CalendarView } from '../types';
import { PeriodSlots, type PeriodSlot } from './PeriodBar';
import { HEADER_SIDE, ViewSwitch, type TasksSwitchValue } from './ViewSwitch';

const PERIOD_GAP = 6;

/** Свободное место от центра экрана до ближайшего элемента строки периода; до измерения — 0 */
function freeGap(slots: Record<string, PeriodSlot>, width: number) {
  const all = Object.values(slots);
  if (!all.length) return undefined;
  const used = (side: PeriodSlot['side']) => {
    const items = all.filter((s) => s.side === side);
    return items.reduce((sum, s) => sum + s.width, 0) + PERIOD_GAP * Math.max(0, items.length - 1);
  };
  const right = used('right');
  return { right, width: width - 2 * HEADER_SIDE - used('left') - right };
}

/** Вертикальная сетка экрана календаря (макеты C-Day/Week/Month/Year) */
export const CAL = {
  viewTop: 92,
  periodTop: 44,
  periodHeight: 44,
  /** Левый край сетки часов (подписи часов слева) и правое поле под вкладки людей */
  gridLeft: GRID.left,
  gridRight: GRID.right,
  hourLabelLeft: 3,
} as const;

export const NO_INSETS = { top: 0, bottom: 0 };

export type ScreenSize = { width: number; height: number };

/** Кадр вида для общей геометрии (viewGeometry): снизу — навигация и safe area */
export const frameOf = (size: ScreenSize, insets: { top: number; bottom: number }, navInset: number = S.contentBottom): ViewFrame => ({
  width: size.width,
  height: size.height,
  top: insets.top,
  bottom: insets.bottom + navInset + WIN.bottom,
});

/** Обёртка содержимого вида (на весь экран, касания насквозь); нет — содержимое без обёртки */
export type CalendarContentWrapper = ComponentType<{ children?: ReactNode }>;
export const CalendarContentWrap = createContext<CalendarContentWrapper | null>(null);

/** Размер экрана: сначала окно, потом настоящий размер корня из onLayout */
export function useScreenSize(): [ScreenSize, (e: LayoutChangeEvent) => void] {
  const win = useWindowDimensions();
  const [size, setSize] = useState<ScreenSize | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    // При переходе в редактор скрытый экран на вебе получает размер 0 × 0.
    // Сохраняем последний кадр, чтобы колонки и SVG не получили отрицательную ширину.
    if (width <= GRID.left + GRID.right || height <= 0) return;
    setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);
  return [size ?? { width: win.width, height: win.height }, onLayout];
}

type TopProps = Pick<CalendarChromeProps, 'me' | 'groupLabel' | 'hasNews' | 'onOpenGroup' | 'onOpenFeed' | 'onOpenSettings' | 'onAdd'> & { top: number };

export const CalendarTop = memo(function CalendarTop({ top, groupLabel, me, hasNews, onOpenGroup, onOpenFeed, onOpenSettings, onAdd }: TopProps) {
  const theme = useTheme();
  const { c } = theme;
  const avatar = feedAvatar(me.color, theme);
  const { width } = useWindowDimensions();
  const desktop = useDesktop();
  const fromGroup = useContext(GroupReturn) !== null;
  // На телефоне шапка стоит на той же высоте, что на «Домой» и в списках: гирлянда под строкой группы
  const barTop = !desktop && (WINTER || fromGroup) ? top - WIN.calendar + groupHeaderTop(width) : top;
  return (
    <>
      {WINTER ? <SagGarland width={width} top={desktop ? top - WIN.calendar - 2 : barTop + 43} /> : null}
      <View style={[styles.side, styles.top, { top: barTop }]}>
        <GroupBack fixedInset />
        <Pressable accessibilityRole="button" accessibilityLabel={`Группа: ${groupLabel}`} onPress={onOpenGroup} style={styles.group}>
          <Text numberOfLines={1} style={[styles.groupLabel, { color: c.text }]}>{groupLabel}</Text>
          <View style={{ width: 14, flexShrink: 0 }}>
            <Icon name="chevronDown" size={14} color={c.muted} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }} />
        {desktop && onAdd ? <Pressable accessibilityRole="button" accessibilityLabel="Добавить" onPress={onAdd} style={styles.target}>
          <Icon name="plus" size={21} color={c.text} />
        </Pressable> : null}
        {!desktop && <>
          <FeedbackShortcut />
          <Pressable accessibilityRole="button" accessibilityLabel="Поиск" onPress={()=>router.push('/search')} style={styles.target}>
            <Icon name="search" size={20} color={c.text}/>
          </Pressable>
        </>}
        <Pressable accessibilityRole="button" accessibilityLabel="Лента"  onPress={onOpenFeed} style={styles.target}>
          <Icon name="bell" size={20} color={c.text} />
          {hasNews ? <View style={[styles.news, { backgroundColor: c.red, borderColor: c.bg }]} /> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Настройки" onPress={onOpenSettings} style={styles.target}>
          <View style={[styles.profile, { backgroundColor: avatar.color }]}>
            <Text style={{ color: avatar.ink, fontFamily: fonts.sans600, fontSize: 16 }}>{me.letter}</Text>
            {WINTER ? <SnowCap seed={21} inset={0} low /> : null}
          </View>
        </Pressable>
      </View>
    </>
  );
});

type Props = CalendarChromeProps & {
  view: CalendarView;
  /** Строка периода: заголовок, стрелки, «СЕГОДНЯ» */
  period: ReactNode;
  /** Поверх содержимого, вне масштаба щипка: вкладки людей */
  overlay?: ReactNode;
  onLayout?: (e: LayoutChangeEvent) => void;
  children?: ReactNode;
};

export const CalendarScaffold = memo(function CalendarScaffold(props: Props) {
  const {
    view,
    period,
    overlay,
    onLayout,
    children,
    groupLabel,
    me,
    hasNews,
    insets = NO_INSETS,
    onOpenGroup,
    onOpenList,
    onAdd,
    onOpenFeed,
    onOpenSettings,
    onChangeView,
    onNavigate,
    onRec,
    phoneOn,
    onTogglePhone,
  } = props;
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const [slots, setSlots] = useState<Record<string, PeriodSlot>>({});
  const reportSlot = useCallback((id: string, slot: PeriodSlot | null) => {
    setSlots((prev) => {
      const old = prev[id];
      if (slot ? old && old.side === slot.side && old.width === slot.width : !old) return prev;
      const next = { ...prev };
      if (slot) next[id] = slot;
      else delete next[id];
      return next;
    });
  }, []);
  const Wrap = useContext(CalendarContentWrap);
  const desktop = useDesktop();
  const changeView = useCallback(
    (v: TasksSwitchValue) => (v === 'list' ? onOpenList?.() : onChangeView?.(v)),
    [onOpenList, onChangeView],
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]} onLayout={onLayout}>
      {WINTER ? <Snowfall /> : null}
      {WINTER && desktop ? <KnitWatermark /> : null}
      {Wrap ? <Wrap>{children}</Wrap> : children}
      {overlay}
      <CalendarTop top={insets.top} groupLabel={groupLabel} me={me} hasNews={hasNews} onOpenGroup={onOpenGroup} onOpenSettings={onOpenSettings} onOpenFeed={onOpenFeed} onAdd={onAdd} />
      <ViewSwitch
        value={view}
        onChange={changeView}
        phoneOn={phoneOn}
        onTogglePhone={onTogglePhone}
        snow={WINTER}
        snowGap={freeGap(slots, width)}
        style={[styles.side, !desktop && styles.headerSide, { top: insets.top + CAL.viewTop }]}
      />
      <View style={[styles.side, !desktop && styles.headerSide, styles.period, { top: insets.top + CAL.periodTop }]}>
        <PeriodSlots.Provider value={reportSlot}>{period}</PeriodSlots.Provider>
      </View>
      <BottomNav active="tasks" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.side, { bottom: insets.bottom + S.navBottom }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  side: { position: 'absolute', left: space.side, right: space.side },
  headerSide: { left: HEADER_SIDE, right: HEADER_SIDE },
  top: { height: 44, flexDirection: 'row', alignItems: 'center', marginRight: -7 },
  group: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 },
  groupLabel: { ...T.group, flexShrink: 1 },
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  news: { position: 'absolute', top: 10, right: 10, width: 9, height: 9, borderRadius: 5, borderWidth: 1 },
  profile: { width: 34, height: 34, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  period: { height: CAL.periodHeight, flexDirection: 'row', alignItems: 'center', gap: PERIOD_GAP },
});
