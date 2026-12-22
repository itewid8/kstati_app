import { createDensityStyles } from '@/ui/density';
import { memo, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon } from './Icon';
import { Marquee } from './Marquee';
import { fonts, size as S, type as T } from './tokens';
import { useTheme } from './useTheme';
import { SnowCap } from './winter/Winter';

type Props = {
  title: string;
  /** Число справа в шапке («04»); строка — как есть («ПН 05») */
  count?: string;
  /**
   * inverted — главная секция: рамка border, шапка залита цветом текста;
   * muted — второстепенная («Подарено», «Архив»): рамка hairStrong, фон экрана, приглушённая шапка
   */
  variant?: 'inverted' | 'muted';
  /** Есть onToggle — шапка нажимается и показывает шеврон */
  collapsed?: boolean;
  onToggle?: () => void;
  /** Текстовая кнопка в шапке справа («ВЫБРАТЬ», «ВЫБРАТЬ ВСЕ») */
  action?: { label: string; onPress: () => void };
  /** Второе действие, слева от action; hidden — не видно и не нажимается, но место сохраняется */
  secondaryAction?: { label: string; accessibilityLabel?: string; onPress: () => void; hidden?: boolean };
  /** Без onToggle сохранить место шеврона, чтобы шапка не сдвигалась */
  reserveToggle?: boolean;
  /** Шапка 46, заголовок 16/500 цветом текста, шеврон свёрнутой секции у правого края */
  steady?: boolean;
  /** Тело прокручивается внутри рамки, шапка остаётся на месте (секции во flex-колонке) */
  scrollable?: boolean;
  /** Зимой (веб) — сугроб на верхней рамке; число — зерно рисунка */
  snow?: number;
  /** Поверх рамки (снеговик в сугробе) */
  decor?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Секция в рамке 1.5px с шапкой 22px */
export const SectionBox = memo(function SectionBox({
  title,
  count,
  variant = 'inverted',
  collapsed = false,
  onToggle,
  action,
  secondaryAction,
  reserveToggle = false,
  steady = false,
  scrollable = false,
  snow,
  decor,
  children,
  style,
}: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const inverted = variant === 'inverted';
  const ink = inverted || steady ? c.text : c.muted;
  const chevron = <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={16} color={ink} />;
  const heading = (
    <>
      <Marquee ellipsis={false} style={[T.sectionTitle, styles.title, steady && styles.steadyTitle, { color: ink }]}>{title}</Marquee>
      {count != null ? <Text style={[T.rowMeta, { color: c.muted }]}>{count}</Text> : null}
      {onToggle ? (
        steady && collapsed ? <View style={styles.edge}>{chevron}</View> : chevron
      ) : reserveToggle ? <View style={styles.togglePlace} /> : null}
    </>
  );
  const header = (
    <>
      {onToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: !collapsed }} aria-expanded={!collapsed}
          onPress={onToggle}
          style={styles.toggle}
        >
          {heading}
        </Pressable>
      ) : (
        <View style={[styles.toggle, !reserveToggle && !action && !secondaryAction && styles.spread]}>{heading}</View>
      )}
      {steady && !action && !secondaryAction ? null : (
      <View style={styles.right}>
        {action ? (
          <Pressable accessibilityRole="button" accessibilityLabel={action.label} hitSlop={{ top: 10, bottom: 10, left: 8, right: 4 }} onPress={action.onPress} style={[styles.action, { borderColor: ink }]}>
            <Text style={[T.section, { color: c.accent, fontSize: 13 }]}>{action.label}</Text>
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
              <Text style={[T.section, { color: c.accent, fontSize: 13 }]}>{secondaryAction.label}</Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={secondaryAction.accessibilityLabel ?? secondaryAction.label}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 0 }}
              onPress={secondaryAction.onPress}
              style={[styles.action, { borderColor: ink }]}
            >
              <Text style={[T.section, { color: c.accent, fontSize: 13 }]}>{secondaryAction.label}</Text>
            </Pressable>
          )
        ) : null}
      </View>
      )}
    </>
  );
  const headerStyle = [styles.header, steady && styles.steadyHeader, { borderTopColor: c.hair, borderTopWidth: inverted ? 0 : StyleSheet.hairlineWidth }];
  return (
    <View
      style={[
        styles.box,
        inverted ? { borderColor: c.border } : { borderColor: c.hairStrong, backgroundColor: c.bg },
        style,
      ]}
    >
      <View style={headerStyle}>{header}</View>
      {collapsed ? null : scrollable ? (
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

type SteadySectionProps = Pick<Props, 'title' | 'count' | 'variant' | 'onToggle' | 'action'> & {
  open: boolean;
  children?: ReactNode;
};

/** Шапка и список на всё свободное место; свёрнутый список скрыт, но смонтирован, его прокрутка восстанавливается */
export function SteadySection({ open, children, ...head }: SteadySectionProps) {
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
    <View style={open ? styles.sectionOpen : styles.sectionClosed}>
      <SectionBox {...head} steady collapsed={!open} reserveToggle style={styles.sectionClosed} />
      <ScrollView
        ref={scroll}
        aria-hidden={!open}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        style={[styles.sectionOpen, { backgroundColor: c.bg }, !open && styles.sectionHidden]}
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

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  box: { flexShrink: 1, minHeight: 0 },
  header: {
    height: hit(S.sectionHeader),
    paddingHorizontal: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    /** Длинное название не наезжает на счётчик */
    gap: px(8),
  },
  /** Длинное название сжимается до счётчика и едет */
  title: { flexShrink: 1 },
  steadyHeader: { height: hit(46) },
  steadyTitle: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 22 },
  edge: { marginLeft: 'auto' },
  toggle: { flex: 1, minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', gap: px(6) },
  spread: { justifyContent: 'space-between' },
  right: { flexDirection: 'row', alignItems: 'center', gap: px(6) },
  action: { paddingHorizontal: px(6), height: 34, justifyContent: 'center', marginRight: px(2) },
  hidden: { opacity: 0 },
  /** Место шеврона (16) */
  togglePlace: { width: 16, height: 16 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  /** Открытая SteadySection забирает свободную высоту и прижимает следующую к низу */
  sectionOpen: { flex: 1, minHeight: 0 },
  sectionClosed: { flexShrink: 0 },
  sectionHidden: { display: 'none' },
}));
