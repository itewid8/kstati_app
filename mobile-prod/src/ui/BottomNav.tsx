import { createDensityStyles, useDensity } from '@/ui/density';
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { cancelDrag } from '@/adapters/voice/recording';
import { Icon } from './Icon';
import { size as S, controlSize, radius, navEdges } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';
import { SnowCap, SunkSprite } from './winter/Winter';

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
export type GlyphName = keyof typeof GLYPHS;

const TABS: ReadonlyArray<{ key: NavTab; label: string; icon: GlyphName }> = [
  { key: 'home', label: 'Домой', icon: 'home' },
  { key: 'tasks', label: 'Дела', icon: 'task' },
  { key: 'wishes', label: 'Хочу', icon: 'wish' },
  { key: 'watch', label: 'Смотреть', icon: 'film' },
  { key: 'ideas', label: 'Заметки', icon: 'note' },
];

/** Пиктограмма панели */
export const Glyph = ({ name, color }: { name: GlyphName; color: string }) => {
  const { px } = useDensity();
  const side = px(ICON);
  return (
    <Svg width={side} height={side} viewBox="0 0 24 24" fill="none">
      <Path d={GLYPHS[name]} stroke={color} strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" />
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

/** Идёт реальная запись (провайдер — app/_layout.tsx): разделы и «＋» заблокированы, REC в панели — «Закончить запись» */
export const RecordingContext = createContext(false);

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
  /** Зимой (веб) кто стоит в сугробе на панели: снеговик справа, ёлки по отступам слева */
  trees?: readonly number[];
  man?: boolean;
  style?: StyleProp<ViewStyle>;
};

const RESET = { duration: 120 };

// withTiming по умолчанию учитывает системное уменьшение движения.
const PRESS = { duration: 110 };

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
  const { px } = useDensity();
  const recording = useContext(RecordingContext) && dock;
  // На панели — красная ячейка с белой (в тёмной теме чёрной) пиктограммой, при записи и удержании — цвета текста
  const lit = recording || on;
  const fill = dock ? (lit ? c.text : c.voice) : lit ? c.voice : c.panel;
  const ink = dock ? (lit ? c.bg : dark ? c.bg : '#FFFFFF') : lit ? c.panel : c.voice;
  return (
    <View style={[dock ? styles.fill : styles.plate, plateStyle, { backgroundColor: fill }]}>
      <PressIcon pressed={pressed && !recording}>
        {recording ? (
          <View style={{ width: px(controlSize[14]), height: px(controlSize[14]), backgroundColor: ink }} />
        ) : dock ? (
          <Glyph name="mic" color={ink} />
        ) : (
          <Icon name="mic" size={iconSize} color={ink} />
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
  /** Палец поднят: отличает отпускание неподвижного пальца (на iOS тоже success=false) от системного прерывания */
  const lifted = useSharedValue(false);
  const recording = useContext(RecordingContext) && !!look.dock;
  const [held, setHeld] = useState(false);
  /** Свежие обработчики через ref: жест не пересоздаётся посреди удержания, когда провайдер обновился */
  const handlers = useRef(hold);
  useEffect(() => {
    handlers.current = hold;
  }, [hold]);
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
      handlers.current.onPressIn?.();
    };
    const end = (cancelled: boolean) => {
      setHeld(false);
      handlers.current.onPressOut?.(cancelled);
    };
    return Gesture.Pan()
      .minDistance(0)
      .shouldCancelWhenOutside(false)
      .onBegin(() => {
        x.value = 0;
        y.value = 0;
        ended.value = false;
        lifted.value = false;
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
      .onTouchesUp(() => {
        lifted.value = true;
      })
      .onFinalize((_e, success) => {
        if (!ended.value) {
          ended.value = true;
          // Система прервала жест, палец не поднимали — запись отменить
          scheduleOnRN(end, !success && !lifted.value);
        }
        x.value = withTiming(0, RESET);
        y.value = withTiming(0, RESET);
      });
  }, [x, y, ended, lifted]);

  return (
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="button" accessibilityLabel={recording ? 'Закончить запись' : 'Голосовая команда'} accessibilityHint={recording ? undefined : 'Удерживайте и говорите'} style={style ?? styles.btn}>
        {/* Касание принимает сама ячейка: иконка меняется с началом и концом записи, и на web вместе с ней терялся конец жеста */}
        <View ref={face} pointerEvents="box-only" style={contentStyle ?? styles.face}>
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
  const recording = useContext(RecordingContext) && !!rest.dock;
  if (hold) return <RecHold hold={hold} {...rest} />;
  const { style, contentStyle, children, ...look } = rest;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Закончить запись' : 'Голосовая команда'} onPress={onRec} style={style ?? styles.btn}>
      {({ pressed }) => (
        <View style={contentStyle ?? styles.face}>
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

const BottomNavView = memo(function BottomNavView({ active, onSelect, onRec, onAdd, addLabel = 'Добавить', recHeld, trees, man, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const recording = useContext(RecordingContext);
  /** На низком экране фигурки закрыли бы последнюю строку списка */
  const tall = useWindowDimensions().height >= 700;
  const cell = { borderLeftColor: c.border };
  return (
    <View style={[styles.bar, { borderColor: c.border, backgroundColor: c.panel }, style, StyleSheet.flatten(style)?.position === 'absolute' && navEdges]}>
      {TABS.map(({ key, label, icon }, i) => {
        const on = key === active;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: on, disabled: !onSelect || recording }}
            aria-selected={on}
            disabled={!onSelect || recording}
            onPress={onSelect ? () => onSelect(key) : undefined}
            style={[styles.btn, i > 0 && styles.next, cell, { backgroundColor: on ? c.text : c.panel }, recording && styles.locked]}
          >
            {({ pressed }) => (
              <PressIcon pressed={pressed}>
                <Glyph name={icon} color={on ? c.bg : c.text} />
              </PressIcon>
            )}
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={addLabel}
        accessibilityState={{ disabled: !onAdd || recording }}
        disabled={!onAdd || recording}
        onPress={onAdd}
        style={[styles.btn, styles.next, cell, !onAdd && styles.off, recording && styles.locked]}
      >
        {({ pressed }) => (
          <PressIcon pressed={pressed}>
            <Glyph name="add" color={c.text} />
          </PressIcon>
        )}
      </Pressable>
      <View style={[styles.btn, styles.next, cell]}>
        <RecButton onRec={onRec} recHeld={recHeld} dock style={styles.fill} />
      </View>
      <SnowCap seed={7} inset={S.border} />
      {tall && trees?.map((x) => <SunkSprite key={x} kind="tree" cell={1.5} frac={0.25} lip={3} seed={x} side="left" x={x} />)}
      {tall && man ? <SunkSprite kind="man" cell={1.5} frac={0.25} lip={3} seed={70} side="right" x={24} /> : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ nav, px }) => StyleSheet.create({
  /** Одна полоса в рамке: пять разделов, «＋» и микрофон — семь равных ячеек */
  bar: { height: nav, flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  btn: { flex: 1, alignSelf: 'stretch', alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  next: { borderLeftWidth: S.border },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  /** Микрофон вне панели */
  plate: { width: px(controlSize[46]), height: px(controlSize[46]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.4 },
  /** Разделы и «＋» во время записи */
  locked: { opacity: 0.42 },
  /** Вся ячейка REC (для нативного touchend на web) */
  face: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
}));
