/**
 * Части строки периода (top 104, h 40, зазор 6): крупный заголовок «05—11», приглушённая подпись «ОКТ / 2026»,
 * стрелки назад/вперёд (прижаты вправо) и «СЕГОДНЯ».
 */
import { createContext, memo, useCallback, useContext, useEffect, useId } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from 'react-native';
import { Text, useUiScale } from '@/ui/ScaledText';
import { fonts, radius, IconButton, size as S, useTheme } from '@/ui';
import { GRID, MONTH_GRID } from '@/lib/calendarLayout';
import { MONTHS_GEN, WEEKDAYS, parts } from '../format';
import { controlSize, spacing } from '@/ui/tokens';

export type PeriodSlot = { side: 'left' | 'right'; width: number };
/** Элементы строки периода сообщают свою ширину: по ней решается, есть ли место снеговику */
export const PeriodSlots = createContext<((id: string, slot: PeriodSlot | null) => void) | null>(null);

/** onLayout для элемента строки периода. Важна только ширина: на вебе сдвиг без смены размера не сообщается */
export function usePeriodSlot(side: PeriodSlot['side']) {
  const report = useContext(PeriodSlots);
  const id = useId();
  useEffect(() => () => report?.(id, null), [report, id]);
  return useCallback((e: LayoutChangeEvent) => report?.(id, { side, width: e.nativeEvent.layout.width }), [report, id, side]);
}

