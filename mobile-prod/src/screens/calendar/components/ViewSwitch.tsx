/** Общая строка режимов календаря и списка. */
import { memo } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, radius, size as S, SnowCap, space, SunkSprite, type as T, useDesktop, useTheme } from '@/ui';
import type { CalendarView } from '../types';
import { controlSize } from '@/ui/tokens';

/** Что выбрано: список или вид календаря */
export type TasksSwitchValue = 'list' | CalendarView;
export const VIEW_HEIGHT = S.viewSwitch;
/** Поля строки периода и переключателя на телефоне */
export const HEADER_SIDE = space.side;
/** Ширина рисунка снеговика при клетке 1 */
const WEEK_MAN_WIDTH = 27;

const VIEWS: ReadonlyArray<{ key: TasksSwitchValue; label: string }> = [
  { key: 'list', label: 'Список' },
  { key: 'day', label: 'День' },
  { key: 'week', label: 'Неделя' },
  { key: 'month', label: 'Месяц' },
  { key: 'year', label: 'Год' },
];

type Props = {
  value: TasksSwitchValue;
  onChange?: (value: TasksSwitchValue) => void;
  /** Ячейка «ТЕЛ»: есть onTogglePhone — показана, phoneOn — залита */
  phoneOn?: boolean;
  onTogglePhone?: () => void;
  /** Зимой (веб): сугроб на переключателе, на телефоне в нём ещё и снеговик */
  snow?: boolean;
  /** Свободное место в строке периода и его правый край от правого края переключателя: снеговик стоит у стрелок (в неделе — всегда по центру) */
  snowGap?: { width: number; right: number };
  style?: StyleProp<ViewStyle>;
};

export const ViewSwitch = memo(function ViewSwitch({ value, onChange, phoneOn, onTogglePhone, snow, snowGap, style }: Props) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const press = (key: TasksSwitchValue) => (onChange && key !== value ? () => onChange(key) : undefined);
  // Ширина снеговика: 54 при клетке 1.5, 38 при 1.25 и 30 при 1; плюс зазоры
  const gap = snowGap?.width ?? 0;
  const [manCell, manWidth] = width >= 340 && gap >= 58 ? [1.5, 54] : width >= 340 && gap >= 44 ? [1.25, 38] : gap >= 34 ? [1, 30] : [0, 0];
  // В неделе снеговик закреплён по центру переключателя и не зависит от дат и стрелок
  const week = value === 'week';
  const weekX = Math.round((width - 2 * HEADER_SIDE - 2 * S.border - WEEK_MAN_WIDTH) / 2);
  const gapX = Math.round((snowGap?.right ?? 0) + Math.min(8, (gap - manWidth) / 2));
  const narrow = width < 360 && !!onTogglePhone;
  return (
    <View style={[styles.row, { borderColor: c.border, backgroundColor: c.panel }, style]}>
      {VIEWS.map(({ key, label }, i) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={label}
            onPress={press(key)}
            style={[styles.button, i > 0 && styles.next, { borderLeftColor: c.border }, on && { backgroundColor: c.text }]}
          >
            <Text numberOfLines={1} style={[on ? T.tabActive : T.tab, narrow && styles.narrow, { color: on ? c.bg : c.text }]}>{label}</Text>
          </Pressable>
        );
      })}
      {onTogglePhone ? (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: !!phoneOn }} aria-checked={!!phoneOn}
          accessibilityLabel="Календарь телефона"
          onPress={onTogglePhone}
          style={[styles.icon, styles.next, { borderLeftColor: c.border }, phoneOn && { backgroundColor: c.text }]}
        >
          <Icon name="phone" size={16} color={phoneOn ? c.bg : c.text} />
        </Pressable>
      ) : null}
      {snow ? <SnowCap seed={31} inset={S.border} /> : null}
      {snow && !desktop && (week || manCell > 0) ? (
        <SunkSprite kind="man" cell={week ? 1 : manCell} frac={0.25} lip={3} seed={71} side="right" x={week ? weekX : gapX} />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { height: VIEW_HEIGHT, flexDirection: 'row', borderWidth: S.border, borderRadius: radius.control },
  button: { flex: 1, minWidth: 0, borderRadius: radius.control - S.border, alignItems: 'center', justifyContent: 'center' },
  next: { borderLeftWidth: S.border },
  icon: { width: controlSize[40], borderRadius: radius.control - S.border, alignItems: 'center', justifyContent: 'center' },
  narrow: { fontSize: 9, letterSpacing: 0 },
});
