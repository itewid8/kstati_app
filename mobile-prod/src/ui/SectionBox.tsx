import { createDensityStyles } from '@/ui/density';
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from '@/ui/ScaledText';
import { Icon } from './Icon';
import { Marquee } from './Marquee';
import { SectionReveal } from './RowMotion';
import { radius, size as S, type as T, spacing } from './tokens';
import { useTheme } from './useTheme';
import { SnowCap } from './winter/Winter';

type Props = {
  title: string;
  /** Полная подпись шапки для чтения с экрана: название и сколько сделано */
  name?: string;
  /** Число справа в шапке («04»); строка — как есть («ПН 05») */
  count?: string;
  /** Нажатие на подпись справа: открыть этот день */
  onCount?: { label: string; onPress: () => void; disabled?: boolean };
  /**
   * inverted — главная секция: фон panel, шапка залита цветом текста;
   * muted — второстепенная («Подарено», «Архив»): фон экрана, приглушённая шапка
   */
  variant?: 'inverted' | 'muted';
  /** Есть onToggle — шапка нажимается и показывает шеврон */
  collapsed?: boolean;
  onToggle?: () => void;
  /** Нажатие на шапку открывает страницу секции, справа стрелка */
  open?: { label: string; onPress: () => void };
  /** Текстовая кнопка в шапке справа («ВЫБРАТЬ», «ВЫБРАТЬ ВСЕ») */
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  /** Второе действие, слева от action; hidden — не видно и не нажимается, но место сохраняется */
  secondaryAction?: { label: string; accessibilityLabel?: string; onPress: () => void; hidden?: boolean };
  /** Тело прокручивается внутри рамки, шапка остаётся на месте (секции во flex-колонке) */
  scrollable?: boolean;
  /** Свёрнутое тело остаётся смонтированным, прячет его сам владелец */
  keepBody?: boolean;
  /** Без шапки: только скруглённая панель, содержимое обрезается по её углам (snow и decor тоже) */
  headless?: boolean;
  /** Зимой (веб) — сугроб на верхней рамке; число — зерно рисунка */
  snow?: number;
  /** Поверх рамки (снеговик в сугробе) */
  decor?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Секция в рамке 1.5px с шапкой 24px */
export const SectionBox = memo(function SectionBox({
  title,
  name = title,
  count,
  onCount,
  variant = 'inverted',
  collapsed = false,
  onToggle,
  open,
  action,
  secondaryAction,
  scrollable = false,
  keepBody = false,
  headless = false,
  snow,
  decor,
  children,
  style,
}: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  /** Запоминается: временное отсутствие onToggle не перемонтирует строки */
  const [togglable, setTogglable] = useState(!!onToggle);
  if (onToggle && !togglable) setTogglable(true);
  const reveal = togglable && !keepBody && !scrollable;
  /** Тело ещё видно: нижние углы шапки скругляются после закрытия */
  const [shown, setShown] = useState(!collapsed);
  if (!collapsed && !shown) setShown(true);
  const inverted = variant === 'inverted';
  const ink = inverted ? c.bg : c.muted;
  const chevron = <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={11} color={ink} />;
  const heading = (
    <>
      <Marquee ellipsis={false} style={[T.sectionTitle, styles.title, { color: ink }]}>{title}</Marquee>
    </>
  );
  const header = (
    <>
      {onToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityState={{ expanded: !collapsed }} aria-expanded={!collapsed}
          onPress={onToggle}
          style={styles.toggle}
        >
          {heading}
        </Pressable>
      ) : open ? (
        <Pressable accessibilityRole="button" accessibilityLabel={open.label} hitSlop={{ top: 10 }} onPress={open.onPress} style={styles.toggle}>
          {heading}
          <Icon name="chevronRight" size={11} color={ink} />
        </Pressable>
      ) : (
        <View style={styles.toggle}>{heading}</View>
      )}
      <View style={styles.right}>
        {action ? (
          <Pressable accessibilityRole="button" accessibilityLabel={action.accessibilityLabel ?? action.label} hitSlop={{ top: 10, bottom: 10, left: 8, right: 4 }} onPress={action.onPress} style={[styles.action, { borderColor: c.border }]}>
            <Text style={[T.section, { color: ink }]}>{action.label}</Text>
          </Pressable>
        ) : null}
        {secondaryAction ? (
          secondaryAction.hidden ? (
            <View
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.action, styles.hidden]}
            >
              <Text style={[T.section, { color: ink }]}>{secondaryAction.label}</Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={secondaryAction.accessibilityLabel ?? secondaryAction.label}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 0 }}
              onPress={secondaryAction.onPress}
              style={[styles.action, { borderColor: c.border }]}
            >
              <Text style={[T.section, { color: ink }]}>{secondaryAction.label}</Text>
            </Pressable>
          )
        ) : null}
        {count == null ? null : onCount ? (
          <Pressable accessibilityRole="button" accessibilityLabel={onCount.label} accessibilityState={{ disabled: !!onCount.disabled }} disabled={onCount.disabled}
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} onPress={onCount.onPress}>
            <Text style={[T.sectionTitle, { color: ink }]}>{count}</Text>
          </Pressable>
        ) : <Text style={[T.sectionTitle, { color: ink }]}>{/^\d$/.test(count) ? `0${count}` : count}</Text>}
        {onToggle ? (
          <Pressable accessible={false} focusable={false} hitSlop={10} onPress={onToggle}>{chevron}</Pressable>
        ) : null}
      </View>
    </>
  );
  const headerStyle = [styles.header, collapsed && !(reveal && shown) && styles.headerClosed, inverted && { backgroundColor: c.text }];
  return (
    <View
      style={[
        styles.box,
        inverted ? { borderColor: c.border, backgroundColor: c.panel } : { borderColor: c.border, backgroundColor: c.bg },
        headless && styles.headless,
        style,
      ]}
    >
      {headless ? null : <View style={headerStyle}>{header}</View>}
      {reveal ? (
        <SectionReveal open={!collapsed} onSettled={() => setShown(!collapsed)}>{children}</SectionReveal>
      ) : collapsed && !keepBody ? null : scrollable ? (
        <ScrollView
          // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
          style={[styles.scroll, !inverted && { backgroundColor: c.bg }]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        children
      )}
      {snow != null ? <SnowCap seed={snow} inset={S.border} /> : null}
      {decor}
    </View>
  );
});

