/**
 * Части строки периода (top 104, h 40, зазор 6): крупный заголовок «05—11», приглушённая подпись «ОКТ / 2026»,
 * стрелки назад/вперёд (прижаты вправо) и «СЕГОДНЯ».
 */
import { createContext, memo, useCallback, useContext, useEffect, useId } from 'react';
import { Pressable, useWindowDimensions, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, fonts, type as T, useDesktop, useTheme } from '@/ui';
import { GRID, MONTH_GRID } from '@/lib/calendarLayout';
import { MONTHS_GEN, WEEKDAYS, parts } from '../format';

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
  const onLayout = usePeriodSlot('left');
  return (
    <Text
      onLayout={onLayout}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={[styles.title, { fontSize: width < 360 && text.length > 5 ? 21 : T.h1.fontSize, color: c.text }]}
    >
      {text}
    </Text>
  );
});

/** Две строки: «ОКТ» / «2026» */
export const PeriodNote = memo(function PeriodNote({ lines, style }: { lines: readonly string[]; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const onLayout = usePeriodSlot('left');
  return <Text onLayout={onLayout} style={[desktop ? styles.noteDesktop : styles.note, { color: c.muted }, style]}>{lines.join('\n')}</Text>;
});

/** «ПН» с красной точкой — выбранный день недели (C-Day) */
export const PeriodWeekday = memo(function PeriodWeekday({ label, today }: { label: string; today: boolean }) {
  const { c } = useTheme();
  const onLayout = usePeriodSlot('left');
  return (
    <View onLayout={onLayout} style={styles.weekday}>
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
  const onLayout = usePeriodSlot('right');
  return (
    <View onLayout={onLayout} style={styles.arrows}>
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
  const desktop = useDesktop();
  const onLayout = usePeriodSlot('right');
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Сегодня"
      onPress={onPress}
      accessibilityState={{ selected: !!active }} aria-selected={!!active}
      hitSlop={{ top: 4, bottom: 4 }}
      onLayout={onLayout}
      style={[styles.today, desktop ? styles.todayDesktop : styles.todayMobile, { backgroundColor: c.alt }]}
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

const EDGE_ICON = 17;
/** Центр стрелки недели от края экрана */
const EDGE_CENTER = 26;

/** Стрелка рядом с крайним названием дня; зона нажатия покрывает поле сетки и сам значок */
function edgeOf(inset: number, width: number, desktop: boolean) {
  if (desktop) return { width: inset, icon: (inset - EDGE_ICON) / 2 };
  const labelCenter = inset + (width - GRID.left - GRID.right) / 14;
  // 16 = половина надписи + половина значка + зазор
  const center = width < 360 ? Math.min(EDGE_CENTER, labelCenter - 16) : EDGE_CENTER;
  return { width: Math.max(inset, center + EDGE_ICON / 2), icon: center - EDGE_ICON / 2 };
}

/** Имена и даты в одних и тех же колонках во всех масштабах. */
export const WeekStrip = memo(function WeekStrip({ top, days, selected, today, onOpen, onPrev, onNext }: StripProps) {
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const prevEdge = edgeOf(GRID.left, width, desktop);
  const nextEdge = edgeOf(GRID.right, width, desktop);
  const iconTop = desktop ? 2 : 1.5;
  const { c } = useTheme();
  return (
    <View style={[styles.strip, { top, height: days ? 48 : MONTH_GRID.gridTop - MONTH_GRID.weekdaysTop }]}>
      {onPrev ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Предыдущая неделя" style={[styles.edge, { left: 0, width: prevEdge.width }]} onPress={onPrev}>
          <View style={{ position: 'absolute', top: iconTop, left: prevEdge.icon }}>
            <Icon name="back" size={EDGE_ICON} color={c.text} />
          </View>
        </Pressable>
      ) : null}
      {WEEKDAYS.map((label, i) => {
        const iso = days?.[i];
        const name = <Text style={[styles.label, !desktop && styles.labelCaps, { color: c.muted }]}>{label}</Text>;
        if (!iso) return <View key={label} style={styles.col}>{name}</View>;
        const { d, m } = parts(iso);
        const on = selected === iso;
        return (
          <Pressable key={label} style={styles.col} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
            accessibilityLabel={`${label}, ${d} ${MONTHS_GEN[m - 1]}${today === iso ? ', сегодня' : ''}`} onPress={() => onOpen?.(iso)}>
            {name}
            <View style={[styles.number, desktop && styles.numberDesktop, on && { backgroundColor: c.text }]}>
              <Text style={[styles.dayText, desktop && styles.dayTextDesktop, { color: on ? c.bg : c.text }]}>{d}</Text>
              {iso === today && (desktop || !on) ? <View style={[styles.todayDot, { backgroundColor: c.accent }]} /> : null}
            </View>
          </Pressable>
        );
      })}
      {onNext ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Следующая неделя" style={[styles.edge, { right: 0, width: nextEdge.width }]} onPress={onNext}>
          <View style={{ position: 'absolute', top: iconTop, right: nextEdge.icon }}>
            <Icon name="forward" size={EDGE_ICON} color={c.text} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0, paddingLeft: GRID.left, paddingRight: GRID.right, flexDirection: 'row' },
  edge: { position: 'absolute', top: 0, bottom: 0, zIndex: 1 },
  col: { flex: 1, alignItems: 'center' },
  label: { fontFamily: fonts.mono500, fontSize: 10.5, lineHeight: 20 },
  labelCaps: { textTransform: 'uppercase' },
  number: { width: 24, height: 23, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
  numberDesktop: { height: 24, borderRadius: 6 },
  todayDot: { position: 'absolute', width: 4, height: 4, right: -5, top: 1, borderRadius: 2 },
  dayText: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  dayTextDesktop: { fontFamily: fonts.sans500 },
  title: { ...T.h1, flexShrink: 1 },
  note: { fontFamily: fonts.mono500, fontSize: 10.5, lineHeight: 12, letterSpacing: 0, textTransform: 'uppercase' },
  noteDesktop: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13, letterSpacing: 0.8 },
  weekday: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  weekdayText: { fontFamily: fonts.mono600, fontSize: 11, letterSpacing: 0.88 },
  arrows: { marginLeft: 'auto', flexDirection: 'row' },
  arrow: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  today: { height: 36, borderRadius: 8, justifyContent: 'center' },
  todayMobile: { minWidth: 76, paddingHorizontal: 4, alignItems: 'center' },
  todayDesktop: { paddingHorizontal: 10 },
  todayText: { fontFamily: fonts.sans500, fontSize: 13 },
});
