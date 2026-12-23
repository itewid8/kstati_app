/** Строка списка дел. Справа одинаковое место под квадрат выполнения и под номер выбора. */
import { createDensityStyles } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { TaskKind } from '@/lib/types';
import { Hatch, Icon, KIND_ICON, LONG_PRESS_MS, fonts, tint, useLift, useTheme, type LiftHandler } from '@/ui';

export type TaskRowKind = 'task' | 'plan' | 'step';

type Props = {
  kind: TaskRowKind;
  title: string;
  /** Слева от названия: «09:30», «7—9», «СР 06»; «—» — времени нет, колонка скрыта */
  time: string;
  /** Полоса слева: цвет человека; два — общее (верх/низ) */
  strip: string | readonly [string, string];
  /** Заливка строки (план и его шаги); по умолчанию panel */
  fill?: string;
  done: boolean;
  /** Моё дело, скрытое от этой группы, — заштриховано */
  hidden?: boolean;
  /** Тип дела и повтор — значки после названия (приглушённые) */
  taskType?: TaskKind;
  repeat?: boolean;
  onToggle?: () => void;
  /** Режим выбора: порядковый номер, 0 — не выбрана; undefined — выбора нет */
  selected?: number;
  names?: string;
  locked?: boolean;
  /** План: раскрыт ли (подзадачи под ним) — справа стрелка; undefined — стрелки нет */
  expanded?: boolean;
  onExpand?: () => void;
  onPress?: () => void;
  /** Удержание: строка отдаёт своё место в окне и копию (быстрые действия) */
  onLongPress?: LiftHandler;
  style?: StyleProp<ViewStyle>;
};


/** Копия поднятой строки: без разделителя сверху (вокруг — рамка) */
const LIFTED: ViewStyle = { borderTopWidth: 0 };
/** Подсветка строки после отметки: вспышка цветом текста и затухание */
const FLASH = 0.12;
const FLASH_MS = 700;

/** Вспышка при отметке «сделано» (не при первом показе и не при снятии) */
function useDoneFlash(done: boolean) {
  const flash = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!done) return;
    flash.value = FLASH;
    flash.value = withTiming(0, { duration: FLASH_MS });
  }, [done, flash]);
  return useAnimatedStyle(() => ({ opacity: flash.value }));
}

