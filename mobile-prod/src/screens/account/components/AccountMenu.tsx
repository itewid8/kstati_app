import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import type { ReactNode } from 'react';
import { useWindowDimensions, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fonts, Icon, IconButton, useTheme } from '@/ui';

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
function Mark({ name, color, size = 20 }: { name: Glyph; color: string; size?: number }) {
  const { px } = useDensity();
  if (!(name in glyphs)) return <Icon name={name as Exclude<Glyph, keyof typeof glyphs>} color={color} size={size} strokeWidth={1.75} />;
  return (
    <Svg width={px(size)} height={px(size)} viewBox="0 0 24 24">
      <Path d={glyphs[name as keyof typeof glyphs]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
type PageProps = {
  title: string;
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  status?: string;
  onSync?: () => void;
  footer?: ReactNode;
  children: ReactNode;
};

export function AccountPage({ title, insets, onBack, status, onSync, footer, children }: PageProps) {
  const { px } = useDensity();
  const s = useStyles();
  const { c } = useTheme();
  const busy = status && status !== 'На связи';
  const color = busy ? c.accent : c.muted;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets?.top ?? 0 }}>
      <View style={s.head}>
        <IconButton icon="back" accessibilityLabel="Назад" side={44} onPress={onBack} />
        <Text accessibilityRole="header" style={[s.headline, { color: c.text }]}>
          {title}
        </Text>
        {status && onSync ? (
          <Pressable accessibilityRole="button" accessibilityLabel={'Синхронизация · ' + status} onPress={onSync} style={s.sync}>
            <Mark name={status === 'Нет сети' ? 'offline' : busy ? 'queued' : 'cloud'} color={color} size={18} />
            <Text style={[s.small, { color, flexShrink: 1 }]}>{status}</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: px(18), paddingTop: px(12), paddingBottom: px(28) + (footer ? 0 : (insets?.bottom ?? 0)) }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}
export function MenuSection({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const { px } = useDensity();
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={{ marginTop: px(22) }}>
      <View style={[s.line, { gap: 8, marginBottom: 3 }]}>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {title}
        </Text>
        {count != null && <Text style={[s.small, { color: c.muted }]}>{count}</Text>}
      </View>
      {children}
    </View>
  );
}
export function MenuCard({ children }: { children: ReactNode }) {
  const { px } = useDensity();
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.panel, borderColor: c.hair, borderWidth: 1, borderRadius: 10, paddingHorizontal: px(13) }}>{children}</View>
  );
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
};
export function MenuRow({ label, icon, meta, value, onPress, right, arrow = !!onPress, danger, first }: RowProps) {
  const s = useStyles();
  const { c } = useTheme();
  const color = danger ? c.red : c.text;
  const body = (
    <>
      {icon && <Mark name={icon} color={danger ? c.red : c.muted} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[s.label, { color }]}>{label}</Text>
        {meta ? <Text style={[s.small, { color: c.muted }]}>{meta}</Text> : null}
      </View>
      {value ? <Text style={[s.small, { color: c.muted, maxWidth: '44%', textAlign: 'right' }]}>{value}</Text> : null}
      {right}
      {arrow && <Icon name="chevronRight" color={c.muted} size={14} />}
    </>
  );
  const base = [s.line, s.row, { minHeight: useRowHeight(52), borderTopColor: c.hair, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth }];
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
      style={[s.line, s.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.hair }]}
    >
      {icon && <Mark name={icon} color={c.muted} />}
      <Text style={[s.label, { flex: 1, color: c.text }]}>{label}</Text>
      <View
        style={{
          width: px(44),
          height: px(18) + 2 * px(4),
          padding: px(4),
          borderRadius: 6,
          backgroundColor: value ? c.success : c.muted,
          alignItems: value ? 'flex-end' : 'flex-start',
        }}
      >
        <View style={{ width: px(18), height: px(18), backgroundColor: c.bg, borderRadius: 3 }} />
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
  const { c } = useTheme();
  const narrow = useWindowDimensions().width < 350;
  const left = quota ? Math.max(0, quota.limit - quota.used) : 0;
  const progress = quota && quota.limit > 0 ? Math.min(1, Math.max(0, quota.used / quota.limit)) : 0;
  const accent = quota && !left ? c.red : c.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Голосовые команды"
      accessibilityHint={quota ? 'Использовано ' + quota.used + ' из ' + quota.limit + ', осталось ' + left : 'Лимит пока неизвестен'}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [{ flexDirection: 'row', paddingVertical: px(13), gap: px(13), opacity: pressed ? 0.6 : 1 }]}
    >
      <Mark name="waves" color={c.accent} />
      <View style={{ flex: 1, gap: px(7) }}>
        <View style={[s.line, { gap: 4 }]}>
          <View style={[s.line, { flex: 1, flexWrap: 'wrap', columnGap: 7 }]}>
            <Text style={[s.label, { color: c.text }]}>Голосовые команды</Text>
            <Text style={[s.small, { fontSize: 12, color: c.muted }]}>сегодня</Text>
          </View>
          {onPress && <Icon name="chevronRight" size={14} color={c.muted} />}
        </View>
        {quota ? (
          <>
            <View style={{ height: 6, backgroundColor: c.hair, borderRadius: 3 }}>
              <View style={{ width: `${progress * 100}%`, height: 6, borderRadius: 3, backgroundColor: accent }} />
            </View>
            <View style={[s.line, { justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 4 }]}>
              <Text style={[s.small, { color: c.muted }]}>
                {narrow ? 'Использовано ' + quota.used + '/' + quota.limit : 'Использовано ' + quota.used + ' из ' + quota.limit}
              </Text>
              <Text style={[s.small, { fontFamily: fonts.sans600, color: accent }]}>Осталось {left}</Text>
            </View>
          </>
        ) : (
          <Text style={[s.small, { color: c.muted }]}>Нет данных о лимите</Text>
        )}
        {history && <Text style={[s.small, { color: c.accent }]}>Статистика и история</Text>}
      </View>
    </Pressable>
  );
}
const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  head: { minHeight: hit(56), paddingLeft: px(6), paddingRight: px(18), flexDirection: 'row', alignItems: 'center', gap: px(4) },
  headline: { flex: 1, fontFamily: fonts.sans600, fontSize: 24, lineHeight: 30, letterSpacing: -0.8 },
  sync: { flexDirection: 'row', gap: px(5), alignItems: 'center', minHeight: hit(44), maxWidth: '43%' },
  line: { flexDirection: 'row', alignItems: 'center' },
  row: { minHeight: hit(52), gap: px(11), paddingVertical: px(10) },
  title: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22, letterSpacing: -0.45 },
  label: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 20, letterSpacing: -0.25 },
  small: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17, letterSpacing: -0.12, fontVariant: ['tabular-nums'] },
}));
