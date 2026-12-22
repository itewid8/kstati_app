/**
 * Каркас экранов группы: фиксированная шапка, прокручиваемое тело, фиксированные действия снизу.
 */
import { useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Icon, fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import type { FrameProps } from './GroupAccess';

const NARROW_WIDTH = 365;

export function GroupFrame(props: FrameProps) {
  const { title, insets, onBack, onCancel, submit, onSubmit, disabled = false, busy = false, status, children } = props;
  const { c, scheme } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  const side = narrow ? styles.sideNarrow : styles.side;
  const scroll = useRef<ScrollView>(null);
  const blocked = disabled || busy;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.root, { backgroundColor: c.bg, paddingTop: insets.top }]}
    >
      <View style={[styles.header, side, narrow && styles.headerNarrow, props.fromGroup && (narrow ? styles.fromGroupNarrow : styles.fromGroup)]}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            accessibilityState={{ disabled: busy }}
            style={[styles.back, props.fromGroup && (narrow ? styles.backNarrow : styles.backWide), busy && styles.dimmed]}
          >
            {props.fromGroup ? (
              <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
                <Path d="M15 5 8 12l7 7" stroke={c.text} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            ) : <Icon name="back" size={23} color={c.text} />}
          </Pressable>
        ) : null}
        <Text accessibilityRole="header" style={[styles.title, narrow && styles.titleNarrow, { color: c.text }]}>
          {title}
        </Text>
      </View>

      <ScrollView
        ref={scroll}
        onContentSizeChange={props.revealError ? () => scroll.current?.scrollToEnd({ animated: false }) : undefined}
        style={styles.scroll}
        contentContainerStyle={[styles.body, side]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: c.panel, borderTopColor: c.hair, paddingBottom: insets.bottom }]}>
        <View style={[styles.actions, side, narrow && styles.actionsNarrow, props.fromGroup && (narrow ? styles.groupActionsNarrow : styles.groupActions)]}>
          {status !== undefined ? (
            <View style={styles.statusBox}>
              <Text accessibilityLiveRegion="polite" style={[styles.status, { color: c.accent }]}>
                {status}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={onCancel}
              disabled={busy || !onCancel}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy || !onCancel }}
              style={[styles.secondary, styles.button, { backgroundColor: scheme === 'dark' ? '#2c2e2e' : '#e7e7e0' }, narrow && styles.buttonNarrow, busy && styles.dimmed]}
            >
              <Text style={[styles.buttonText, narrow && styles.buttonTextNarrow, { color: c.text }]}>Отмена</Text>
            </Pressable>
          )}
          <Pressable
            onPress={onSubmit}
            disabled={blocked}
            accessibilityRole="button"
            accessibilityState={{ disabled: blocked, busy }}
            aria-busy={busy}
            style={[
              styles.button,
              status === undefined ? styles.primary : props.fromGroup ? styles.groupFit : styles.fit,
              narrow && styles.buttonNarrow,
              { backgroundColor: c.text },
              blocked && styles.dimmed,
            ]}
          >
            <Text style={[styles.buttonText, narrow && styles.buttonTextNarrow, { color: c.bg }]}>{submit}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Вводный текст под шапкой */
export function GroupLead({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  return <Text style={[styles.lead, narrow && styles.leadNarrow, { color: c.muted }]}>{children}</Text>;
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  root: { flex: 1 },
  side: { paddingHorizontal: px(17) },
  sideNarrow: { paddingHorizontal: px(13) },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: hit(62),
    paddingTop: px(8),
    paddingBottom: px(6),
    gap: px(6),
  },
  headerNarrow: { minHeight: hit(54), paddingTop: px(5), paddingBottom: px(5) },
  fromGroup: { paddingTop: 6, paddingBottom: px(12) },
  fromGroupNarrow: { paddingTop: 3, paddingBottom: px(7) },
  backWide: { width: 44, minHeight: 44, marginLeft: 6 - px(17), marginRight: -2 },
  backNarrow: { width: 44, minHeight: 44, marginLeft: 1 - px(13), marginRight: -1 },
  back: {
    width: px(44),
    minWidth: 44,
    minHeight: hit(44),
    marginLeft: px(-13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontFamily: fonts.sans600, fontSize: 24, lineHeight: 28, letterSpacing: -0.84 },
  titleNarrow: { fontSize: 22, lineHeight: 25 },
  scroll: { flex: 1 },
  body: { paddingBottom: px(22) },
  footer: { borderTopWidth: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: px(8), paddingTop: px(11), paddingBottom: px(16) },
  actionsNarrow: { paddingTop: px(9), paddingBottom: px(11) },
  groupActions: { paddingTop: px(10), paddingBottom: px(14) },
  groupActionsNarrow: { paddingTop: px(8), paddingBottom: px(10) },
  groupFit: { width: '43%', paddingHorizontal: px(8) },
  secondary: { width: '31%' },
  statusBox: { flex: 1 },
  fit: { minWidth: px(105), paddingHorizontal: px(12) },
  status: { fontFamily: fonts.sans600, letterSpacing: -0.1, fontSize: 14, lineHeight: 18 },
  button: { minHeight: hit(47), alignItems: 'center', justifyContent: 'center', borderRadius: px(6) },
  buttonNarrow: { minHeight: hit(45) },
  primary: { flex: 1, paddingHorizontal: px(10) },
  buttonText: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 18.6, letterSpacing: -0.2, textAlign: 'center' },
  buttonTextNarrow: { fontSize: 14, lineHeight: 17.36 },
  dimmed: { opacity: 0.48 },
  lead: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 21.45, marginTop: px(4), marginBottom: px(18) },
  leadNarrow: { fontSize: 14, lineHeight: 20, marginBottom: px(12) },
}));
