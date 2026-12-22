import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BugButton } from './BugButton';
import { ModalShot } from './ModalShot';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DIALOG_WIDTH, size as S, space, useDesktop, useTheme } from '@/ui';

const OPEN_MS = 220;
const CLOSE_MS = 150;
/** Дальше — закрыть */
const DRAG_CLOSE_PX = 100;

type Props = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Ниже прокрутки, всегда на месте (кнопки окна) */
  footer?: React.ReactNode;
  /** Закреплённая строка над прокручиваемыми полями мобильной формы. */
  header?: React.ReactNode;
  /**
   * Новые окна: поля 16 по бокам и 10 между блоками (как BottomSheet из src/ui).
   * Без него содержимое во всю ширину — строки со своими отступами (окно групп)
   */
  inset?: boolean;
  /** Поверх открыто другое окно (полное окно дела): смахивание не закрывает это */
  locked?: boolean;
  /** Компактная шторка: скругление и тень вместо рамки, без жука; поля задаёт содержимое */
  compact?: boolean;
  /** Окно полностью снято: можно открывать следующий Modal (iOS не показывает два сразу) */
  onClosed?: () => void;
};

/**
 * Нижнее окно в стиле «Инструмент» (как BottomSheet из src/ui): квадратное, рамка сверху 1.5px, «ручка» 36×4, затемнение.
 * Своё окно (Modal) — клавиатура поднимает его целиком; содержимое прокручивается, footer стоит снизу.
 * Смахнуть вниз из любого места — закрыть (если содержимое не прокручено вниз). Выезжает за 220 мс без пружин.
 */
export function Sheet({ visible, onClose, children, header, footer, inset = false, locked = false, compact = false, onClosed }: Props) {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const desktop = useDesktop();
  const [mounted, setMounted] = useState(visible);
  // iOS с onClosed: Modal уже скрыт, ждём настоящий onDismiss
  const [dismissing, setDismissing] = useState(false);
  const dismissingRef = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const y = useRef(new Animated.Value(1)).current;
  // Смахивание вниз: окно едет за пальцем, дальше 100 px или быстро — закрывается
  const drag = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const wasMounted = useRef(false);
  useEffect(() => {
    if (mounted) {
      wasMounted.current = true;
      return;
    }
    if (!wasMounted.current) return;
    wasMounted.current = false;
    onClosedRef.current?.();
  }, [mounted]);
  const pan = useMemo(() => {
    // Тянуть вниз можно из любого места, когда содержимое не прокручено (иначе палец прокручивает его вверх)
    const grab = (dy: number, dx: number) => !lockedRef.current && dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.5 && scrollY.current <= 0;
    const back = () => Animated.timing(drag, { toValue: 0, duration: CLOSE_MS, useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => grab(g.dy, g.dx),
      onMoveShouldSetPanResponder: (_, g) => grab(g.dy, g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > DRAG_CLOSE_PX || g.vy > 0.8) closeRef.current();
        else back();
      },
      onPanResponderTerminate: back,
    });
  }, [drag]);

  const open = () => {
    drag.setValue(0);
    setMounted(true);
    Animated.timing(y, { toValue: 0, duration: OPEN_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };
  const finishClose = () => {
    if (onClosedRef.current) {
      // Закрытие прервано повторным открытием
      if (visibleRef.current) return;
      if (Platform.OS === 'ios') {
        dismissingRef.current = true;
        setDismissing(true);
        return;
      }
    }
    setMounted(false);
  };
  const onDismiss = () => {
    if (!dismissingRef.current) return;
    dismissingRef.current = false;
    setDismissing(false);
    if (visibleRef.current) open();
    else setMounted(false);
  };

  useEffect(() => {
    // Система ещё снимает окно: дальнейшее решит onDismiss
    if (dismissingRef.current) return;
    if (visible) {
      open();
    } else if (mounted) {
      Animated.timing(y, { toValue: 1, duration: CLOSE_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(finishClose);
    }
    // Только по visible: mounted меняется внутри
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!mounted) return null;

  // Компьютер: окно по центру вместо нижней шторки — без ручки и смахивания, Esc закрывает (onRequestClose)
  if (desktop) {
    const fade = y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    const lift = y.interpolate({ inputRange: [0, 1], outputRange: [0, 16] });
    return (
      <Modal transparent visible={!dismissing} onDismiss={onDismiss} animationType="none" onRequestClose={onClose}>
        <ModalShot>
          <View style={[styles.fill, styles.center]}>
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: fade }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" style={styles.fill} onPress={onClose} />
            </Animated.View>
            <Animated.View
              accessibilityViewIsModal
              style={[styles.dialog, { borderColor: c.border, backgroundColor: c.bg, maxHeight: height * 0.85, opacity: fade, transform: [{ translateY: lift }] }]}
            >
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[inset && styles.inset, styles.dialogBody]}>
                {children}
              </ScrollView>
              {footer ? <View style={[inset ? styles.footerInset : undefined, styles.dialogFooter]}>{footer}</View> : null}
            </Animated.View>
          </View>
          {compact ? null : <BugButton />}
        </ModalShot>
      </Modal>
    );
  }

  const translateY = Animated.add(y.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.6] }), drag);
  const opacity = y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const bottom = (compact ? 0 : 18) + insets.bottom;
  const scrim = compact ? (dark ? '#00000088' : '#171b243e') : c.scrim;

  return (
    <Modal transparent visible={!dismissing} onDismiss={onDismiss} statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <ModalShot>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scrim, opacity }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" style={styles.fill} onPress={onClose} />
        </Animated.View>
        <View style={styles.fill} pointerEvents="box-none" />
        <Animated.View
          {...pan.panHandlers}
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              borderTopColor: c.border,
              backgroundColor: c.bg,
              maxHeight: header ? Math.max(0, height - insets.top - 36) : height * 0.9,
              paddingBottom: footer ? bottom : 0,
              transform: [{ translateY }],
            },
            compact && styles.compact,
            compact && (Platform.OS === 'web' ? ({ boxShadow: `0 -5px 22px ${dark ? '#0006' : '#0002'}` } as object) : styles.compactShadow),
          ]}
        >
          {compact && header ? null : <View style={[styles.grabber, { backgroundColor: compact ? c.border : c.hair }, compact && styles.compactGrabber]} />}
          {header ? <View style={inset ? styles.footerInset : undefined}>{header}</View> : null}
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[inset && styles.inset, { paddingBottom: footer ? 10 : bottom }]}
            scrollEventThrottle={32}
            onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
          >
            {children}
          </ScrollView>
          {footer ? <View style={inset ? styles.footerInset : undefined}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
      {compact ? null : <BugButton />}
      </ModalShot>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { borderTopWidth: S.border, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, marginBottom: 10 },
  compact: {
    borderTopWidth: 0, paddingTop: 9, borderTopLeftRadius: 17, borderTopRightRadius: 17,
  },
  /** Только натив: в web тень задаёт boxShadow */
  compactShadow: {
    shadowColor: '#000', shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.16, shadowRadius: 24, elevation: 16,
  },
  compactGrabber: { width: 38, height: 4, borderRadius: 2, marginBottom: 3 },
  inset: { paddingHorizontal: space.side, gap: 10 },
  footerInset: { paddingHorizontal: space.side },
  center: { alignItems: 'center', justifyContent: 'center' },
  dialog: { width: DIALOG_WIDTH, maxWidth: '92%', borderWidth: S.border },
  dialogBody: { paddingTop: 16, paddingBottom: 12 },
  dialogFooter: { paddingBottom: 16 },
});
