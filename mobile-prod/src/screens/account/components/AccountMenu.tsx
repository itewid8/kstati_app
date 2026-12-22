import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import type { ReactNode } from 'react';
import { useWindowDimensions, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fonts, Icon, useTheme } from '@/ui';

const glyphs = {
  waves: 'M2 10v4M7 5v14M12 2v20M17 7v10M22 10v4',
  cloud: 'M7 18H6a4.5 4.5 0 0 1-.3-9A6.5 6.5 0 0 1 18.2 10 4 4 0 0 1 18 18h-1M8.5 14l2.5 2.5 5-5',
  queued: 'M7 18H6a4.5 4.5 0 0 1-.3-9A6.5 6.5 0 0 1 18.2 10 4 4 0 0 1 18 18h-1M12 20V11M8.5 14.5 12 11l3.5 3.5',
  offline: 'M3 3l18 18M5.8 9a4.5 4.5 0 0 0 .2 9h9M9 5q6-3 9 5a4 4 0 0 1 3 6',
  exit: 'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
  theme: 'M12 21a9 9 0 1 1 9-9c0 2-1 3-3 3h-3a2 2 0 0 0-2 3c1 2 .5 3-1 3ZM7 11h.3M9 7.6h.3M13.4 7h.3M17 10h.3',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',
  chart: 'M4 20V9m8 11V4m8 16v-7',
  widget: 'M3 4h18v16H3zM3 10h18M11 10v10',
  feedback: 'M3 4h18v13H9l-6 4zM8 9h8m-8 4h5',
  mail: 'M2 5h20v14H2zM3 6l9 7 9-7',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
};
type Glyph = keyof typeof glyphs | 'filter' | 'trash' | 'lock' | 'mic' | 'bell' | 'calendar' | 'note' | 'bug' | 'help';
function Mark({ name, color, size = 21, strokeWidth }: { name: Glyph; color: string; size?: number; strokeWidth?: number }) {
  const { px } = useDensity();
  if (!(name in glyphs)) return <Icon name={name as Exclude<Glyph, keyof typeof glyphs>} color={color} size={size} strokeWidth={strokeWidth ?? 1.75} />;
  return (
    <Svg width={px(size)} height={px(size)} viewBox="0 0 24 24">
      <Path d={glyphs[name as keyof typeof glyphs]} fill="none" stroke={color} strokeWidth={strokeWidth ?? 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
function useNarrow() {
  return useWindowDimensions().width <= 365;
}
type PageProps = {
  title: string;
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  status?: string;
  onSync?: () => void;
  pinned?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

export function AccountPage({ title, insets, onBack, status, onSync, pinned, footer, children }: PageProps) {
  const { px } = useDensity();
  const s = useStyles();
  const { c } = useTheme();
  const narrow = useNarrow();
  const busy = !!status && status !== 'На связи';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets?.top ?? 0 }}>
      <View style={s.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Назад"
          onPress={onBack}
          style={({ pressed }) => [s.back, pressed && { opacity: 0.62 }]}
        >
          <Svg width={px(23)} height={px(23)} viewBox="0 0 24 24">
            <Path d="M15 5 8 12l7 7" fill="none" stroke={c.text} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Pressable>
        <Text accessibilityRole="header" style={[s.headline, { color: c.text }]}>
          {title}
        </Text>
        {busy && onSync ? (
          <Pressable accessibilityRole="button" accessibilityLabel={'Синхронизация · ' + status} onPress={onSync} style={s.sync}>
            <Mark name={status === 'Нет сети' ? 'offline' : 'queued'} color={c.accent} size={18} />
            <Text style={[s.caption, { color: c.accent, flexShrink: 1 }]}>{status}</Text>
          </Pressable>
        ) : null}
      </View>
      {pinned}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: px(narrow ? 13 : 18),
          paddingTop: px(pinned ? (narrow ? 10 : 14) : 4),
          paddingBottom: px(20) + (footer ? 0 : (insets?.bottom ?? 0)),
        }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}
export function MenuSection({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.section}>
      <View style={[s.line, s.sectionHead, count != null && s.sectionHeadCount]}>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {title}
        </Text>
        {count != null && <Text style={[s.count, { color: c.muted }]}>{count}</Text>}
      </View>
      {children}
    </View>
  );
}
export function MenuCard({ children }: { children: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  return <View style={[s.card, { backgroundColor: c.panel, borderColor: c.hair }]}>{children}</View>;
}
type RowProps = {
  label: string;
  icon?: Glyph;
  meta?: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  arrow?: boolean;
  danger?: boolean;
  first?: boolean;
  kind?: 'group' | 'settings';
};
export function MenuRow({ label, icon, meta, value, onPress, right, arrow = !!onPress, danger, first, kind }: RowProps) {
  const narrow = useNarrow();
  const height = kind === 'group' ? (narrow ? 52 : 60) : kind === 'settings' ? (narrow ? 56 : 62) : narrow ? 48 : 55;
  const minHeight = useRowHeight(height);
  const s = useStyles();
  const { c } = useTheme();
  const color = danger ? c.red : c.text;
  const body = (
    <>
      {icon && (
        <View style={s.slot}>
          <Mark name={icon} color={color} />
        </View>
      )}
      <View style={s.copy}>
        <Text style={[s.label, { color }]}>{label}</Text>
        {meta ? <Text style={[s.caption, { color: c.muted }]}>{meta}</Text> : null}
      </View>
      {value ? <Text style={[s.value, { color: c.muted }]}>{value}</Text> : null}
      {right}
      {arrow && <Icon name="chevronRight" color={c.muted} size={15} strokeWidth={2.1} />}
    </>
  );
  const base = [s.line, s.row, { minHeight, borderTopColor: c.hair, borderTopWidth: first ? 0 : 1 }];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={[meta, value].filter(Boolean).join(', ') || undefined}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { opacity: 0.62 }]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={base}>{body}</View>
  );
}
export function MenuSwitch({
  label,
  icon,
  value,
  onChange,
}: {
  label: string;
  icon?: Glyph;
  value: boolean;
  onChange?: (value: boolean) => void;
}) {
  const { px } = useDensity();
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={value}
      accessibilityState={{ checked: value }}
      onPress={() => onChange?.(!value)}
      disabled={!onChange}
      style={[s.line, s.row, { borderTopWidth: 1, borderColor: c.hair }]}
    >
      {icon && (
        <View style={s.slot}>
          <Mark name={icon} color={c.muted} />
        </View>
      )}
      <Text style={[s.label, { flex: 1, minWidth: 0, color: c.text }]}>{label}</Text>
      <View
        style={{
          width: px(44),
          height: px(18) + 2 * px(4),
          padding: px(4),
          borderRadius: px(6),
          backgroundColor: value ? c.success : c.muted + '66',
          alignItems: value ? 'flex-end' : 'flex-start',
        }}
      >
        <View style={{ width: px(18), height: px(18), backgroundColor: c.panel, borderRadius: px(3) }} />
      </View>
    </Pressable>
  );
}
export function QuotaCard({
  quota,
  onPress,
  history,
}: {
  history?: boolean;
  quota?: { used: number; limit: number } | null;
  onPress?: () => void;
}) {
  const { px } = useDensity();
  const s = useStyles();
  const { c, dark } = useTheme();
  const left = quota ? Math.max(0, quota.limit - quota.used) : 0;
  const progress = quota && quota.limit > 0 ? Math.min(1, Math.max(0, quota.used / quota.limit)) : 0;
  const accent = !left ? c.text : left === 1 ? (dark ? '#fec885' : '#874604') : c.accent;
  const bar = !left ? c.muted : left === 1 ? (dark ? '#e8ac61' : '#ae681e') : (dark ? '#84adff' : '#4075e8');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Голосовые команды"
      accessibilityHint={quota ? 'Использовано ' + quota.used + ' из ' + quota.limit + ', осталось ' + left : 'Лимит пока неизвестен'}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [s.quota, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={s.slot}>
        <Mark name="waves" color={c.accent} strokeWidth={2.15} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.quotaHead}>
          <View style={s.quotaTitle}>
            <Text style={[s.label, { color: c.text }]}>Голосовые команды</Text>
            <Text style={[s.today, { color: c.muted }]}>сегодня</Text>
          </View>
          {onPress && (
            <View style={{ marginTop: px(2) }}>
              <Icon name="chevronRight" size={15} strokeWidth={2.1} color={c.muted} />
            </View>
          )}
        </View>
        {quota ? (
          <>
            <View style={[s.meter, { backgroundColor: dark ? '#404542' : '#e1e3df' }]}>
              <View style={{ width: `${progress * 100}%`, height: '100%', borderRadius: 99, backgroundColor: bar }} />
            </View>
            <View style={s.quotaNotes}>
              <Text style={[s.note, { color: c.muted }]}>
                {'Использовано ' + quota.used + ' из ' + quota.limit}
              </Text>
              <Text style={[s.note, { fontFamily: fonts.sans600, color: accent }]}>Осталось {left}</Text>
            </View>
          </>
        ) : (
          <Text style={[s.note, { marginTop: px(8), color: c.muted }]}>Нет данных о лимите</Text>
        )}
        {history && <Text style={[s.note, { marginTop: px(6), color: c.accent }]}>Статистика и история</Text>}
      </View>
    </Pressable>
  );
}
const createStyles = (narrow: boolean) => {
  const pick = (regular: number, small: number) => (narrow ? small : regular);
  return createDensityStyles(({ hit, px }) => StyleSheet.create({
    head: {
      minHeight: px(pick(62, 54)),
      paddingTop: px(pick(6, 3)),
      paddingBottom: px(pick(12, 7)),
      paddingLeft: px(pick(6, 1)),
      paddingRight: px(pick(18, 13)),
      flexDirection: 'row',
      alignItems: 'center',
      gap: px(4),
    },
    back: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
    headline: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.sans600,
      fontSize: pick(24, 22),
      lineHeight: pick(24, 22) * 1.13,
      letterSpacing: -0.85,
    },
    sync: { flexDirection: 'row', gap: px(5), alignItems: 'center', minHeight: hit(44), maxWidth: '43%' },
    line: { flexDirection: 'row', alignItems: 'center' },
    section: { marginTop: px(pick(24, 17)) },
    sectionHead: { gap: px(7), marginBottom: px(pick(10, 6)) },
    sectionHeadCount: { marginBottom: px(2) },
    title: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: pick(17, 16), lineHeight: pick(17, 16) * 1.2, letterSpacing: -0.45 },
    count: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
    card: { margin: -1, borderWidth: 1, borderRadius: px(9), paddingHorizontal: px(pick(13, 10)) },
    row: { minHeight: hit(50), gap: px(pick(11, 8)), paddingVertical: px(8) },
    slot: { width: px(24), alignItems: 'center' },
    copy: { flex: 1, minWidth: 0, gap: px(3) },
    label: { fontFamily: fonts.sans500, fontSize: pick(15, 14), lineHeight: pick(15, 14) * 1.28, letterSpacing: -0.18 },
    caption: {
      fontFamily: fonts.sans500,
      fontSize: pick(12.5, 12),
      lineHeight: pick(12.5, 12) * 1.32,
      letterSpacing: -0.03,
      fontVariant: ['tabular-nums'],
    },
    value: {
      maxWidth: '44%',
      textAlign: 'right',
      fontFamily: fonts.sans500,
      fontSize: 13,
      lineHeight: 13 * 1.28,
      fontVariant: ['tabular-nums'],
    },
    quota: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: px(pick(13, 10)), gap: px(pick(11, 8)) },
    quotaHead: { flexDirection: 'row', alignItems: 'flex-start', gap: px(4) },
    quotaTitle: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: px(7) },
    today: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 12 * 1.28 },
    meter: { height: px(6), marginTop: px(8), borderRadius: 99, overflow: 'hidden' },
    quotaNotes: { marginTop: px(6), flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: px(4) },
    note: {
      fontFamily: fonts.sans500,
      fontSize: pick(13, 12),
      lineHeight: pick(13, 12) * 1.28,
      letterSpacing: -0.04,
      fontVariant: ['tabular-nums'],
    },
  }));
};
const useRegularStyles = createStyles(false);
const useNarrowStyles = createStyles(true);
function useStyles() {
  const narrow = useNarrow();
  const regularStyles = useRegularStyles();
  const narrowStyles = useNarrowStyles();
  return narrow ? narrowStyles : regularStyles;
}
