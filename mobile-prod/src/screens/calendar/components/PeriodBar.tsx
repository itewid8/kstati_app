/**
 * Части строки периода (top 104, h 40, зазор 6): крупный заголовок «05—11», приглушённая подпись «ОКТ / 2026»,
 * стрелки назад/вперёд (прижаты вправо) и «СЕГОДНЯ».
 */
import { memo } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, fonts, useTheme } from '@/ui';
import { GRID, MONTH_GRID } from '@/lib/calendarLayout';
import { MONTHS_GEN, WEEKDAYS, parts } from '../format';

/** onPress — заголовок становится кнопкой (месяц → год); без него рендер тот же */
export const PeriodTitle = memo(function PeriodTitle({ text, onPress }: { text: string; onPress?: () => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <Text
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={[styles.title, { fontSize: width < 360 ? (text.length > 5 ? 21 : 26) : 30, color: c.text }]}
    >
      {text}
    </Text>
  );
});

/** Две строки 10px: «ОКТ» / «2026» */
export const PeriodNote = memo(function PeriodNote({ lines, style }: { lines: readonly string[]; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  return <Text style={[styles.note, { color: c.muted }, style]}>{lines.join('\n')}</Text>;
});

/** «ПН» с красной точкой — выбранный день недели (C-Day) */
export const PeriodWeekday = memo(function PeriodWeekday({ label, today }: { label: string; today: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.weekday}>
      {today ? <View style={[styles.dot, { backgroundColor: c.red, boxShadow: `0 0 6px ${c.glow}` }]} /> : null}
      <Text style={[styles.weekdayText, { color: c.text }]}>{label}</Text>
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
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const arrowStyle = width < 360 ? [styles.arrow, { width: 30 }] : styles.arrow;
  return (
    <View style={styles.arrows}>
      <Pressable accessibilityRole="button" accessibilityLabel={prevLabel} onPress={onPrev} style={arrowStyle}>
        <Icon name="back" size={20} color={c.text} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={nextLabel} onPress={onNext} style={arrowStyle}>
        <Icon name="forward" size={20} color={c.text} />
      </Pressable>
    </View>
  );
});

/** «СЕГОДНЯ»: залита, когда на экране уже сегодняшний день */
export const TodayButton = memo(function TodayButton({ active, onPress }: { active?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Сегодня"
      onPress={onPress}
      accessibilityState={{ selected: !!active }} aria-selected={!!active}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.today, { backgroundColor: c.alt }]}
    >
      <Text style={[styles.todayText, { color: c.text }]}>Сегодня</Text>
    </Pressable>
  );
});

type StripProps = {
  top: number;
  days?: readonly string[];
  selected?: string;
  today?: string;
  onOpen?: (date: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
};

/** Имена и даты в одних и тех же колонках во всех масштабах. */
export const WeekStrip = memo(function WeekStrip({ top, days, selected, today, onOpen, onPrev, onNext }: StripProps) {
  const { c } = useTheme();
  return (
    <View style={[styles.strip, { top, height: days ? 48 : MONTH_GRID.gridTop - MONTH_GRID.weekdaysTop }]}>
      {onPrev ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Предыдущая неделя" style={[styles.edge, { left: 0, width: GRID.left }]} onPress={onPrev}>
          <Icon name="back" size={17} color={c.text} />
        </Pressable>
      ) : null}
      {WEEKDAYS.map((label, i) => {
        const iso = days?.[i];
        const name = <Text style={[styles.label, { color: c.muted }]}>{label}</Text>;
        if (!iso) return <View key={label} style={styles.col}>{name}</View>;
        const { d, m } = parts(iso);
        const on = selected === iso;
        return (
          <Pressable key={label} style={styles.col} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={`${label}, ${d} ${MONTHS_GEN[m - 1]}${today === iso ? ', сегодня' : ''}`} onPress={() => onOpen?.(iso)}>
            {name}
            <View style={[styles.number, on && { backgroundColor: c.text }]}>
              <Text style={[styles.dayText, { color: on ? c.bg : c.text }]}>{d}</Text>
              {iso === today ? <View style={[styles.todayDot, { backgroundColor: c.accent }]} /> : null}
            </View>
          </Pressable>
        );
      })}
      {onNext ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Следующая неделя" style={[styles.edge, { right: 0, width: GRID.right }]} onPress={onNext}>
          <Icon name="forward" size={17} color={c.text} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0, paddingLeft: GRID.left, paddingRight: GRID.right, flexDirection: 'row' },
  edge: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', paddingTop: 2 },
  col: { flex: 1, alignItems: 'center' },
  label: { fontFamily: fonts.mono500, fontSize: 10.5, lineHeight: 20 },
  number: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  todayDot: { position: 'absolute', width: 4, height: 4, right: -5, top: 1, borderRadius: 2 },
  dayText: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  title: { flexShrink: 1, fontFamily: fonts.sans600, lineHeight: 36, letterSpacing: -1.3 },
  note: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13, letterSpacing: 0.8 },
  weekday: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  weekdayText: { fontFamily: fonts.mono600, fontSize: 11, letterSpacing: 0.88 },
  arrows: { marginLeft: 'auto', flexDirection: 'row' },
  arrow: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  today: { height: 36, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center' },
  todayText: { fontFamily: fonts.sans500, fontSize: 13 },
});
