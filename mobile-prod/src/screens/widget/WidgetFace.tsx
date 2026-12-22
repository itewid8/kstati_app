/**
 * Превью Android-виджета в настройках.
 *
 *   1×1 — REC;  2×1 — ближайшее дело и REC;  2×2 — шапка и дела строкой (день справа);
 *   4×2, 4×4 — шапка и дела по дням (подпись дня, строка: полоса людей, название, время).
 */
import { memo, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts } from '@/ui';

export const WIDGET = {
  radius: 14,
  pad: 10,
  /** Высота шапки вместе с разделителем */
  header: 36,
  day: 16,
  row: 20,
  /** Вертикальный отступ под шапкой */
  stackGap: 4,
  strip: 3,
} as const;

/** Дело в 2×2 */
const STACK = { row: 26, gap: 6 } as const;
/** С этой высоты превью считается 4×4: строки плотнее */
const DENSE_FROM = 230;
const daysMetrics = (height: number) => (height >= DENSE_FROM ? { row: 19, gap: 3 } : { row: WIDGET.row, gap: 4 });
const REC_H = 26;
const TODAY_BG = '#c8392c';

import type { FaceColors } from '@/lib/widgetData';

export type { FaceColors };

/** Полоса людей: один цвет или два (верх / низ) */
export type FaceStrip = readonly string[];
export type FaceRow = { key: string; title: string; time: string; strip: FaceStrip; done?: boolean };
export type FaceDay = { key: string; label: string; rows: readonly FaceRow[] };
/** Строка 2×2 / 2×1: название и под ним день и время одной подписью */
export type FaceItem = { key: string; title: string; when: string; strip: FaceStrip };
export type FaceHeader = { label: string; weekday: string; day: string };

const Strip = memo(function Strip({ colors }: { colors: FaceStrip }) {
  return (
    <View style={styles.strip}>
      {colors.map((c, i) => (
        <View key={i} style={[styles.stripPart, { backgroundColor: c }]} />
      ))}
    </View>
  );
});

/** Кнопка REC: капсула «● REC», без подписи — круг. Заливка не зависит от прозрачности фона виджета */
export const RecCapsule = memo(function RecCapsule({ h, label, c }: { h: number; label: boolean; c: FaceColors }) {
  return (
    <View
      style={[
        styles.capsule,
        {
          height: h,
          borderRadius: h / 2,
          width: label ? undefined : h,
          paddingHorizontal: label ? 8 : 0,
          backgroundColor: c.recFill,
          borderColor: c.recBorder,
        },
      ]}
    >
      <View style={styles.dotBox}>
        <View style={[styles.glow, { backgroundColor: c.recGlow }]} />
        <View style={[styles.dot, { backgroundColor: c.recDot }]} />
      </View>
      {label ? <Text allowFontScaling={false} style={[styles.recLabel, { color: c.recInk }]}>REC</Text> : null}
    </View>
  );
});

export const FaceSurface = memo(function FaceSurface({
  width,
  height,
  c,
  children,
  style,
}: {
  width: number;
  height: number;
  c: FaceColors;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.surface, { width, height, backgroundColor: c.card }, style]}>{children}</View>;
});

/** Шапка: группа, день недели, число и круглая кнопка REC */
const Header = memo(function Header({ h, c }: { h: FaceHeader; c: FaceColors }) {
  return (
    <View style={[styles.header, { backgroundColor: c.headBg }]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.headLabel, { color: c.headInk }]}>
        {h.label}
      </Text>
      <Text allowFontScaling={false} style={[styles.headWeekday, { color: c.headMuted }]}>{h.weekday}</Text>
      <View style={styles.today}>
        <Text allowFontScaling={false} style={styles.todayText}>{h.day}</Text>
      </View>
      {c.showRec ? <RecCapsule h={REC_H} label={false} c={c} /> : null}
      <View style={[styles.divider, { backgroundColor: c.text }]} />
    </View>
  );
});

const DayLabel = memo(function DayLabel({ label, c }: { label: string; c: FaceColors }) {
  return (
    <View style={styles.day}>
      <Text allowFontScaling={false} style={[styles.dayText, { color: c.muted }]}>{label}</Text>
    </View>
  );
});

