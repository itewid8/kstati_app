/**
 * Общая шапка, переключатель и навигация. Размер экрана измеряется через onLayout.
 * Содержимое вида можно обернуть (CalendarContentWrap — даёт контейнер): щипок между видами масштабирует
 * только содержимое, панели стоят. Вкладки людей (overlay) — поверх содержимого и тоже не масштабируются.
 */
import { createContext, memo, useCallback, useContext, useState, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { GRID, type ViewFrame } from '@/lib/calendarLayout';
import { BottomNav, KnitWatermark, Snowfall, TopBar, WIN, WINTER, size as S, space, useDesktop, useTheme, type TopBarAction } from '@/ui';
import { personTile } from '@/ui/useTheme';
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
  viewTop: 106,
  /** Зимой между строкой периода и переключателем стоит снеговик: строка выше на WIN.view */
  periodTop: 58 - WIN.view,
  periodHeight: 40,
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
  const avatar = personTile(me.color, theme);
  const desktop = useDesktop();
  return (
    <TopBar
      lead={{ kind: 'group', label: groupLabel, name: `Группа: ${groupLabel}`, onPress: onOpenGroup }}
      actions={[
        ...(desktop && onAdd ? ([{ key: 'add', icon: 'plus', accessibilityLabel: 'Добавить', onPress: onAdd }] satisfies TopBarAction[]) : []),
        { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
        { key: 'me', letter: me.letter, fill: avatar.color, ink: avatar.ink, accessibilityLabel: 'Настройки', onPress: onOpenSettings },
      ]}
      snow="full"
      style={[styles.side, { top: top - WIN.calendar + S.topBarTop + WIN.bar }]}
    />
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
        style={[styles.side, { top: insets.top + CAL.viewTop }]}
      />
      <View style={[styles.side, styles.period, { top: insets.top + CAL.periodTop }]}>
        <PeriodSlots.Provider value={reportSlot}>{period}</PeriodSlots.Provider>
      </View>
      <BottomNav active="tasks" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Добавить" style={[styles.side, { bottom: insets.bottom + S.navBottom }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  side: { position: 'absolute', left: space.side, right: space.side },
  period: { height: CAL.periodHeight, flexDirection: 'row', alignItems: 'center', gap: PERIOD_GAP },
});