export const TaskRow = memo(function TaskRow(props: Props) {
  const styles = useStyles();
  const { kind, title, time, strip, fill, done, hidden, onToggle, onPress, onLongPress, style } = props;
  const { c } = useTheme();
  const compact = useStore((s) => s.compactLists);
  const rowHeight = useRowHeight(compact && !props.names ? 46 : 60);
  const narrow = useWindowDimensions().width < 360;
  const hasTime = !!time && time !== '—';
  const stripOpacity = done ? 0.45 : 1;
  const picking = props.selected !== undefined;
  const step = kind === 'step';
  const ink = done ? c.muted : c.text;
  const flash = useDoneFlash(done);
  const lift = useLift(onLongPress, 'row', () => <TaskRow {...props} onToggle={undefined} onPress={undefined} onLongPress={undefined} style={[style, LIFTED]} />);
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole={picking ? 'checkbox' : 'button'}
      accessibilityLabel={picking ? `Выбрать «${title}»` : title}
      accessibilityHint={picking && done ? 'Уже выполнено' : undefined}
      aria-checked={picking ? !!props.selected : undefined}
      accessibilityState={picking ? { checked: !!props.selected, disabled: !!props.locked } : undefined}
      onPress={onPress}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      disabled={props.locked || (!onPress && !lift.onLongPress)}
      style={[
        styles.row, { minHeight: rowHeight },
        { paddingLeft: step ? 26 : 10, backgroundColor: props.selected ? tint(c.accent, 0.12) : fill ?? c.bg, borderTopColor: c.hair },
        style,
      ]}
    >
      {hidden ? <Hatch /> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.text }, flash]} />
      {typeof strip === 'string' ? (
        <View style={[styles.strip, { backgroundColor: strip, opacity: stripOpacity }]} />
      ) : (
        <View style={[styles.strip, { opacity: stripOpacity }]}>
          <View style={[styles.half, { backgroundColor: strip[0] }]} />
          <View style={[styles.half, { backgroundColor: strip[1] }]} />
        </View>
      )}
      {hasTime ? (
        <View style={narrow ? styles.whenNarrow : styles.when}>
          <Text numberOfLines={1} style={[styles.time, { color: c.muted }]}>{time}</Text>
        </View>
      ) : null}
      <View style={styles.copy}>
        <View style={styles.titleBox}>
          <Text numberOfLines={2} style={[styles.title, { color: ink }]}>{title}</Text>
          {props.taskType && props.taskType !== 'task' ? <Icon name={KIND_ICON[props.taskType]} size={12} color={c.muted} /> : null}
          {props.repeat ? <Icon name="repeat" size={12} color={c.muted} /> : null}
        </View>
        {props.names ? <Text numberOfLines={1} style={[styles.names, { color: c.muted }]}>{props.names}</Text> : null}
      </View>
      {props.expanded === undefined ? null : picking ? (
        <View pointerEvents="none" style={styles.expand}>
          <Icon name={props.expanded ? 'chevronUp' : 'chevronDown'} size={12} color={c.muted} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.expanded ? 'Свернуть подзадачи' : 'Показать подзадачи'}
          accessibilityState={{ expanded: props.expanded }}
          onPress={props.onExpand}
          style={styles.expand}
        >
          <Icon name={props.expanded ? 'chevronUp' : 'chevronDown'} size={12} color={ink} />
        </Pressable>
      )}
      {picking ? (
        <View pointerEvents="none" style={styles.target}>
          {done ? (
            <View style={[styles.doneMark, { backgroundColor: c.success }]}>
              <Icon name="check" size={11} color="#FFFFFF" />
            </View>
          ) : null}
          {props.locked ? null : (
            <View style={[styles.order, { backgroundColor: props.selected ? c.accent : 'transparent', borderColor: props.selected ? c.accent : c.muted }]}>
              {props.selected ? <Text style={[styles.orderText, { color: c.bg }]}>{props.selected}</Text> : null}
            </View>
          )}
        </View>
      ) : (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Выполнено «${title}»`}
          accessibilityState={{ checked: done }} aria-checked={done}
          onPress={onToggle}
          style={styles.target}
        >
          <View style={[styles.check, { backgroundColor: done ? c.success : 'transparent', borderColor: done ? c.success : c.muted }]}>
            {done ? <Icon name="check" size={13} color="#FFFFFF" /> : null}
          </View>
        </Pressable>
      )}
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { minHeight: hit(46), borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingRight: 0 },
  strip: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2, overflow: 'hidden' },
  half: { flex: 1 },
  // Поле списка + 10 + колонка = название на x81 (390) и x71 (320) при масштабе 100%.
  when: { width: Math.max(44, px(59)), paddingRight: px(4), justifyContent: 'center' },
  whenNarrow: { width: Math.max(44, px(53)), paddingRight: px(4), justifyContent: 'center' },
  time: { fontFamily: fonts.sans500, fontSize: 12, fontVariant: ['tabular-nums'] },
  order: { width: px(22), height: px(22), borderRadius: px(11), borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontFamily: fonts.sans600, fontSize: 11 },
  copy: { flex: 1, minWidth: 0, paddingVertical: px(8) },
  titleBox: { flexDirection: 'row', alignItems: 'center', gap: px(4) },
  title: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  names: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  // Ширина общая для обоих режимов: галочка 14 + просвет 4 + круг 22 + поле 4.
  target: { width: Math.max(44, px(46)), height: Math.max(40, hit(44)), paddingRight: px(4), gap: px(4), flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  doneMark: { width: px(13), height: px(13), borderRadius: 3, justifyContent: 'center', alignItems: 'center' },
  check: { width: px(19), height: px(19), borderRadius: 4, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  expand: { width: 40, height: Math.max(40, hit(44)), justifyContent: 'center', alignItems: 'center' },
}));
