/** Строка списка дел. Слева квадрат: отметка «сделано» или номер выбора, справа время. */
import { createDensityStyles } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { TaskKind } from '@/lib/types';
import { Checkbox, Hatch, Icon, KIND_ICON, LONG_PRESS_MS, SelectBox, size as S, type as T, useLift, useTheme, type LiftHandler } from '@/ui';
import { spacing, controlSize } from '@/ui/tokens';

export type TaskRowKind = 'task' | 'plan' | 'step';

type Props = {
  kind: TaskRowKind;
  title: string;
  /** Справа: «09:30», «7—9», «СР 06»; «—» — времени нет */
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
  /** Первая в секции: без линии сверху */
  first?: boolean;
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
  const rowHeight = useRowHeight(compact ? S.row : S.row + 12);
  const hasTime = !!time && time !== '—';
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
        styles.row,
        { minHeight: rowHeight, borderTopWidth: props.first ? 0 : S.hairline, borderTopColor: c.hair, backgroundColor: props.selected ? c.bg : fill ?? c.panel },
        step && styles.step,
        style,
      ]}
    >
      {hidden ? <Hatch /> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.text }, flash]} />
      <View style={styles.strip}>
        {(typeof strip === 'string' ? [strip] : strip).map((color, i) => <View key={i} style={[styles.half, { backgroundColor: color }]} />)}
      </View>
      {picking ? (
        <View pointerEvents="none" style={styles.target}>
          {props.locked ? null : <SelectBox selected={!!props.selected} order={props.selected || undefined} done={done} />}
        </View>
      ) : (
        <Checkbox checked={done} onPress={onToggle} accessibilityLabel={`Выполнено «${title}»`} tapWidth={44} tapHeight={44} />
      )}
      <View style={styles.copy}>
        <View style={styles.titleBox}>
          <Text numberOfLines={2} style={[T.rowTitle, styles.title, done && styles.done, { color: ink }]}>{title}</Text>
          {props.taskType && props.taskType !== 'task' ? <Icon name={KIND_ICON[props.taskType]} size={12} color={c.muted} /> : null}
          {props.repeat ? <Icon name="repeat" size={12} color={c.muted} /> : null}
        </View>
        {props.names ? <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>{props.names}</Text> : null}
      </View>
      {hasTime ? <Text numberOfLines={1} style={[T.rowValue, { color: ink }]}>{time}</Text> : null}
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
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: px(spacing[10]) },
  /** Шаг плана сдвинут под название плана */
  step: { paddingLeft: px(spacing[16]) },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  half: { flex: 1 },
  target: { width: hit(controlSize[44]), height: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: px(spacing[2]), paddingVertical: px(spacing[6]), paddingRight: px(spacing[8]) },
  titleBox: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[4]) },
  title: { flexShrink: 1 },
  done: { textDecorationLine: 'line-through' },
  expand: { width: controlSize[40], height: hit(controlSize[44]), marginRight: -px(spacing[10]), justifyContent: 'center', alignItems: 'center' },
}));
