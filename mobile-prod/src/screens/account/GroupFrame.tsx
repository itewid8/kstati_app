/**
 * Каркас экранов группы: фиксированная шапка, прокручиваемое тело, фиксированные действия снизу.
 */
import { useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { PushButton, size as S, space, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import { AccountHeader } from './components/AccountHeader';
import type { FrameProps } from './GroupAccess';
import { spacing } from '@/ui/tokens';

export function GroupFrame(props: FrameProps) {
  const { title, caption, insets, onBack, onCancel, submit, onSubmit, disabled = false, busy = false, status, children } = props;
  const { c } = useTheme();
  const styles = useStyles();
  const scroll = useRef<ScrollView>(null);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.root, { backgroundColor: c.bg, paddingTop: insets.top }]}
    >
      <AccountHeader caption={caption} title={title} back={!!onBack} onBack={busy ? undefined : onBack} style={styles.header} />
      <ScrollView
        ref={scroll}
        onContentSizeChange={props.revealError ? () => scroll.current?.scrollToEnd({ animated: false }) : undefined}
        style={styles.root}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: c.bg, borderTopColor: c.hair, paddingBottom: insets.bottom }]}>
        <View style={styles.actions}>
          {status !== undefined ? (
            <Text accessibilityLiveRegion="polite" style={[T.sectionTitle, styles.action, { color: c.text }]}>{status}</Text>
          ) : (
            <PushButton label="Отмена" onPress={onCancel} disabled={busy || !onCancel} style={styles.action} />
          )}
          <PushButton label={submit} kind="primary" onPress={onSubmit} disabled={disabled || busy} style={styles.action} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  root: { flex: 1 },
  header: { marginTop: S.innerTop, marginHorizontal: space.side },
  body: { paddingTop: px(spacing[14]), paddingHorizontal: space.side, paddingBottom: px(spacing[22]), gap: px(spacing[10]) },
  footer: { borderTopWidth: S.hairline },
  actions: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingVertical: px(spacing[14]), paddingHorizontal: space.side },
  action: { flex: 1, minWidth: 0 },
}));
