/** Общая строка режимов календаря и списка. */
import { memo } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, SunkSprite, fonts, useDesktop, useTheme } from '@/ui';
import type { CalendarView } from '../types';

/** Что выбрано: список или вид календаря */
export type TasksSwitchValue = 'list' | CalendarView;
export const VIEW_HEIGHT = 40;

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
  style?: StyleProp<ViewStyle>;
};

export const ViewSwitch = memo(function ViewSwitch({ value, onChange, phoneOn, onTogglePhone, snow, style }: Props) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const fontSize = width < 360 ? (onTogglePhone ? 11 : 12) : 13;
  const press = (key: TasksSwitchValue) => (onChange && key !== value ? () => onChange(key) : undefined);
  const listOn = value === 'list';
  return (
    <View style={[styles.row, { backgroundColor: c.alt }, style]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: listOn }} aria-selected={listOn}
        accessibilityLabel="Список"
        onPress={press('list')}
        style={[styles.button, styles.icon, listOn && { backgroundColor: c.text }]}
      >
        <Icon name="list" size={18} color={listOn ? c.bg : c.muted} />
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
            style={[styles.button, { flex: key === 'week' ? 1.22 : key === 'year' ? 0.82 : 1 }, on && { backgroundColor: c.text }]}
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
      {snow && !desktop && value === 'week' && width >= 320 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <SunkSprite kind="man" cell={width < 340 ? 1 : 1.5} frac={0.22} lip={3} seed={71} side="right" x={Math.round(width / 2) - (width < 340 ? 31 : 38)} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { height: VIEW_HEIGHT, flexDirection: 'row', padding: 3, borderRadius: 9 },
  button: { minWidth: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  icon: { width: 40 },
});