/** Дело — одна строка: полоса людей, название, справа время (small — 2×2: мельче, время с днём приглушено) */
const Row = memo(function Row({ r, c, height, small = false }: { r: FaceRow; c: FaceColors; height: number; small?: boolean }) {
  return (
    <View style={[styles.row, { height }]}>
      <Strip colors={r.strip} />
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.title,
          small ? styles.titleSmall : { lineHeight: height },
          { color: r.done ? c.muted : c.text },
          r.done ? styles.done : null,
        ]}
      >
        {r.title}
      </Text>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.time, { color: small ? c.day : c.time }]}>{r.time}</Text>
    </View>
  );
});

/**
 * Сколько дел целиком влезает под шапку: дни и строки сверху вниз, с промежутками, пока есть место.
 * cut — влезли не все
 */
export function fitDays(days: readonly FaceDay[], height: number): { days: FaceDay[]; cut: boolean } {
  const { row, gap } = daysMetrics(height);
  let room = height - WIDGET.header - WIDGET.stackGap * 2;
  const out: FaceDay[] = [];
  let total = 0;
  let shown = 0;
  for (const d of days) {
    total += d.rows.length;
    const rows: FaceRow[] = [];
    for (const r of d.rows) {
      // Перед первой строкой дня идёт его подпись, а перед подписью не первого дня — ещё один промежуток
      const need = gap + row + (rows.length === 0 ? WIDGET.day + (out.length ? gap : 0) : 0);
      if (need > room) break;
      room -= need;
      rows.push(r);
    }
    shown += rows.length;
    if (rows.length) out.push({ ...d, rows });
    if (rows.length < d.rows.length) break;
  }
  return { days: out, cut: shown < total || out.length < days.length };
}

/** 4×2 и 4×4: шапка и дела по дням, сколько влезет целиком; fade — погасить низ */
export const FaceDays = memo(function FaceDays(props: {
  width: number;
  height: number;
  c: FaceColors;
  header: FaceHeader;
  days: readonly FaceDay[];
  fade?: boolean;
  empty?: string;
  style?: ViewStyle;
}) {
  const { width, height, c, header, fade, empty, style } = props;
  const { days } = fitDays(props.days, height);
  const { row, gap } = daysMetrics(height);
  return (
    <FaceSurface width={width} height={height} c={c} style={[styles.flush, style]}>
      <Header h={header} c={c} />
      {days.length === 0 ? (
        <Empty text={empty ?? 'Дел нет'} c={c} />
      ) : (
        <View style={[styles.body, { gap }]}>
          {days.map((d) => (
            <View key={d.key} style={{ gap }}>
              <DayLabel label={d.label} c={c} />
              {d.rows.map((r) => (
                <Row key={r.key} r={r} c={c} height={row} />
              ))}
            </View>
          ))}
        </View>
      )}
      {fade ? <Fade c={c} /> : null}
    </FaceSurface>
  );
});

/** Пустое состояние по центру места под шапкой */
const Empty = memo(function Empty({ text, c }: { text: string; c: FaceColors }) {
  return (
    <View style={styles.empty}>
      <Text allowFontScaling={false} style={[styles.emptyText, { color: c.muted }]}>{text}</Text>
    </View>
  );
});

/** Низ гаснет в цвет поверхности: 28px, восемь ступеней прозрачности (без градиентной библиотеки) */
const Fade = memo(function Fade({ c }: { c: FaceColors }) {
  return (
    <View style={styles.fade} pointerEvents="none">
      {[0.06, 0.18, 0.31, 0.44, 0.56, 0.69, 0.81, 0.94].map((a) => (
        <View key={a} style={[styles.fadeStep, { backgroundColor: c.card, opacity: a }]} />
      ))}
    </View>
  );
});

