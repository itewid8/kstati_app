import { createDensityStyles, useDensity } from '@/ui/density';
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { cancelDrag } from '@/adapters/voice/recording';
import { Icon } from './Icon';
import { size as S } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';

export type NavTab = 'home' | 'tasks' | 'wishes' | 'watch' | 'ideas';

/** Контуры макета icon-dock, viewBox 0 0 24 24 */
const GLYPHS = {
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6',
  home: 'M2.5 10.5 12 3l9.5 7.5M4.5 9v10.5Q4.5 21 6 21h4v-6h4v6h4q1.5 0 1.5-1.5V9',
  add: 'M12 3v18M3 12h18',
  task: 'M5.5 4.5h13a2.5 2.5 0 0 1 2.5 2.5v11.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5V7a2.5 2.5 0 0 1 2.5-2.5ZM8 2.5v4m8-4v4M3 9.5h18M7.5 13.5h1m3 0h1m3 0h1m-9 3.5h1m3 0h1',
  wish: 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z',
  film: 'M5 4.25h14a2.5 2.5 0 0 1 2.5 2.5v10.5a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1-2.5-2.5V6.75A2.5 2.5 0 0 1 5 4.25ZM10 8.6v6.8l5.5-3.4Z',
  note: 'M5 3h14a2 2 0 0 1 2 2v10.5L15.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM15 21v-6h6M7.5 8h9m-9 4h5.5',
} as const;
type GlyphName = keyof typeof GLYPHS;

const TABS: ReadonlyArray<{ key: NavTab; label: string; icon: GlyphName }> = [
  { key: 'home', label: 'Домой', icon: 'home' },
  { key: 'tasks', label: 'Дела', icon: 'task' },
  { key: 'wishes', label: 'Хочу', icon: 'wish' },
  { key: 'watch', label: 'Смотреть', icon: 'film' },
  { key: 'ideas', label: 'Заметки', icon: 'note' },
];

/** Цвета «＋» и микрофона в покое по макету */
const DOCK_LIGHT = { add: '#1b1d1b', addIcon: '#fffefa', mic: '#fbe4db', micIcon: '#a53221' };
const DOCK_DARK = { add: '#f2f2ec', addIcon: '#141515', mic: '#512f29', micIcon: '#ffb7a7' };

/** Пиктограмма панели; filled — заливка тем же цветом на 14% */
const Glyph = ({ name, color, strokeWidth = 1.85, filled = false }: { name: GlyphName; color: string; strokeWidth?: number; filled?: boolean }) => {
  const { px } = useDensity();
  const side = px(ICON);
  return (
    <Svg width={side} height={side} viewBox="0 0 24 24" fill="none">
      <Path
        d={GLYPHS[name]}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
        fillOpacity={filled ? 0.14 : 1}
      />
    </Svg>
  );
};

/** Иконки панели */
const ICON = 22;

/**
 * Режим «удерживать» кнопку записи: провайдер (app/_layout.tsx по настройке micMode) даёт начало и конец удержания —
 * тогда REC пишет, пока палец на кнопке, и не вызывает onRec. Без провайдера (реестры сверки) — обычное нажатие.
 * onPressOut(true) — палец увели влево или вверх за порог (запись отменить), false — просто отпустили
 */
export type RecButtonHandlers = { onPressIn?: () => void; onPressOut?: (cancelled: boolean) => void };
export const RecButtonContext = createContext<RecButtonHandlers | null>(null);

/** Сдвиг пальца на REC от точки касания, только влево / вверх (UI-поток): окно записи ведёт за ним «‹ ОТМЕНА» */
export type RecDrag = { x: SharedValue<number>; y: SharedValue<number> };

let activeDrag: RecDrag | null = null;
/**
 * Сдвиг пальца на REC, который держат сейчас (или держали последним). Кнопок много (по одной на экран вкладки) —
 * отдаётся та, на которой началось удержание; запись начинается после касания, так что окно записи уже видит её
 */
export const recDrag = (): RecDrag | null => activeDrag;

type Props = {
  active: NavTab;
  onSelect?: (tab: NavTab) => void;
  onRec?: () => void;
  /** «＋» перед микрофоном — создать вручную (дело, хотелку, фильм, тему…); без обработчика кнопка неактивна */
  onAdd?: () => void;
  /** Подпись «＋» для экранного диктора */
  addLabel?: string;
  /** REC нажатым, как при удержании (превью окна записи) */
  recHeld?: boolean;
  style?: StyleProp<ViewStyle>;
};

