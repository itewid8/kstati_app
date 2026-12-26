import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Icon, SectionBox, size as S, space, type as T, useTheme } from '@/ui';
import { AccountHeader } from './AccountHeader';
import { accountText, useAccountPalette } from './accountTheme';
import { ToggleFace } from './Toggle';
import { spacing, controlSize, radius } from '@/ui/tokens';

/** Строки уже в секции: своя рамка карточке не нужна */
const InSection = createContext(false);

const glyphs = {
  people: 'M15 21v-2a6 6 0 0 0-12 0v2M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4a4 4 0 0 1 0 8M18 14q4 1 4 6v1',
  phone: 'M8 2.5h8q2 0 2 2v15q0 2-2 2H8q-2 0-2-2v-15q0-2 2-2Zm3 16h2',
  wifi: 'M2 8a16 16 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19v.5',
  inbox: 'M5 5h14l3 9v5H2v-5ZM2 14h6l2 2h4l2-2h6',
  waves: 'M3 10v4m4.5-8v12M12 3v18m4.5-14v10m4.5-7v4',
  filter: 'M4 6h3m5 0h8M4 12h9m5 0h2M4 18h3m5 0h8M7 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M7 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM12 14v3',
  exit: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m-1-9h12m-5-5 5 5-5 5',
  widget: 'M3 3h8v8H3Zm12 0h6v8h-6ZM3 15h8v6H3Zm12 0h6v6h-6Z',
  theme: 'M12 2a10 10 0 1 0 0 20q3-1 1-4t2-4h3q4 0 4-4c0-5-6-8-10-8Zm-5 9v.1M10 7v.1M15 7v.1M18 10v.1',
  info: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0M12 17v-5h-1M12 7.5v.4',
  chart: 'M4 19v-5m5 5V7m5 12v-9m5 9V4',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
  edit: 'm4 15-1 6 6-1L21 8q1-1 0-2l-3-3q-1-1-2 0Zm10-10 5 5M3 21h7',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  next: 'm9 5 7 7-7 7',
  cloud: 'M7 18H6a4.5 4.5 0 0 1-.3-9A6.5 6.5 0 0 1 18.2 10 4 4 0 0 1 18 18h-1M8.5 14l2.5 2.5 5-5',
  queued: 'M7 18H6a4.5 4.5 0 0 1-.3-9A6.5 6.5 0 0 1 18.2 10 4 4 0 0 1 18 18h-1M12 20V11M8.5 14.5 12 11l3.5 3.5',
  offline: 'M3 3l18 18M5.8 9a4.5 4.5 0 0 0 .2 9h9M9 5q6-3 9 5a4 4 0 0 1 3 6',
  feedback: 'M5 4h14q2 0 2 2v10q0 2-2 2h-9l-5 3v-3q-2 0-2-2V6q0-2 2-2ZM7 9h10M7 13h6',
  mail: 'M2 5h20v14H2zM3 6l9 7 9-7',
};
type Glyph = keyof typeof glyphs | 'bell' | 'calendar' | 'note' | 'bug' | 'help';
export function Mark({ name, color, size = 21, strokeWidth }: { name: Glyph; color: string; size?: number; strokeWidth?: number }) {
  const { px } = useDensity();
  if (!(name in glyphs)) return <Icon name={name as Exclude<Glyph, keyof typeof glyphs>} color={color} size={size} strokeWidth={strokeWidth ?? 1.75} />;
  return (
    <Svg width={px(size)} height={px(size)} viewBox="0 0 24 24">
      <Path d={glyphs[name as keyof typeof glyphs]} fill="none" stroke={color} strokeWidth={strokeWidth ?? 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
type PageProps = {
  title: string;
  /** Мелко над названием: «Профиль» */
  caption?: string;
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  /** Справа в шапке */
  right?: ReactNode;
  status?: string;
  onSync?: () => void;
  pinned?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/** Страница профиля и настроек: «Назад» и название, секции через 10 */
export function AccountPage({ title, caption, insets, onBack, right, status, onSync, pinned, footer, children }: PageProps) {
  const { px } = useDensity();
  const s = useStyles();
  const { c } = useTheme();
  const busy = !!status && status !== 'На связи';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets?.top ?? 0 }}>
      <AccountHeader
        caption={caption}
        title={title}
        onBack={onBack}
        style={s.head}
        right={busy && onSync ? (
          <Pressable accessibilityRole="button" accessibilityLabel={'Синхронизация · ' + status} onPress={onSync} style={s.sync}>
            <Mark name={status === 'Нет сети' ? 'offline' : 'queued'} color={c.text} size={16} />
            <Text style={[T.rowMeta, { color: c.text, flexShrink: 1 }]}>{status}</Text>
          </Pressable>
        ) : right}
      />
      {pinned}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: space.side,
          paddingTop: px(pinned ? spacing[10] : spacing[14]),
          paddingBottom: px(20) + (footer ? 0 : (insets?.bottom ?? 0)),
          gap: px(spacing[10]),
        }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/** Секция с чёрной шапкой */
type SectionProps = { title: string; count?: number | string; open?: { label: string; onPress: () => void }; children: ReactNode };
export function MenuSection({ title, count, open, children }: SectionProps) {
  return (
    <SectionBox title={title} count={count == null ? undefined : String(count)} open={open} style={sectionFit}>
      <InSection.Provider value>{children}</InSection.Provider>
    </SectionBox>
  );
}
const sectionFit = { flexShrink: 0 } as const;

/** Строки без шапки: рамка. Внутри секции рамка уже есть */
export function MenuCard({ children }: { children: ReactNode }) {
  const s = useStyles();
  const { c } = useTheme();
  if (useContext(InSection)) return <>{children}</>;
  return <View style={[s.card, { backgroundColor: c.panel, borderColor: c.border }]}><InSection.Provider value>{children}</InSection.Provider></View>;
}
type RowProps = {
  label: string;
  /** Имя для чтения с экрана, если отличается от label */
  name?: string;
  meta?: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  arrow?: boolean;
  danger?: boolean;
  first?: boolean;
};
/** Строка 46: название, подпись, значение справа и стрелка */
export function MenuRow({ label, name = label, meta, value, onPress, right, arrow = !!onPress && !right, danger, first }: RowProps) {
  const minHeight = useRowHeight(S.row);
  const s = useStyles();
  const { c } = useTheme();
  const pal = useAccountPalette();
  const body = (
    <>
      <View style={s.copy}>
        <Text style={[accountText.rowLabel, { color: danger ? pal.danger : c.text }]}>{label}</Text>
        {meta ? <Text style={[accountText.rowMeta, { color: c.muted }]}>{meta}</Text> : null}
      </View>
      {value ? <Text style={[accountText.rowValue, s.value, { color: c.muted }]}>{value}</Text> : null}
      {right}
      {arrow && <Icon name="chevronRight" color={c.muted} size={12} strokeWidth={2.2} />}
    </>
  );
  const base = [s.row, { minHeight, borderTopColor: c.hair, borderTopWidth: first ? 0 : S.hairline }];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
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
export function MenuSwitch({ label, name = label, meta, value, onChange, first }: { label: string; name?: string; meta?: string; value: boolean; onChange?: (value: boolean) => void; first?: boolean }) {
  const minHeight = useRowHeight(S.row);
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={name}
      aria-checked={value}
      accessibilityState={{ checked: value }}
      onPress={() => onChange?.(!value)}
      disabled={!onChange}
      style={[s.row, { minHeight, borderTopWidth: first ? 0 : S.hairline, borderTopColor: c.hair }]}
    >
      <View style={s.copy}>
        <Text style={[accountText.rowLabel, { color: c.text }]}>{label}</Text>
        {meta ? <Text style={[accountText.rowMeta, { color: c.muted }]}>{meta}</Text> : null}
      </View>
      <ToggleFace value={value} />
    </Pressable>
  );
}

/** Шкала расхода: сплошная полоса, залита потраченная доля лимита */
export function Meter({ used, limit }: { used: number; limit: number }) {
  const s = useStyles();
  const { c } = useTheme();
  const valid = Number.isFinite(used) && Number.isFinite(limit) && limit > 0;
  const percent = valid ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  return (
    <View testID="voice-quota-meter" style={[s.meter, { backgroundColor: c.hair }]}>
      <View style={[s.meterFill, { width: `${percent}%`, backgroundColor: c.text }]} />
    </View>
  );
}

/** «Голосовые команды сегодня»: шкала и переход к статистике */
export function QuotaCard({ quota, onPress }: { quota?: { used: number; limit: number } | null; onPress?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const left = quota ? Math.max(0, quota.limit - quota.used) : 0;
  return (
    <SectionBox title="Голосовые команды сегодня" count={quota ? `${quota.used} / ${quota.limit}` : undefined} style={sectionFit}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Голосовые команды"
        accessibilityHint={quota ? 'Использовано ' + quota.used + ' из ' + quota.limit + ', осталось ' + left : 'Лимит пока неизвестен'}
        onPress={onPress}
        disabled={!onPress}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}
      >
        {quota ? <View style={s.meterBox}><Meter used={quota.used} limit={quota.limit} /></View> : null}
        <View style={[s.row, { minHeight: S.row, borderTopWidth: quota ? S.hairline : 0, borderTopColor: c.hair }]}>
          <Text style={[accountText.rowLabel, s.copy, { color: c.text }]}>Статистика и история</Text>
          <Text style={[accountText.rowValue, { color: c.muted }]}>{quota ? `осталось ${left}` : 'нет данных о лимите'}</Text>
          {onPress ? <Icon name="chevronRight" color={c.muted} size={12} strokeWidth={2.2} /> : null}
        </View>
      </Pressable>
    </SectionBox>
  );
}

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  head: { marginTop: S.innerTop, marginHorizontal: space.side },
  sync: { flexDirection: 'row', gap: px(spacing[5]), alignItems: 'center', minHeight: hit(controlSize[44]), maxWidth: '43%' },
  card: { borderRadius: radius.section, borderWidth: S.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), paddingVertical: px(spacing[6]) },
  copy: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  value: { maxWidth: '50%', textAlign: 'right' },
  meterBox: { paddingVertical: px(spacing[10]), borderRadius: radius.compact, paddingHorizontal: px(spacing[8]) },
  meter: { height: px(controlSize[12]), borderRadius: radius.compact, overflow: 'hidden' },
  meterFill: { height: '100%' },
}));