/** 2×2: шапка и дела строкой, сколько влезет целиком */
export const FaceStack = memo(function FaceStack(props: {
  width: number;
  height: number;
  c: FaceColors;
  header: FaceHeader;
  items: readonly FaceItem[];
  style?: ViewStyle;
}) {
  const { width, height, c, header, items, style } = props;
  const room = height - WIDGET.header - WIDGET.stackGap - WIDGET.pad;
  const count = Math.max(0, Math.floor((room + STACK.gap) / (STACK.row + STACK.gap)));
  return (
    <FaceSurface width={width} height={height} c={c} style={[styles.flush, style]}>
      <Header h={header} c={c} />
      {items.length === 0 ? (
        <Empty text="Дел нет" c={c} />
      ) : (
        <View style={[styles.body, styles.stack]}>
          {items.slice(0, count).map((r) => (
            <Row key={r.key} r={{ key: r.key, title: r.title, time: r.when, strip: r.strip }} c={c} height={STACK.row} small />
          ))}
        </View>
      )}
    </FaceSurface>
  );
});

/** 2×1: ближайшее дело (название до двух строк, под ним время) и REC */
export const FaceNext = memo(function FaceNext(props: { width: number; height: number; c: FaceColors; item: FaceItem | null; style?: ViewStyle }) {
  const { width, height, c, item, style } = props;
  return (
    <FaceSurface width={width} height={height} c={c} style={[styles.nextSurface, style]}>
      <View style={styles.next}>
        {item ? (
          <View style={styles.nextText}>
            <Strip colors={item.strip} />
            <Text allowFontScaling={false} numberOfLines={2} ellipsizeMode="tail" style={[styles.nextTitle, { color: c.text }]}>
              {item.title}
            </Text>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.time, { color: c.day }]}>{item.when}</Text>
          </View>
        ) : (
          <Empty text="Дел нет" c={c} />
        )}
        {c.showRec ? <RecCapsule h={REC_H} label c={c} /> : null}
      </View>
    </FaceSurface>
  );
});

/** 1×1: только REC */
export const FaceRec = memo(function FaceRec(props: { size: number; c: FaceColors; style?: ViewStyle }) {
  const { size, c, style } = props;
  return (
    <FaceSurface width={size} height={size} c={c} style={[styles.flush, style]}>
      <View style={styles.center}>
        <RecCapsule h={REC_H} label c={c} />
      </View>
    </FaceSurface>
  );
});

const styles = StyleSheet.create({
  surface: { borderRadius: WIDGET.radius, overflow: 'hidden', padding: WIDGET.pad },
  flush: { padding: 0 },
  header: {
    height: WIDGET.header,
    paddingHorizontal: WIDGET.pad,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  divider: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, opacity: 0.08 },
  headLabel: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 12 },
  headWeekday: { fontFamily: fonts.mono500, fontSize: 11 },
  today: { width: 22, height: 22, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: TODAY_BG },
  todayText: { fontFamily: fonts.sans600, fontSize: 12, lineHeight: 16, includeFontPadding: false, color: '#FFFFFF' },
  body: { paddingVertical: WIDGET.stackGap, paddingHorizontal: WIDGET.pad },
  stack: { paddingBottom: WIDGET.pad, gap: STACK.gap },
  capsule: { borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  // Свечение — кольцо 3 вокруг точки, как box-shadow: места в раскладке не занимает
  dotBox: { width: 9, height: 9 },
  glow: { position: 'absolute', left: -3, top: -3, width: 15, height: 15, borderRadius: 7.5 },
  dot: { width: 9, height: 9, borderRadius: 4.5 },
  recLabel: { fontFamily: fonts.mono600, fontSize: 11, letterSpacing: 0.4 },
  day: { height: WIDGET.day, justifyContent: 'center' },
  dayText: { fontFamily: fonts.sans500, fontSize: 11, lineHeight: 16, includeFontPadding: false },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: WIDGET.strip + 8 },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: WIDGET.strip },
  stripPart: { flex: 1 },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 13, includeFontPadding: false },
  titleSmall: { fontSize: 12, lineHeight: 16 },
  done: { textDecorationLine: 'line-through' },
  time: { fontFamily: fonts.mono500, fontSize: 11, includeFontPadding: false },
  empty: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.sans500, fontSize: 13, textAlign: 'center' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 28 },
  fadeStep: { flex: 1 },
  nextSurface: { padding: 9 },
  next: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  nextText: { flex: 1, minWidth: 0, paddingLeft: WIDGET.strip + 8, gap: 3 },
  nextTitle: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16, includeFontPadding: false },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