const RESET = { duration: 120 };

// withTiming по умолчанию учитывает системное уменьшение движения.
const PRESS = { duration: 110 };

/** Квадрат подложек «＋» и микрофона: 40 на 320, 47 на 390 */
const usePlate = () => {
  const { width } = useWindowDimensions();
  const { px } = useDensity();
  const side = Math.min(47, Math.max(40, Math.floor((width - 12) / 7) - 5));
  return { width: px(side), height: px(side) };
};

/** Пиктограмма: при нажатии плавно уменьшается до 0.92 и обратно */
const PressIcon = ({ pressed, children }: { pressed: boolean; children: ReactNode }) => {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withTiming(pressed ? 0.92 : 1, PRESS);
  }, [pressed, scale]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={anim}>{children}</Animated.View>;
};

/** Вид кнопки записи вне панели: размеры подложки и иконки; dock — вид нижней панели */
type FaceProps = { plateStyle?: StyleProp<ViewStyle>; iconSize?: number; dock?: boolean };
/** style — ячейка, contentStyle — её содержимое, children — подпись под микрофоном */
type RecLook = FaceProps & { style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; children?: ReactNode };

/** Микрофон на подложке; on — нажат (удержание), pressed — палец на кнопке */
const VoiceFace = ({ on, pressed, plateStyle, iconSize = ICON, dock = false }: { on: boolean; pressed: boolean } & FaceProps) => {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const plate = usePlate();
  const rest = dark ? DOCK_DARK : DOCK_LIGHT;
  return (
    <View style={[styles.plate, plate, plateStyle, { backgroundColor: on ? c.voice : dock ? rest.mic : c.voiceSoft }]}>
      <PressIcon pressed={pressed}>
        {dock ? (
          <Glyph name="mic" color={on ? c.panel : rest.micIcon} />
        ) : (
          <Icon name="mic" size={iconSize} color={on ? c.panel : c.voice} />
        )}
      </PressIcon>
    </View>
  );
};

/**
 * REC в режиме «удерживать» — жест gesture-handler: касание — начало, отпускание — конец,
 * увёл палец влево или вверх на CANCEL_DRAG — отмена сразу, не дожидаясь отпускания. Сдвиг считается на UI-потоке
 */
const RecHold = memo(function RecHold({ hold, style, contentStyle, children, ...look }: { hold: RecButtonHandlers } & RecLook) {
  const styles = useStyles();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** Удержание уже закончено (отменой) — отпускание не заканчивает его второй раз */
  const ended = useSharedValue(true);
  const [held, setHeld] = useState(false);
  const { onPressIn, onPressOut } = hold;
  /** Ячейка микрофона: на web гасит мышиную эмуляцию после touchend, чтобы click не попал в появившееся затемнение «Отмена» */
  const face = useRef<View>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    type TouchEndLike = { cancelable: boolean; preventDefault: () => void };
    type Listen = (type: string, fn: (e: TouchEndLike) => void, opts: { passive: boolean }) => void;
    const el = face.current as unknown as { addEventListener?: Listen; removeEventListener?: Listen } | null;
    if (!el?.addEventListener || !el.removeEventListener) return;
    const opts = { passive: false };
    const onEnd = (e: TouchEndLike) => {
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchend', onEnd, opts);
    return () => el.removeEventListener?.('touchend', onEnd, opts);
  }, []);

  const gesture = useMemo(() => {
    const drag: RecDrag = { x, y };
    const begin = () => {
      activeDrag = drag;
      setHeld(true);
      onPressIn?.();
    };
    const end = (cancelled: boolean) => {
      setHeld(false);
      onPressOut?.(cancelled);
    };
    return Gesture.Pan()
      .minDistance(0)
      .shouldCancelWhenOutside(false)
      .onBegin(() => {
        x.value = 0;
        y.value = 0;
        ended.value = false;
        scheduleOnRN(begin);
      })
      .onUpdate((e) => {
        if (ended.value) return;
        x.value = Math.min(0, e.translationX);
        y.value = Math.min(0, e.translationY);
        if (cancelDrag(e.translationX, e.translationY)) {
          ended.value = true;
          scheduleOnRN(end, true);
        }
      })
      .onFinalize(() => {
        if (!ended.value) {
          ended.value = true;
          scheduleOnRN(end, false);
        }
        x.value = withTiming(0, RESET);
        y.value = withTiming(0, RESET);
      });
  }, [onPressIn, onPressOut, x, y, ended]);

  return (
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="button" accessibilityLabel="Голосовая команда" accessibilityHint="Удерживайте и говорите" style={style ?? styles.btn}>
        <View ref={face} style={contentStyle ?? styles.face}>
          <VoiceFace on={held} pressed={held} {...look} />
          {children}
        </View>
      </View>
    </GestureDetector>
  );
});

