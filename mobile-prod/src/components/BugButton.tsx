/**
 * Кнопка-жучок поверх приложения: нажатие — снимок экрана и окно отчёта (BugReport); тянуть — переложить
 * (плавно доезжает до ближайшего края, место помнится); долгое нажатие — спрятать (вернуть — Настройки → «Кнопка отзыва»).
 * Рисуется в корне и в каждом окне-модалке (у модалок свой слой — иначе кнопка была бы под ними).
 * Перетаскивание на PanResponder: внутри модалок обработчик жестов без своей обёртки не работает.
 */
import { useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { View, Pressable, Animated, Easing, PanResponder, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openMenu } from '@/components/ActionMenu';
import { useBug } from '@/lib/bugReport';
import { logError } from '@/lib/diag';
import { useStore } from '@/lib/store';
import { Icon, useTheme } from '@/ui';
import { captureVisible } from './ModalShot';

const SIZE = 44;
const EDGE = 6;
const LONG_MS = 600;

/** Снимок экрана (кнопка на это время прячется) и окно отчёта */
export async function startBugReport(route: string) {
  const bug = useBug.getState();
  bug.setCapturing(true);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
  let shot: string | null = null;
  try {
    shot = await captureVisible();
  } catch (e) {
    logError(e);
  }
  useBug.getState().open({ shot, route });
}

/** Где жучок в шапке открытого экрана: плавающий встаёт ровно на него, второго рядом не видно */
let anchor: { owner: object; x: number; y: number } | null = null;

export function FeedbackShortcut() {
  const { c } = useTheme();
  const enabled = useStore(s => !!s.session && s.bugButton);
  const hidden = useBug(s => s.capturing || !!s.report);
  const route = usePathname();
  const box = useRef<View>(null);
  const owner = useRef({}).current;
  const focused = useRef(false);
  const measure = useCallback(() => {
    box.current?.measureInWindow((x, y, w, h) => {
      if (focused.current && w > 0) anchor = { owner, x: x + w / 2 - SIZE / 2, y: y + h / 2 - SIZE / 2 };
    });
  }, [owner]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    measure();
    return () => {
      focused.current = false;
      if (anchor?.owner === owner) anchor = null;
    };
  }, [measure, owner]));
  if (!enabled) return null;
  return <Pressable ref={box} onLayout={measure} accessibilityRole="button" accessibilityLabel="Сообщить об ошибке" disabled={hidden}
    onPress={() => { if(!useBug.getState().capturing) void startBugReport(route); }}
    style={{width:38,height:44,alignItems:'center',justifyContent:'center',opacity:hidden?0:1}}>
    <Icon name="bug" size={19} color={c.text}/>
  </Pressable>;
}

/** overScreen — окно закрывает экран целиком: жучок шапки под ним не виден */
export function BugButton({ overScreen = false }: { overScreen?: boolean }) {
  const { c } = useTheme();
  const signedIn = useStore((s) => !!s.session);
  const enabled = useStore((s) => s.bugButton);
  // При правке желания или фильма кнопка перекрывала бы поля ввода
  const editingCard = useStore(
    (s) => !!s.card && 'items' in s.card && s.card.editing && s.card.items.some((item) => item.type === 'wish' || item.type === 'watch'),
  );
  const pos = useStore((s) => s.bugPos);
  const capturing = useBug((s) => s.capturing);
  const reporting = useBug((s) => !!s.report);
  const route = usePathname();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const clamp = (x: number, y: number) => ({
    x: Math.min(Math.max(x, EDGE), width - SIZE - EDGE),
    y: Math.min(Math.max(y, insets.top + EDGE), height - insets.bottom - SIZE - EDGE),
  });
  // Пока кнопку не переложили, она простой значок в верхней строке: на месте жучка шапки, а если его нет — левее «Ещё»
  const place = pos ? null : overScreen ? null : anchor;
  const start = pos ? clamp(pos.x * width, pos.y * height) : place ?? { x: width - 2 * SIZE - 12, y: insets.top + EDGE };
  const cur = useRef(start);
  const xy = useRef(new Animated.ValueXY(start)).current;
  useEffect(() => {
    cur.current = start;
    xy.setValue(start);
    // Место меняется только из хранилища или при повороте экрана
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.x, pos?.y, width, height]);

  const routeRef = useRef(route);
  routeRef.current = route;
  const size = useRef({ width, height, top: insets.top, bottom: insets.bottom });
  size.current = { width, height, top: insets.top, bottom: insets.bottom };

  const responder = useMemo(() => {
    let moved = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let base = { x: 0, y: 0 };
    const stopTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        moved = false;
        base = cur.current;
        timer = setTimeout(() => {
          timer = null;
          if (moved) return;
          moved = true; // отпускание после долгого нажатия — не нажатие
          openMenu({
            title: 'Кнопка отзыва',
            actions: [{ label: 'Спрятать (вернуть — в Настройках)', onPress: () => useStore.getState().setBugButton(false) }],
          });
        }, LONG_MS);
      },
      onPanResponderMove: (_e, g) => {
        if (!moved && Math.abs(g.dx) + Math.abs(g.dy) < 6) return;
        moved = true;
        stopTimer();
        xy.setValue({ x: base.x + g.dx, y: base.y + g.dy });
      },
      onPanResponderRelease: (_e, g) => {
        stopTimer();
        if (!moved) {
          void startBugReport(routeRef.current);
          return;
        }
        const s = size.current;
        const x = base.x + g.dx + SIZE / 2 < s.width / 2 ? EDGE : s.width - SIZE - EDGE;
        const y = Math.min(Math.max(base.y + g.dy, s.top + EDGE), s.height - s.bottom - SIZE - EDGE);
        cur.current = { x, y };
        // Плавно, без отскока: замедление к краю
        Animated.timing(xy, { toValue: { x, y }, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        useStore.getState().setBugPos({ x: x / s.width, y: y / s.height });
      },
      onPanResponderTerminate: stopTimer,
    });
  }, [xy]);

  if (!signedIn || !enabled || capturing || reporting || editingCard) return null;
  return (
    <Animated.View
      {...responder.panHandlers}
      accessibilityRole="button"
      accessibilityLabel="Сообщить об ошибке"
      style={[styles.button, pos ? { backgroundColor: c.text } : styles.plain, { transform: xy.getTranslateTransform() }]}
    >
      <Icon name="bug" size={pos ? 22 : 19} color={pos ? c.bg : c.text} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.4,
    zIndex: 9999,
    elevation: 20,
  },
  plain: { opacity: 1, elevation: 0 },
});