/** onPress — заголовок становится кнопкой (месяц → год); без него рендер тот же */
export const PeriodTitle = memo(function PeriodTitle({ text, onPress }: { text: string; onPress?: () => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const scale = useUiScale();
  const narrow = (width < 360 && text.length > 4) || (width < 390 && scale > 100 && text.includes('—'));
  const onLayout = usePeriodSlot('left');
  return (
    <Text
      onLayout={onLayout}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={[styles.title, narrow && styles.titleNarrow, narrow && scale > 100 && (/\d/.test(text) || text.length > 7) && (width < 360 || !text.includes('—')) && styles.titleTight, { color: c.text }]}
    >
      {text}
    </Text>
  );
});

/** Строки: «ОКТ» / «2026»; на узком экране диапазон месяцев переносится: «ОКТ» / «НОЯ» / «2026» */
export const PeriodNote = memo(function PeriodNote({ lines, style }: { lines: readonly string[]; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  const onLayout = usePeriodSlot('left');
  const { width } = useWindowDimensions();
  const scale = useUiScale();
  const stacked = width < 375 || (width < 390 && scale > 100);
  const noteText = lines.join('\n');
  return <Text onLayout={onLayout} style={[styles.note, { color: c.muted }, style]}>{stacked ? noteText.replace('–', '\n') : noteText}</Text>;
});

/** Точка «сегодня», число и под ним месяц с годом: день и список */
export const PeriodDay = memo(function PeriodDay({ day, month, year, today, label }: { day: number; month: string; year: number; today: boolean; label?: string }) {
  const { c } = useTheme();
  const onLayout = usePeriodSlot('left');
  return (
    <View onLayout={onLayout} style={styles.day} {...(label ? { accessible: true, accessibilityRole: 'header', accessibilityLabel: label } : null)}>
      {today ? <View style={[styles.dot, { backgroundColor: c.red }]} /> : null}
      <Text style={[styles.title, { color: c.text }]}>{day}</Text>
      <Text numberOfLines={2} style={[styles.note, { color: c.muted }]}>{`${month}\n${year}`}</Text>
    </View>
  );
});

type NavProps = {
  prevLabel: string;
  nextLabel: string;
  onPrev?: () => void;
  onNext?: () => void;
};

export const PeriodArrows = memo(function PeriodArrows({ prevLabel, nextLabel, onPrev, onNext }: NavProps) {
  const onLayout = usePeriodSlot('right');
  return (
    <View onLayout={onLayout} style={styles.arrows}>
      <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel={prevLabel} onPress={onPrev} />
      <IconButton icon="forward" iconSize={S.iconSmall} accessibilityLabel={nextLabel} onPress={onNext} />
    </View>
  );
});

/** «СЕГОДНЯ»: залита, когда на экране уже сегодняшний день */
export const TodayButton = memo(function TodayButton({ active, onPress }: { active?: boolean; onPress?: () => void }) {
  const onLayout = usePeriodSlot('right');
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Сегодня"
      onPress={onPress}
      accessibilityState={{ selected: !!active }} aria-selected={!!active}
      hitSlop={{ top: 2, bottom: 2 }}
      onLayout={onLayout}
      style={[styles.today, { borderColor: c.border, backgroundColor: active ? c.text : c.panel }]}
    >
      <Text style={[styles.todayText, { color: active ? c.bg : c.text }]}>Сегодня</Text>
    </Pressable>
  );
});

type StripProps = {
  top: number;
  days?: readonly string[];
  selected?: string;
  today?: string;
  /** Полосы через день, как в сетке недели под ними */
  shade?: boolean;
  onOpen?: (date: string) => void;
};

/** Белый на красном — одинаков в обеих темах */
const TODAY_INK = '#FFFFFF';

/** Имена и даты в одних и тех же колонках во всех масштабах. Сегодня — красная, выбранный день — чёрный */
export const WeekStrip = memo(function WeekStrip({ top, days, selected, today, shade, onOpen }: StripProps) {
  const { c } = useTheme();
  return (
    <View style={[styles.strip, { top, height: days ? controlSize[48] : MONTH_GRID.gridTop - MONTH_GRID.weekdaysTop }]}>
      {WEEKDAYS.map((label, i) => {
        const iso = days?.[i];
        const name = <Text style={[styles.label, { color: c.muted }]}>{label}</Text>;
        if (!iso) return <View key={label} style={styles.col}>{name}</View>;
        const { d, m } = parts(iso);
        const on = selected === iso;
        const now = today === iso;
        return (
          <Pressable key={label} style={[styles.col, shade && i % 2 === 1 && { backgroundColor: c.alt }]} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={`${label}, ${d} ${MONTHS_GEN[m - 1]}${now ? ', сегодня' : ''}`} onPress={() => onOpen?.(iso)}>
            {name}
            <View style={[styles.number, on && { backgroundColor: now ? c.red : c.text }]}>
              <Text style={[styles.dayText, { color: on ? (now ? TODAY_INK : c.bg) : now ? c.red : c.text }]}>{String(d).padStart(2, '0')}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0, paddingLeft: GRID.left, paddingRight: GRID.right, flexDirection: 'row' },
  col: { borderTopLeftRadius: radius.compact, borderTopRightRadius: radius.compact, flex: 1, alignItems: 'center' },
  label: { fontFamily: fonts.mono400, fontSize: 9, lineHeight: 18, letterSpacing: 0.54, textTransform: 'uppercase' },
  number: { width: controlSize[26], height: controlSize[24], alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  dayText: { fontFamily: fonts.mono600, fontSize: 15, lineHeight: 20 },
  title: { flexShrink: 1, fontFamily: fonts.sans700, fontSize: 34, lineHeight: 40, letterSpacing: -1.7 },
  titleNarrow: { fontSize: 25, lineHeight: 27, letterSpacing: -1.2 },
  titleTight: { fontSize: 20, letterSpacing: -1.2 },
  note: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 15, letterSpacing: 0.6, textTransform: 'uppercase' },
  day: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  dot: { width: 7, height: 7, borderRadius: 4 },
  arrows: { marginLeft: 'auto', flexDirection: 'row', gap: spacing[6] },
  today: { height: S.iconButton, paddingHorizontal: spacing[9], borderRadius: radius.control, borderWidth: S.border, justifyContent: 'center' },
  todayText: { fontFamily: fonts.mono600, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase' },
});
