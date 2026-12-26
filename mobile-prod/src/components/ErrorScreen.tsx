/**
 * Экран «Что-то сломалось» (ErrorBoundary корня): ошибка в интерфейсе — текст ошибки, ОТПРАВИТЬ ОТЧЁТ
 * (стек и журнал событий приложатся сами) и ПОПРОБОВАТЬ СНОВА. Окно отчёта — здесь же: корень приложения не отрисован.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useBug } from '@/lib/bugReport';
import { logError } from '@/lib/diag';
import { PushButton, fonts, useTheme } from '@/ui';
import { BugReport } from './BugReport';
import { spacing } from '@/ui/tokens';

export function ErrorScreen({ error, retry }: { error: Error; retry: () => void | Promise<void> }) {
  const { c } = useTheme();
  const info = useRef<ReturnType<typeof logError> | null>(null);
  useEffect(() => {
    info.current = logError(error, true);
  }, [error]);
  const report = () =>
    useBug.getState().open({
      shot: null,
      route: 'error-boundary',
      crash: { at: new Date().toISOString(), message: error.message, stack: error.stack, events: [] },
    });
  return (
    <SafeAreaProvider>
      <View style={[styles.screen, { backgroundColor: c.bg }]}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Экран не открылся</Text>
        <Text numberOfLines={6} style={[styles.message, { color: c.muted }]}>{error.message}</Text>
        <PushButton kind="primary" icon="refresh" label="Попробовать снова" onPress={() => void retry()} />
        <PushButton icon="bug" label="Сообщить об ошибке" onPress={report} />
        <BugReport />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing[24], justifyContent: 'center', gap: spacing[12] },
  title: { fontFamily: fonts.sans600, fontSize: 28, lineHeight: 32, letterSpacing: -1 },
  message: { fontFamily: fonts.mono400, fontSize: 11, lineHeight: 16, marginBottom: spacing[12] },
});
