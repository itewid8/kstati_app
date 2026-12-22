import { createDensityStyles, useDensity } from '@/ui/density';
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { cancelDrag } from '@/adapters/voice/recording';
import { Icon, type IconName } from './Icon';
import { size as S } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';

export type NavTab = 'home' | 'tasks' | 'wishes' | 'watch' | 'ideas';

const TABS: ReadonlyArray<{ key: NavTab; label: string; icon: IconName }> = [
  { key: 'home', label: 'Домой', icon: 'home' },
  { key: 'tasks', label: 'Дела', icon: 'calendar' },
  { key: 'wishes', label: 'Хочу', icon: 'gift' },
  { key: 'watch', label: 'Смотреть', icon: 'play' },
  { key: 'ideas', label: 'Заметки', icon: 'note' },
];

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

/** Вид кнопки записи вне панели: размеры подложки и иконки */
type FaceProps = { plateStyle?: StyleProp<ViewStyle>; iconSize?: number };
/** style — ячейка, contentStyle — её содержимое, children — подпись под микрофоном */
type RecLook = FaceProps & { style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; children?: ReactNode };

/** Микрофон на подложке; on — нажат (удержание), pressed — палец на кнопке */
const VoiceFace = ({ on, pressed, plateStyle, iconSize = ICON }: { on: boolean; pressed: boolean } & FaceProps) => {
  const styles = useStyles();
  const { c } = useTheme();
  const plate = usePlate();
  return (
    <View style={[styles.plate, plate, plateStyle, { backgroundColor: on ? c.voice : c.voiceSoft }]}>
      <PressIcon pressed={pressed}>
        <Icon name="mic" size={iconSize} color={on ? c.panel : c.voice} />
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
  const { c } = useTheme();
  const plate = usePlate();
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
              <>
                {on ? <View style={[styles.strip, { backgroundColor: c.accent }]} /> : null}
                <PressIcon pressed={pressed}>
                  <Icon name={icon} size={ICON} color={on ? c.accent : c.muted} />
                </PressIcon>
              </>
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
          <View style={[styles.plate, plate, { backgroundColor: c.text }]}>
            <PressIcon pressed={pressed}>
              <Icon name="plus" size={ICON} color={c.panel} />
            </PressIcon>
          </View>
        )}
      </Pressable>
      <RecButton onRec={onRec} recHeld={recHeld} />
    </View>
  );
});

const useStyles = createDensityStyles(({ nav, navButton }) => StyleSheet.create({
  /** 61 с разделителем: кнопки 52 по центру, поля по 6 — семь равных ячеек (44 на 320, 54 на 390) */
  bar: { height: nav, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, borderTopWidth: S.hairline },
  /** Поверх внешнего style (left/right: 16) — панель во всю ширину экрана */
  edge: { left: 0, right: 0 },
  btn: { flex: 1, height: navButton, alignItems: 'center', justifyContent: 'center' },
  strip: { position: 'absolute', top: 0, width: 27, height: 3 },
  /** Размер — usePlate */
  plate: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  off: { opacity: 0.4 },
  /** Вся ячейка REC (для нативного touchend на web) */
  face: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
}));
