/** Общая строка режимов календаря и списка. */
import { memo } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, SunkSprite, fonts, useDesktop, useTheme } from '@/ui';
import type { CalendarView } from '../types';

/** Что выбрано: список или вид календаря */
export type TasksSwitchValue = 'list' | CalendarView;
export const VIEW_HEIGHT = 42;
/** Поля строки периода и переключателя на телефоне */
export const HEADER_SIDE = 12;

const VIEWS: ReadonlyArray<{ key: CalendarView; label: string }> = [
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
  /** Свободное место в строке периода и его правый край от правого края переключателя: снеговик стоит у стрелок */
  snowGap?: { width: number; right: number };
  style?: StyleProp<ViewStyle>;
};

export const ViewSwitch = memo(function ViewSwitch({ value, onChange, phoneOn, onTogglePhone, snow, snowGap, style }: Props) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const fontSize = width < 360 ? (onTogglePhone ? 11 : 12) : 13;
  const press = (key: TasksSwitchValue) => (onChange && key !== value ? () => onChange(key) : undefined);
  const listOn = value === 'list';
  const listWidth = desktop || (width < 360 && onTogglePhone) ? 40 : 46;
  const flexOf = (key: CalendarView) =>
    desktop ? (key === 'week' ? 1.22 : key === 'year' ? 0.82 : 1) : key === 'year' ? 0.71 : 1;
  // Ширина снеговика: 38 при клетке 1.25 и 30 при клетке 1; плюс зазоры
  const gap = snowGap?.width ?? 0;
  const manCell = width >= 340 && gap >= 44 ? 1.25 : gap >= 34 ? 1 : 0;
  return (
    <View style={[styles.row, desktop && styles.rowDesktop, { backgroundColor: c.alt }, style]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: listOn }} aria-selected={listOn}
        accessibilityLabel="Список"
        onPress={press('list')}
        style={[styles.button, { width: listWidth }, listOn && { backgroundColor: c.text }]}
      >
        <Icon name="bullets" size={18} color={listOn ? c.bg : c.muted} />
      </Pressable>
      {VIEWS.map(({ key, label }) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={label}
            onPress={press(key)}
            style={[styles.button, { flex: flexOf(key) }, on && { backgroundColor: c.text }]}
          >
            <Text numberOfLines={1} style={{ fontFamily: fonts.sans500, fontSize, color: on ? c.bg : c.muted }}>{label}</Text>
          </Pressable>
        );
      })}
      {onTogglePhone ? (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: !!phoneOn }} aria-checked={!!phoneOn}
          accessibilityLabel="Календарь телефона"
          onPress={onTogglePhone}
          style={[styles.button, styles.icon, phoneOn && { backgroundColor: c.text }]}
        >
          <Icon name="phone" size={18} color={phoneOn ? c.bg : c.muted} />
        </Pressable>
      ) : null}
      {snow && !desktop && manCell > 0 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <SunkSprite kind="man" cell={manCell} frac={0.22} lip={3} seed={71} side="right" x={Math.round((snowGap?.right ?? 0) + Math.min(8, (gap - (manCell === 1 ? 30 : 38)) / 2))} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { height: VIEW_HEIGHT, flexDirection: 'row', padding: 3, borderRadius: 9 },
  rowDesktop: { height: 40 },
  button: { minWidth: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  icon: { width: 40 },
});
