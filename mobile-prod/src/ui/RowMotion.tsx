/**
 * Строки списков исчезают плавно: удалённая гаснет, соседние съезжают на её место.
 * Появление без анимации: на Android строки, пришедшие с сервера после показа экрана, с анимацией появления
 * могли остаться невидимыми. ListMotion — смена группы без анимации ухода.
 */
import { memo, useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform, type StyleProp, type View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  LayoutAnimationConfig,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SECTION_MOTION } from './sectionMotion';
import { scheduleOnRN } from 'react-native-worklets';

/** Время и кривая раскрытия групп; системное сокращение движения делает смену мгновенной */
export const REVEAL = { duration: SECTION_MOTION.duration, easing: Easing.bezier(...SECTION_MOTION.curve) };

const LAYOUT = LinearTransition.duration(220);
const EXIT = FadeOut.duration(160);

export const RowMotion = memo(function RowMotion({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View layout={LAYOUT} exiting={EXIT} style={style}>
      {children}
    </Animated.View>
  );
});

type RevealProps = { open: boolean; children: ReactNode; /** Смена состояния завершена */ onSettled?: () => void };

/** Плавное раскрытие группы: содержимое всегда смонтировано, при первом показе анимации нет */
export function SectionReveal({ open, children, onSettled }: RevealProps) {
  const box = useRef<View>(null);
  const progress = useSharedValue(open ? 1 : 0);
  const natural = useSharedValue(0);
  const prev = useRef(open);
  /** Номер запуска: завершения прежних запусков не учитываются */
  const run = useRef(0);
  const settled = useRef(onSettled);
  const finish = useCallback((id: number) => {
    if (id === run.current) settled.current?.();
  }, []);

  useLayoutEffect(() => {
    settled.current = onSettled;
  });
  useLayoutEffect(() => {
    // inert убирает закрытое из обхода по Tab; react-native-web такой prop не пропускает
    if (Platform.OS === 'web' && box.current) (box.current as unknown as { inert: boolean }).inert = !open;
    if (prev.current === open) return;
    prev.current = open;
    const id = ++run.current;
    progress.value = withTiming(open ? 1 : 0, REVEAL, (finished) => {
      if (finished) scheduleOnRN(finish, id);
    });
  }, [open, progress, finish]);
  useLayoutEffect(() => () => {
    run.current++;
  }, []);

  const outer = useAnimatedStyle(() => ({
    height: progress.value === 1 ? ('auto' as const) : natural.value * progress.value,
    overflow: progress.value === 1 ? ('visible' as const) : ('hidden' as const),
  }));
  // Вне потока высота родителя не ограничивает измерение содержимого
  const inner = useAnimatedStyle(() => ({
    position: progress.value === 1 ? ('relative' as const) : ('absolute' as const),
  }));
  return (
    <Animated.View
      ref={box}
      testID="section-body"
      pointerEvents={open ? 'auto' : 'none'}
      aria-hidden={!open}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={outer}
    >
      <Animated.View
        onLayout={(e) => {
          natural.value = e.nativeEvent.layout.height;
        }}
        style={[{ top: 0, left: 0, right: 0, flexShrink: 0 }, inner]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

/** Обёртка списка: при первом показе (и при смене группы — новый key) строки появляются сразу, без анимации */
export function ListMotion({ children }: { children: ReactNode }) {
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      {children}
    </LayoutAnimationConfig>
  );
}
