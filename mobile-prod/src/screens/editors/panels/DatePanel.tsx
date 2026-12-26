/**
 * Выбор даты и времени внутри раскрытой строки «КОГДА» (C-EditDate) и «ПЕРИОД» (C-EditPeriod, C-EditYear):
 * месяц с колесом времени или год из 12 мини-месяцев (тогда без колеса).
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { IsoDate } from '@/lib/calendarLayout';
import type { PersonColor } from '@/lib/types';
import { size as S, useTheme } from '@/ui';
import { useDensity } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { MonthCalendar } from '../components/MonthCalendar';
import { TimeWheel, type TimeValue } from '../components/TimeWheel';
import { ET } from '../components/text';
import { YearPicker } from '../components/YearPicker';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type DateView = 'month' | 'year';

export type DatePickerProps = {
  view: DateView;
  year: number;
  /** 0 — январь */
  month: number;
  today?: IsoDate | null;
  /** Один выбранный день (дело) */
  selected?: IsoDate | null;
  /** Диапазон (план): концы инвертированы, середина — цветом человека */
  range?: { start: IsoDate; end: IsoDate; color: PersonColor } | null;
  time: TimeValue;
  noTime: boolean;
  /** Шаг минут колеса, по умолчанию 5 */
  minuteStep?: number;

  onSelectDay?: (iso: IsoDate) => void;
  /** Листать месяц (в виде месяца) или год (в виде года): −1 / +1 */
  onShift?: (dir: -1 | 1) => void;
  /** Месяц ⇄ год: тап по «ОКТЯБРЬ 2026 ⌄» / «2026 ⌃» */
  onToggleView?: () => void;
  onSelectMonth?: (month: number) => void;
  onChangeTime?: (time: TimeValue) => void;
  onToggleNoTime?: () => void;
};

export const DatePicker = memo(function DatePicker(p: DatePickerProps) {
  const { c, person } = useTheme();
  const { px } = useDensity();
  const { width } = useWindowDimensions();
  const range = p.range ? { start: p.range.start, end: p.range.end, color: person(p.range.color) } : null;
  const prev = p.onShift ? () => p.onShift?.(-1) : undefined;
  const next = p.onShift ? () => p.onShift?.(1) : undefined;

  if (p.view === 'year') {
    return (
      <YearPicker
        year={p.year}
        month={p.month}
        today={p.today}
        selected={p.selected}
        range={range}
        onSelectMonth={p.onSelectMonth}
        onPrevYear={prev}
        onNextYear={next}
        onCollapse={p.onToggleView}
      />
    );
  }
  return (
    <View style={[styles.panel, { backgroundColor: c.panel, borderColor: c.border, padding: px(spacing[8]) }]}>
      <MonthCalendar
        year={p.year}
        month={p.month}
        today={p.today}
        selected={p.selected}
        range={range}
        onSelectDay={p.onSelectDay}
        onPrevMonth={prev}
        onNextMonth={next}
        onOpenYear={p.onToggleView}
      />
      <View style={[styles.divider, { backgroundColor: c.hair, marginVertical: px(spacing[8]) }]} />
      <View style={[styles.timeRow, { gap: px(spacing[8]) }]}>
        <View style={styles.wheel}>
          <TimeWheel
            sheet
            hour={p.time.hour}
            minute={p.time.minute}
            step={p.minuteStep}
            dimmed={p.noTime}
            onChange={p.onChangeTime}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Без времени"
          accessibilityState={{ selected: p.noTime }}
          onPress={p.onToggleNoTime}
          style={[styles.noTime, { width: width < 360 ? 92 : 104, borderColor: c.border, backgroundColor: p.noTime ? c.text : c.panel }]}
        >
          <Text numberOfLines={1} style={[ET.noTime, { color: p.noTime ? c.bg : c.text }]}>
            Без времени
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  panel: { borderRadius: radius.section, borderWidth: S.border },
  divider: { height: 1 },
  timeRow: { flexDirection: 'row', alignItems: 'center' },
  wheel: { flex: 1, minWidth: 0 },
  noTime: { height: controlSize[40], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
});
