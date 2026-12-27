/** Общая строка режимов календаря и списка. */
import { memo } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, radius, size as S, SnowCap, SunkSprite, type as T, useDesktop, useTheme } from '@/ui';
import type { CalendarView } from '../types';
import { controlSize } from '@/ui/tokens';

/** Что выбрано: список или вид календаря */
export type TasksSwitchValue = 'list' | CalendarView;
export const VIEW_HEIGHT = S.viewSwitch;
/** Ширина рисунка снеговика при клетке 1 */
const MAN_WIDTH = 27;
/** Подъём снеговика вместе с его сугробом: верх рисунка — у низа кнопки «Сегодня» */
const MAN_LIFT = 6;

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
  style?: StyleProp<ViewStyle>;
};

export const ViewSwitch = memo(function ViewSwitch({ value, onChange, phoneOn, onTogglePhone, snow, style }: Props) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const press = (key: TasksSwitchValue) => (onChange && key !== value ? () => onChange(key) : undefined);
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
      {snow && !desktop ? (
        <View pointerEvents="none" style={styles.man}>
          <SunkSprite kind="man" cell={1} frac={0.25} lip={3} seed={71} side="left" x={0} />
        </View>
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
  /** Центр переключателя без замеров: одинаково во всех режимах с первого кадра */
  man: { position: 'absolute', top: -MAN_LIFT, left: '50%', marginLeft: -MAN_WIDTH / 2, width: MAN_WIDTH, height: VIEW_HEIGHT },
});
