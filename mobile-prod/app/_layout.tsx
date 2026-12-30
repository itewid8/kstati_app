import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect } from 'react';
import { Appearance, View } from 'react-native';
import { ScaleProvider } from '@/ui/ScaledText';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActionMenu } from '@/components/ActionMenu';
import { FeedbackSlot } from '@/ui/FeedbackShortcut';
import { FeedbackShortcut } from '@/components/BugButton';
import { BugHost } from '@/components/BugHost';
import { ShareHost } from '@/components/ShareHost';
import { ErrorScreen } from '@/components/ErrorScreen';
import { CardSheet } from '@/components/CardSheet';
import { GroupSheet } from '@/components/GroupSheet';
import { PullIndicator } from '@/components/PullRefresh';
import { UndoToast } from '@/components/UndoToast';
import { ActivityNotification } from '@/containers/lists/ActivityNotification';
import { TinyDownloadSheet } from '@/components/TinyDownloadSheet';
import { VoiceRecorder } from '@/components/VoiceRecorder';
import { useSignedIn } from '@/containers/common/signedIn';
import { QuickActionsHost } from '@/containers/quick/QuickActionsHost';
import { LinkDeleteHost } from '@/containers/links';
import { VoiceHost } from '@/containers/voice/VoiceHost';
import { initAnalytics } from '@/lib/analytics';
import { registerBackgroundRefresh } from '@/lib/background';
import { watchReminders } from '@/lib/notify';
import { useStore } from '@/lib/store';
import { startSync } from '@/lib/sync';
import { watchWidget } from '@/widget/sync';
import type { ThemePref } from '@/lib/types';
import { holdEnd, holdStart } from '@/lib/voice';
import { RecordingContext } from '@/ui/BottomNav';
import { RecButtonContext, useDesktop, useTheme, type RecButtonHandlers } from '@/ui';
import { uiFonts } from '@/ui/fonts';
import { DesktopShell } from '@/components/DesktopShell';
import { setForcedScheme } from '@/ui/forcedScheme';

SplashScreen.preventAutoHideAsync().catch(() => {});

initAnalytics();

// В браузере Appearance.setColorScheme нет — тему из настроек ставим поверх системной сами
const applyTheme = (t: ThemePref) =>
  typeof Appearance.setColorScheme === 'function' ? Appearance.setColorScheme(t === 'system' ? 'unspecified' : t) : setForcedScheme(t === 'system' ? null : t);
// Данные с телефона читаются сразу при запуске — тему ставим до первого кадра, без мигания
applyTheme(useStore.getState().theme);

/** Режим «удерживать»: REC пишет, пока палец на кнопке */
const HOLD: RecButtonHandlers = { onPressIn: () => void holdStart(), onPressOut: holdEnd };

/** Окна редактирования — экраны корневого стека, выезжают снизу */
const EDITOR = { animation: 'slide_from_bottom' as const, animationDuration: 250 };
/** На компьютере — панель справа поверх раздела (DesktopPanel) */
const EDITOR_PANEL = { presentation: 'transparentModal' as const, animation: 'fade' as const, animationDuration: 150, contentStyle: { backgroundColor: 'transparent' } };

/** Ошибка в интерфейсе — экран «Что-то сломалось» с отчётом вместо белого экрана */
export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
  return <ErrorScreen {...props} />;
}

export default function RootLayout() {
  const { c } = useTheme();
  const uiScale = useStore((s) => s.uiScale);
  const theme = useStore((s) => s.theme);
  const recording = useStore((s) => s.voice === 'recording');
  const hold = useStore((s) => s.micMode === 'hold');
  const signedIn = useSignedIn();
  const bugButton = useStore((s) => s.bugButton);
  const editor = useDesktop() ? EDITOR_PANEL : EDITOR;
  useEffect(() => applyTheme(theme), [theme]);
  // Напоминания о делах — локальные уведомления на телефоне
  useEffect(() => watchReminders(), []);
  useEffect(() => {
    registerBackgroundRefresh();
  }, []);
  // Обмен с сервером: очередь изменений и новое от других участников
  useEffect(() => startSync(), []);
  useEffect(() => watchWidget(), []);
  // Шрифты вшиты в приложение (npm-пакеты с .ttf), сеть не нужна. Старые экраны используют часть этих начертаний
  const [loaded] = useFonts(uiFonts);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScaleProvider value={uiScale}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <RecordingContext.Provider value={recording}>
        <RecButtonContext.Provider value={hold ? HOLD : null}>
          <View style={{ flex: 1 }}>
            <DesktopShell>
            <FeedbackSlot.Provider value={signedIn && bugButton ? FeedbackShortcut : null}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: c.bg },
                animation: 'fade',
                animationDuration: 150,
              }}
            >
              {/* Первый — index: после выхода (и 401) стек сворачивается сюда, а он ведёт на вход */}
              <Stack.Screen name="index" />
              <Stack.Screen name="login" />
              <Stack.Screen name="record" />
              <Stack.Screen name="widget/open" />
              {/*
               * Экраны после входа. Выход или 401 (authLost) убирает их из стека разом — под входом не остаются вкладки
               * прошлого аккаунта с подписками и таймерами (QA-1 С5, М5)
               */}
              <Stack.Protected guard={signedIn}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="onboarding" />
                <Stack.Screen name="edit/task/[id]" options={editor} />
                <Stack.Screen name="edit/plan/[id]" options={editor} />
                <Stack.Screen name="activity" />
                <Stack.Screen name="search" />
                <Stack.Screen name="group/[id]" />
                <Stack.Screen name="settings/index" />
                <Stack.Screen name="settings/groups" />
                <Stack.Screen name="settings/app" />
                <Stack.Screen name="settings/edit" />
                <Stack.Screen name="settings/avatar" />
                <Stack.Screen name="settings/reminders" />
                <Stack.Screen name="settings/widget" />
                <Stack.Screen name="settings/feedback" />
                <Stack.Screen name="group/join" />
                <Stack.Screen name="group/new" />
                <Stack.Screen name="group/share" />
                <Stack.Screen name="group/shared" />
                <Stack.Screen name="note/[id]" />
              </Stack.Protected>
            </Stack>
            </FeedbackSlot.Provider>
            </DesktopShell>
            <UndoToast />
            {signedIn && <ActivityNotification />}
            <PullIndicator />
          </View>
          <VoiceRecorder />
          <VoiceHost />
          {/* Быстрые действия по удержанию записи; карточка, группы и меню, которые они открывают, — выше */}
          <QuickActionsHost />
          <CardSheet />
          <GroupSheet />
          <ActionMenu />
          {/* Удаление записи со связанными — окно поверх меню, из которого удаляли */}
          <LinkDeleteHost />
          {/* Кнопка-жучок и окно отчёта — поверх всего */}
          <ShareHost />
          <BugHost />
          <TinyDownloadSheet />
        </RecButtonContext.Provider>
        </RecordingContext.Provider>
      </SafeAreaProvider>
      </ScaleProvider>
    </GestureHandlerRootView>
  );
}
