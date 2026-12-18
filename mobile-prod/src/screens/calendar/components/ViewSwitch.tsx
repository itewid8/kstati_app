/**
 * Переключатель «Дела»: ≡ (список) | ДЕНЬ | НЕДЕЛЯ | МЕСЯЦ | ГОД — одна строка в списке и в календаре.
 * Рамки встык (margin-left −1.5), высота 28; «≡» — узкая клетка с иконкой.
 * В календаре справа — «ТЕЛ»: слой событий календаря телефона (залита — показан).
 */
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, SnowCap, SunkSprite, fonts, size as S, useDesktop, useTheme } from '@/ui';
import type { CalendarView } from '../types';

/** Что выбрано: список или вид календаря */
export type TasksSwitchValue = 'list' | CalendarView;

const VIEWS: ReadonlyArray<{ key: CalendarView; label: string }> = [
  { key: 'day', label: 'ДЕНЬ' },
  { key: 'week', label: 'НЕДЕЛЯ' },
  { key: 'month', label: 'МЕСЯЦ' },
  { key: 'year', label: 'ГОД' },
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
  const press = (key: TasksSwitchValue) => (onChange && key !== value ? () => onChange(key) : undefined);
  const listOn = value === 'list';
  return (
    <View style={[styles.row, style]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: listOn }}
        accessibilityLabel="Список"
        onPress={press('list')}
        style={[styles.list, { borderColor: c.border, backgroundColor: listOn ? c.text : c.panel }]}
      >
        <Icon name="list" size={S.iconSmall} color={listOn ? c.bg : c.text} />
      </Pressable>
      {VIEWS.map(({ key, label }) => {
        const on = key === value;
        return (
          <View key={key} style={styles.cell}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
              onPress={press(key)}
              style={[styles.button, styles.overlap, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }]}
            >
              <Text numberOfLines={1} style={[on ? styles.labelOn : styles.label, { color: on ? c.bg : c.text }]}>
                {label}
              </Text>
            </Pressable>
          </View>
        );
      })}
      {onTogglePhone ? (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: !!phoneOn }}
          accessibilityLabel="Календарь телефона"
          onPress={onTogglePhone}
          style={[styles.phone, styles.overlap, { borderColor: c.border, backgroundColor: phoneOn ? c.text : c.panel }]}
        >
          <Text numberOfLines={1} style={[phoneOn ? styles.labelOn : styles.label, { color: phoneOn ? c.bg : c.text }]}>
            ТЕЛ
          </Text>
        </Pressable>
      ) : null}
      {snow ? <SnowCap seed={31} /> : null}
      {snow && !desktop ? <SunkSprite kind="man" cell={1.5} frac={0.22} lip={3} seed={71} side="right" x={104} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { height: S.viewSwitch, flexDirection: 'row' },
  list: { width: 40, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  cell: { flex: 1, minWidth: 0 },
  phone: { width: 44, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  button: { flex: 1, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  overlap: { marginLeft: -S.border },
  label: { fontFamily: fonts.mono400, fontSize: 10.5, letterSpacing: 0.84 },
  labelOn: { fontFamily: fonts.mono600, fontSize: 10.5, letterSpacing: 0.84 },
});
