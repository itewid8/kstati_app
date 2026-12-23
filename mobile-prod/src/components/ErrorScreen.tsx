/**
 * Экран «Что-то сломалось» (ErrorBoundary корня): ошибка в интерфейсе — текст ошибки, ОТПРАВИТЬ ОТЧЁТ
 * (стек и журнал событий приложатся сами) и ПОПРОБОВАТЬ СНОВА. Окно отчёта — здесь же: корень приложения не отрисован.
 */
import { useEffect, useRef } from 'react';
import { Dimensions, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useBug } from '@/lib/bugReport';
import { logError } from '@/lib/diag';
import { Icon, fonts, useTheme } from '@/ui';
import { BugReport } from './BugReport';

const CRASH_LIGHT = require('../../assets/crash-light.png');
const CRASH_DARK = require('../../assets/crash-dark.png');

export function ErrorScreen({ error, retry }: { error: Error; retry: () => void | Promise<void> }) {
  const { c, dark } = useTheme();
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
      <View style={[styles.screen, Dimensions.get('window').height < 700 && styles.low, { backgroundColor: c.bg }]}>
        <View style={styles.art}>
          <Image source={dark ? CRASH_DARK : CRASH_LIGHT} accessible={false} style={styles.picture} />
          <Text style={[styles.brand, { color: c.text }]}>Кстати<Text style={{ color: c.red }}>.</Text></Text>
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Экран не открылся</Text>
        <Text style={[styles.message, { color: c.muted }]}>Произошёл сбой. Если он повторится, сообщите нам об ошибке.</Text>
        <Pressable accessibilityRole="button" onPress={() => void retry()} style={[styles.button, { backgroundColor: c.text }]}>
          <Icon name="refresh" size={18} color={c.bg} />
          <Text style={[styles.buttonText, { color: c.bg }]}>Попробовать снова</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={report} style={[styles.button, { backgroundColor: c.alt }]}>
          <Icon name="bug" size={18} color={c.text} />
          <Text style={[styles.buttonText, { color: c.text }]}>Сообщить об ошибке</Text>
        </Pressable>
        <BugReport />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, paddingBottom: 24, justifyContent: 'center' },
  low: { paddingTop: 64, paddingBottom: 0 },
  art: { marginHorizontal: -20, aspectRatio: 144 / 63, marginBottom: 18 },
  picture: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' },
  brand: { fontFamily: fonts.sans600, fontSize: 26, lineHeight: 32, marginLeft: 20 },
  title: { fontFamily: fonts.sans600, fontSize: 26, lineHeight: 32 },
  message: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 20, marginTop: 9, marginBottom: 22 },
  button: { minHeight: 48, borderRadius: 7, marginBottom: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  buttonText: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 21 },
});
