import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, useWindowDimensions, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { size as S, space, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { FeedRow } from './FeedRow';
import { radius, spacing, controlSize } from '@/ui/tokens';

type Props = ComponentProps<typeof FeedRow>;
const NARROW_WIDTH = 350;
/** Свайп баннера: перехват, порог закрытия и путь до минимальной прозрачности */
const SWIPE_START = 8;
const SWIPE_DISMISS = 46;
const SWIPE_FADE = 120;
/** Сколько после свайпа игнорировать click, который присылает браузер */
const CLICK_GUARD_MS = 400;

/** Свайп в любую сторону; contentKey меняется вместе с показанной записью */
function useSwipeAway(onDismiss: () => void, contentKey: string) {
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  const [swipe] = useState(() => {
    const pan = new Animated.ValueXY({ x: 0, y: 0 });
    let axis: 'x' | 'y' = 'x';
    let start = 0;
    let offset = 0;
    let active = false;
    let blockedUntil = 0;

    const reset = () => {
      active = false;
      offset = 0;
      pan.stopAnimation();
      pan.setValue({ x: 0, y: 0 });
    };
    const finish = (canDismiss: boolean) => {
      const dismiss = canDismiss && active && Math.abs(offset) >= SWIPE_DISMISS;
      const wasActive = active;
      active = false;
      blockedUntil = Date.now() + CLICK_GUARD_MS;
      // Возврат запускаем и при закрытии: если баннер останется, он не застрянет сбоку
      if (wasActive) {
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, overshootClamping: true, useNativeDriver: false }).start();
      }
      if (dismiss) dismissRef.current();
    };

    const responder = PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        if (!active) blockedUntil = 0;
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (Math.max(Math.abs(g.dx), Math.abs(g.dy)) < SWIPE_START) return false;
        axis = Math.abs(g.dx) >= Math.abs(g.dy) ? 'x' : 'y';
        // После захвата PanResponder обнуляет dx/dy, поэтому помним пройденное
        start = g[axis === 'x' ? 'dx' : 'dy'];
        return true;
      },
      onPanResponderGrant: () => {
        reset();
        active = true;
        offset = start;
        blockedUntil = Infinity;
      },
      onPanResponderMove: (_, g) => {
        if (!active) return;
        offset = start + (axis === 'x' ? g.dx : g.dy);
        pan.setValue(axis === 'x' ? { x: offset, y: 0 } : { x: 0, y: offset });
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });

    const fade = {
      inputRange: [-SWIPE_FADE, 0, SWIPE_FADE],
      outputRange: [0.4, 1, 0.4],
      extrapolate: 'clamp' as const,
    };
    return {
      handlers: responder.panHandlers,
      // Сдвиг всегда по одной оси, второй множитель равен 1
      style: {
        opacity: Animated.multiply(pan.x.interpolate(fade), pan.y.interpolate(fade)),
        transform: [{ translateX: pan.x }, { translateY: pan.y }],
      },
      canPress: () => Date.now() >= blockedUntil,
      reset,
    };
  });

  useLayoutEffect(() => swipe.reset, [swipe, contentKey]);
  return swipe;
}

/** Всплывающее событие над нижней панелью: тап открывает запись, свайп или крестик скрывает */
export function ActivityBanner({ row, bottom, onDismiss }: { row: Props; bottom: number; onDismiss: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const contentKey = [row.letter, row.name, row.text, row.target, row.group, row.info, row.meta].join('|');
  const swipe = useSwipeAway(onDismiss, contentKey);
  const guard = (action?: () => void) =>
    action
      ? () => {
          if (swipe.canPress()) action();
        }
      : undefined;

  return (
    <Animated.View
      {...swipe.handlers}
      accessibilityLiveRegion="polite"
      style={[styles.banner, webSwipe, { bottom, backgroundColor: c.panel, borderColor: c.border }, swipe.style]}
    >
      <FeedRow
        {...row}
        banner
        compact
        fresh={false}
        separator={false}
        onPress={guard(row.onPress)}
        onLongPress={guard(row.onLongPress)}
        style={[styles.bannerRow, width <= NARROW_WIDTH ? styles.bannerRowNarrow : null, row.style]}
      />
      <Pressable
        onPress={guard(onDismiss)}
        accessibilityRole="button"
        accessibilityLabel="Скрыть уведомление"
        style={({ pressed }) => [styles.close, pressed ? styles.pressed : null]}
      >
        <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={c.muted} strokeWidth={2} strokeLinecap="round">
          <Path d="M6 6l12 12M18 6L6 18" />
        </Svg>
      </Pressable>
    </Animated.View>
  );
}

/** Веб: жест не уходит в прокрутку и выделение текста; этих полей нет в ViewStyle */
const webSwipe = Platform.OS === 'web'
  ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
  : null;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  banner: {
    position: 'absolute',
    zIndex: 6,
    left: space.side,
    right: space.side,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: radius.control,
    borderWidth: S.border,
  },
  bannerRow: { flex: 1, minWidth: 0, paddingVertical: px(spacing[13]), paddingLeft: spacing[12] },
  bannerRowNarrow: { paddingLeft: spacing[10] },
  close: { width: controlSize[44], height: controlSize[44], flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
}));