/** Кнопка записи (панель и «Домой»): удержание, если его даёт провайдер, иначе нажатие */
export function RecButton({ onRec, recHeld, ...rest }: { onRec?: () => void; recHeld?: boolean } & RecLook) {
  const styles = useStyles();
  const hold = useContext(RecButtonContext);
  if (hold) return <RecHold hold={hold} {...rest} />;
  const { style, contentStyle, children, ...look } = rest;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Голосовая команда" onPress={onRec} style={style ?? styles.btn}>
      {({ pressed }) => (
        <View style={contentStyle}>
          <VoiceFace on={pressed || !!recHeld} pressed={pressed} {...look} />
          {children}
        </View>
      )}
    </Pressable>
  );
}

/** Нижняя навигация: один ряд из семи равных кнопок — пять разделов, «＋» и микрофон */
export const BottomNav = memo(function BottomNav(props: Props) {
  // На компьютере разделы и запись — в боковой панели (components/DesktopShell)
  return useDesktop() ? null : <BottomNavView {...props} />;
});

const BottomNavView = memo(function BottomNavView({ active, onSelect, onRec, onAdd, addLabel = 'Добавить', recHeld, style }: Props) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const plate = usePlate();
  const dock = dark ? DOCK_DARK : DOCK_LIGHT;
  const activeIndex = TABS.findIndex(({ key }) => key === active);
  return (
    <View style={[styles.bar, { backgroundColor: c.panel, borderTopColor: c.hair }, style, styles.edge]}>
      {TABS.map(({ key, label, icon }) => {
        const on = key === active;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: on, disabled: !onSelect }}
            aria-selected={on}
            disabled={!onSelect}
            onPress={onSelect ? () => onSelect(key) : undefined}
            style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
          >
            {({ pressed }) => (
              <PressIcon pressed={pressed}>
                <Glyph name={icon} color={on ? c.accent : c.muted} strokeWidth={on ? 2 : 1.85} filled={on} />
              </PressIcon>
            )}
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={addLabel}
        accessibilityState={{ disabled: !onAdd }}
        disabled={!onAdd}
        onPress={onAdd}
        style={({ pressed }) => [styles.btn, !onAdd && styles.off, pressed && styles.pressed]}
      >
        {({ pressed }) => (
          <View style={[styles.plate, plate, { backgroundColor: dock.add }]}>
            <PressIcon pressed={pressed}>
              <Glyph name="add" color={dock.addIcon} strokeWidth={2.1} />
            </PressIcon>
          </View>
        )}
      </Pressable>
      <RecButton onRec={onRec} recHeld={recHeld} dock />
      {activeIndex >= 0 ? (
        <View pointerEvents="none" style={styles.stripRow}>
          <View style={[styles.stripCell, { left: `${(activeIndex * 100) / 7}%` as const }]}>
            <View style={[styles.strip, { backgroundColor: c.accent }]} />
          </View>
        </View>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ nav, navButton, px }) => StyleSheet.create({
  /** Высота nav включает разделитель, кнопки navButton по центру; боковые поля по 6 — семь равных ячеек (44 на 320, 54 на 390) */
  bar: { height: nav, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, borderTopWidth: S.hairline },
  /** Поверх внешнего style (left/right: 16) — панель во всю ширину экрана */
  edge: { left: 0, right: 0 },
  btn: { flex: 1, height: navButton, alignItems: 'center', justifyContent: 'center' },
  /** Активная линия — на уровне панели, поверх разделителя: не обрезается кнопкой и не тускнеет при нажатии */
  stripRow: { position: 'absolute', left: 6, right: 6, top: -S.hairline, height: px(3) },
  stripCell: { position: 'absolute', top: 0, width: `${100 / 7}%` as const, alignItems: 'center' },
  strip: { width: px(28), height: px(3) },
  /** Размер — usePlate */
  plate: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  off: { opacity: 0.4 },
  /** Вся ячейка REC (для нативного touchend на web) */
  face: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
}));
