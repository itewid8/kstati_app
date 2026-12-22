/** Строка списка дел. Под порядковый номер выбора зарезервировано место в колонке времени. */
import { createDensityStyles } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { TaskKind } from '@/lib/types';
import { Hatch, Icon, KIND_ICON, LONG_PRESS_MS, fonts, useLift, useTheme, type LiftHandler } from '@/ui';

export type TaskRowKind = 'task' | 'plan' | 'step';

type Props = {
  kind: TaskRowKind;
  title: string;
  /** Справа моноширинным: «09:30», «—», «7—9», «СР 06» */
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
  /** Режим выбора: отмечена ли строка (квадрат — выбор, а не «готово»); undefined — выбора нет */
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
  const rowHeight = useRowHeight(compact ? 46 : 60);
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
      aria-checked={picking ? !!props.selected : undefined}
      accessibilityState={picking ? { checked: !!props.selected, disabled: !!props.locked } : undefined}
      onPress={onPress}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      disabled={props.locked || (!onPress && !lift.onLongPress)}
      style={[
        styles.row, { minHeight: rowHeight },
        { paddingLeft: step ? 22 : 6, backgroundColor: props.selected ? c.alt : fill ?? c.bg, borderTopColor: c.hair },
        style,
      ]}
    >
      {hidden ? <Hatch /> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.text }, flash]} />
      {typeof strip === 'string' ? (
        <View style={[styles.strip, { backgroundColor: strip }]} />
      ) : (
        <View style={styles.strip}>
          <View style={[styles.half, { backgroundColor: strip[0] }]} />
          <View style={[styles.half, { backgroundColor: strip[1] }]} />
        </View>
      )}
      <View style={styles.when}>
        {picking && !props.locked ? (
          <View style={[styles.order, { backgroundColor: props.selected ? c.accent : 'transparent', borderColor: props.selected ? c.accent : c.muted }]}>
            {props.selected ? <Text style={[styles.orderText, { color: c.bg }]}>{props.selected}</Text> : null}
          </View>
        ) : <Text numberOfLines={1} style={[styles.time, { color: c.muted }]}>{time}</Text>}
      </View>
      <View style={styles.copy}>
        <View style={styles.titleBox}>
          <Text numberOfLines={2} style={[styles.title, { color: ink }]}>{title}</Text>
          {props.taskType && props.taskType !== 'task' ? <Icon name={KIND_ICON[props.taskType]} size={12} color={c.muted} /> : null}
          {props.repeat ? <Icon name="repeat" size={12} color={c.muted} /> : null}
        </View>
        {props.names ? <Text numberOfLines={1} style={[styles.names, { color: c.muted }]}>{props.names}</Text> : null}
      </View>
      {props.expanded !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.expanded ? 'Свернуть подзадачи' : 'Показать подзадачи'}
          accessibilityState={{ expanded: props.expanded }}
          onPress={props.onExpand}
          disabled={picking}
          style={styles.expand}
        >
          <Icon name={props.expanded ? 'chevronUp' : 'chevronDown'} size={12} color={ink} />
        </Pressable>
      ) : null}
      <Pressable
        accessible={!picking}
        accessibilityRole="checkbox"
        accessibilityLabel={`Выполнено «${title}»`}
        accessibilityState={{ checked: done }} aria-checked={done}
        onPress={onToggle}
        disabled={props.locked}
        style={styles.target}
      >
        <View style={[styles.check, { backgroundColor: done ? c.success : 'transparent', borderColor: done ? c.success : c.muted }]}>
          {done ? <Icon name="check" size={15} color={c.bg} /> : null}
        </View>
      </Pressable>
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { minHeight: hit(46), borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingRight: 0 },
  strip: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2, overflow: 'hidden' },
  half: { flex: 1 },
  // Время и диапазоны дат остаются не мельче 10px. Оставляем просвет до названия.
  when: { width: Math.max(44, px(48)), paddingLeft: px(3), justifyContent: 'center' },
  time: { fontFamily: fonts.sans500, fontSize: 11, fontVariant: ['tabular-nums'] },
  order: { width: px(22), height: px(22), borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontFamily: fonts.sans600, fontSize: 11 },
  copy: { flex: 1, minWidth: 0, paddingVertical: px(8) },
  titleBox: { flexDirection: 'row', alignItems: 'center', gap: px(4) },
  title: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  names: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  target: { width: hit(44), height: hit(44), justifyContent: 'center', alignItems: 'center', marginRight: -8 },
  check: { width: px(19), height: px(19), borderRadius: 6, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  expand: { width: 36, height: hit(44), justifyContent: 'center', alignItems: 'center' },
}));