type DualHead = { title: string; count: number | string; open: boolean; onToggle: () => void };

type DualListProps = {
  topHead: DualHead;
  bottomHead: DualHead;
  /** Строки верхнего и нижнего блоков */
  top: ReactNode;
  bottom: ReactNode;
  colors: { text: string; bg: string; panel: string };
  /** Зерно снега над парой кнопок */
  snow?: number;
  /** Счётчики двух секций без ведущего нуля: 2 вместо 02 */
  plainCounts?: boolean;
  /** Идёт выделение: одна шапка вместо двух кнопок */
  selection?: { count: number } & Pick<Props, 'action' | 'secondaryAction'>;
};

const twoDigits = (n: number | string) => String(n).padStart(2, '0');

/** Две независимые кнопки в строку и одна прокрутка с двумя блоками; закрытый блок скрыт, но смонтирован */
export function DualList({ topHead, bottomHead, top, bottom, colors: c, snow, plainCounts = false, selection }: DualListProps) {
  const styles = useStyles();
  const topOpen = topHead.open;
  const bottomOpen = bottomHead.open;
  const both = topOpen && bottomOpen;
  const scroll = useRef<ScrollView>(null);
  const y = useRef(0);
  /** Позиция верхнего списка до открытия истории или сворачивания */
  const saved = useRef(0);
  /** Куда прокрутить, когда панели остановятся */
  const goal = useRef<'bottom' | number | null>(null);
  /** Высота окна и естественные высоты панелей, от анимации не зависят */
  const sizes = useRef({ view: 0, top: 0, bottom: 0 });
  const moving = useRef({ top: false, bottom: false });
  const was = useRef({ top: topOpen, bottom: bottomOpen });
  const reduced = useReducedMotion();

  const scrollTo = (to: number) => scroll.current?.scrollTo({ y: to, animated: !reduced });
  /** Ручная прокрутка важнее автоматической */
  const cancel = () => {
    goal.current = null;
  };
  const settle = () => {
    const { view, top: upper, bottom: lower } = sizes.current;
    if (goal.current === null || moving.current.top || moving.current.bottom || !view) return;
    const start = upper + styles.dualGap.height;
    // Над историей остаётся видна часть верхнего списка
    const to = goal.current === 'bottom'
      ? Math.min(Math.max(0, start + lower - view), Math.max(0, start - view * 0.35))
      : goal.current;
    goal.current = null;
    if (Math.abs(to - y.current) > 1) scrollTo(to);
  };
  const settled = (panel: 'top' | 'bottom') => {
    moving.current[panel] = false;
    settle();
  };

  useLayoutEffect(() => {
    const prev = was.current;
    if (prev.top === topOpen && prev.bottom === bottomOpen) return;
    was.current = { top: topOpen, bottom: bottomOpen };
    if (prev.top !== topOpen) moving.current.top = true;
    if (prev.bottom !== bottomOpen) moving.current.bottom = true;
    // Незавершённый возврат не портит запомненное место
    if (prev.top && !prev.bottom && typeof goal.current !== 'number') saved.current = y.current;
    if (prev.top && topOpen && bottomOpen) {
      goal.current = 'bottom';
      return;
    }
    const to = topOpen ? saved.current : 0;
    goal.current = to;
    // Вверх можно сразу, вниз — когда высота станет окончательной
    if (to < y.current) scrollTo(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topOpen, bottomOpen]);

  const button = (head: DualHead) => {
    const color = head.open ? c.bg : c.text;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={head.title}
        aria-expanded={head.open}
        accessibilityState={{ expanded: head.open }}
        onPress={head.onToggle}
        style={[styles.dualButton, { backgroundColor: head.open ? c.text : c.panel }]}
      >
        <Text numberOfLines={1} style={[styles.dualTitle, { color }]}>{head.title}</Text>
        <Text style={[styles.dualCount, { color }]}>{plainCounts ? String(head.count) : twoDigits(head.count)}</Text>
        <Icon name={head.open ? 'chevronUp' : 'chevronDown'} size={14} color={color} />
      </Pressable>
    );
  };
  const act = (action: Props['action']) =>
    action ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={action.accessibilityLabel ?? action.label}
        onPress={action.onPress}
        style={styles.dualAction}
      >
        <Text numberOfLines={1} style={[styles.dualCount, { color: c.bg }]}>{action.label}</Text>
      </Pressable>
    ) : null;

  return (
    <View style={styles.dual}>
      <View style={styles.dualHead}>
        {selection ? (
          <View style={[styles.dualButton, { backgroundColor: c.text }]}>
            <Text numberOfLines={1} style={[styles.dualTitle, { color: c.bg }]}>Выбрано</Text>
            <Text style={[styles.dualCount, { color: c.bg }]}>{twoDigits(selection.count)}</Text>
            {act(selection.secondaryAction)}
            {act(selection.action)}
          </View>
        ) : (
          <>
            {button(topHead)}
            {button(bottomHead)}
          </>
        )}
        {snow != null ? <SnowCap seed={snow} inset={0} /> : null}
      </View>
      <ScrollView
        ref={scroll}
        style={styles.dualScroll}
        bounces={false}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          y.current = e.nativeEvent.contentOffset.y;
        }}
        onScrollBeginDrag={cancel}
        // На web onScrollBeginDrag не приходит от колеса и клавиатуры
        {...(Platform.OS === 'web' ? { onWheel: cancel, onTouchMove: cancel, onKeyDown: cancel } : null)}
        onLayout={(e) => {
          sizes.current.view = e.nativeEvent.layout.height;
          settle();
        }}
      >
        <SectionReveal open={topOpen} onSettled={() => settled('top')}>
          <View
            style={[styles.dualPanel, { backgroundColor: c.panel }]}
            onLayout={(e) => {
              sizes.current.top = e.nativeEvent.layout.height;
            }}
          >
            {top}
          </View>
        </SectionReveal>
        <SectionReveal open={both}>
          <View style={styles.dualGap} />
        </SectionReveal>
        <SectionReveal open={bottomOpen} onSettled={() => settled('bottom')}>
          <View
            style={[styles.dualPanel, { backgroundColor: c.panel }]}
            onLayout={(e) => {
              sizes.current.bottom = e.nativeEvent.layout.height;
            }}
          >
            {bottom}
          </View>
        </SectionReveal>
      </ScrollView>
    </View>
  );
}

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  box: { borderWidth: S.border, borderRadius: radius.section, flexShrink: 1, minHeight: 0 },
  header: {
    height: hit(S.sectionHeader),
    /** Внутренний радиус: за вычетом прозрачной рамки */
    borderTopLeftRadius: radius.section - S.border,
    borderTopRightRadius: radius.section - S.border,
    paddingHorizontal: px(spacing[8]),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    /** Длинное название не наезжает на счётчик */
    gap: px(spacing[8]),
  },
  headless: { overflow: 'hidden' },
  headerClosed: { borderBottomLeftRadius: radius.section - S.border, borderBottomRightRadius: radius.section - S.border },
  /** Длинное название сжимается до счётчика и едет */
  title: { flexShrink: 1 },
  toggle: { flex: 1, minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  right: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  action: { paddingHorizontal: px(spacing[6]), height: 17, borderRadius: radius.mark, borderWidth: 1, justifyContent: 'center' },
  hidden: { opacity: 0 },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    borderBottomLeftRadius: radius.section - S.border,
    borderBottomRightRadius: radius.section - S.border,
  },
  dual: { flex: 1, minHeight: 0 },
  dualHead: { flexDirection: 'row', gap: px(spacing[6]), marginBottom: px(spacing[6]) },
  /** Равная ширина: основа нулевая, содержимое сжимается */
  dualButton: {
    flex: 1,
    minWidth: 0,
    height: hit(S.tab),
    borderRadius: radius.control,
    paddingHorizontal: px(spacing[8]),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[6]),
  },
  dualTitle: { ...T.section, flex: 1, minWidth: 0 },
  dualCount: { ...T.section },
  dualAction: { height: '100%', justifyContent: 'center', paddingHorizontal: px(spacing[6]) },
  dualScroll: { flex: 1, minHeight: 0 },
  dualPanel: { borderRadius: radius.section, overflow: 'hidden' },
  dualGap: { height: px(spacing[8]) },
}));
