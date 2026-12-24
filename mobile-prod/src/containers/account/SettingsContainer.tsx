import Constants from 'expo-constants';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { settingsProps, voiceLangOf } from '@/adapters/account/settings';
import { voiceDay } from '@/lib/dates';
import { fetchVoiceQuota } from '@/lib/api';
import { contactSupport, openPrivacy } from '@/lib/links';
import type { Op } from '@/lib/ops';
import { supersedeKey, type Quarantined } from '@/lib/quarantine';
import { flushStorage, storageFailed } from '@/lib/storage';
import { useStore } from '@/lib/store';
import { syncNow } from '@/lib/sync';
import { openSyncIssues } from './syncIssues';
import type { MicMode, ThemePref } from '@/lib/types';
import type { UiScale } from '@/lib/uiScale';
import { SettingsScreen, type RecognitionLang, type SyncStatus } from '@/screens/account/SettingsScreen';
import { useVpnActive } from '../../../modules/kstati-net';
import { nav, useClock, useInsets } from '../common';
import { backToProfile } from './back';
import { SchemePreview } from '@/ui/useTheme';
import { useReminderPermission } from './useReminderPermission';
import { AccountDialog } from '@/screens/account/components/AccountDialog';
import { readBugText, useBug } from '@/lib/bugReport';
import { phoneRoutes } from '../calendar/usePhone';


/** Расходы на ИИ (прототип, отладка) */
const openSpend = () => router.push('/settings/spend');
/** Обучение: карточки (тест) */
const openPractice = () => router.push('/settings/practice');

/** «0.1.0 (1)»: версия и номер сборки из app.json */
const VERSION = (() => {
  const cfg = Constants.expoConfig;
  const build = Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode;
  return `${cfg?.version ?? '0'} (${build ?? '0'})`;
})();

const openFeedback = () => useBug.getState().open({ route: '/settings/feedback', shot: null });
const openPhoneCalendars = () => router.push(phoneRoutes.calendars());
const openNoteImport = () => router.push('/settings/phone-import');
const openTrash = () => router.push('/settings/trash');

/** Очередь по записям: правки одной записи (supersedeKey) — одна; retrying уже стоит в очереди — не удваиваем */
function syncCounts(outbox: readonly Op[], quarantine: readonly Quarantined[]): SyncStatus {
  const pending = new Set(outbox.map(supersedeKey));
  for (const q of quarantine) if (q.state !== 'done') pending.add(supersedeKey(q.op));
  const rejected = new Set<string>();
  for (const q of quarantine) {
    if (q.state !== 'done') continue;
    const k = supersedeKey(q.op);
    if (!pending.has(k)) rejected.add(k);
  }
  return { pending: pending.size, rejected: rejected.size };
}

/** Сервер на связи — тем же правилом, что ячейка «СЕРВЕР» */
const serverOnline = () => {
  const s = useStore.getState();
  return settingsProps({
    theme: s.theme,
    micMode: s.micMode,
    voiceLang: s.voiceLang,
    reminders: s.reminders,
    voiceQuota: s.voiceQuota,
    net: s.net,
    vpnOn: false,
    version: VERSION,
  }).serverOnline;
};

const storageProblem = () => {
  useStore.getState().setMenu({
    title: 'Телефон не сохраняет данные: изменения пока только в памяти',
    actions: [{ label: 'Повторить сохранение', onPress: () => void retryStorage() }],
  });
};

async function retryStorage() {
  try {
    await flushStorage();
  } catch {
    /* итог — по storageFailed */
  }
  if (storageFailed()) storageProblem();
  else useStore.getState().notice('Данные сохранены на телефоне');
}

/** Итог отправки только по факту: сессия, сеть, очередь и карантин после syncNow */
function syncReport(before: SyncStatus): string {
  const s = useStore.getState();
  const after = syncCounts(s.outbox, s.quarantine);
  const waiting = after.pending ? `: ждут отправки ${after.pending}` : '';
  if (!s.session) return `Нет входа в аккаунт${waiting}`;
  if (!serverOnline()) return `Нет связи с сервером${waiting}`;
  const fresh = after.rejected - before.rejected;
  if (fresh > 0) return `Сервер отклонил: ${fresh}. Разобрать — в «Синхронизация»`;
  if (after.pending) return `Ещё не отправлено: ${after.pending}`;
  return after.rejected ? `Очередь пуста, отклонено ранее: ${after.rejected}` : 'Всё отправлено';
}

let sending = false;

async function sendNow() {
  if (sending) return;
  sending = true;
  const start = useStore.getState();
  const session = start.session;
  const before = syncCounts(start.outbox, start.quarantine);
  try {
    await syncNow();
  } catch {
    /* итог сверяем по очереди и карантину */
  } finally {
    sending = false;
  }
  if (useStore.getState().session !== session) return;
  if (storageFailed()) {
    storageProblem();
    return;
  }
  const s = useStore.getState();
  if (!s.undo?.restore) s.notice(syncReport(before));
}

export const openSync = () => {
  const s = useStore.getState();
  const actions: { label: string; onPress: () => void }[] = [{ label: 'Отправить сейчас', onPress: () => void sendNow() }];
  if (s.outbox.length || s.quarantine.length) actions.push({ label: 'Посмотреть изменения', onPress: openSyncIssues });
  if (storageFailed()) actions.push({ label: 'Повторить сохранение на устройстве', onPress: () => void retryStorage() });
  s.setMenu({
    title: 'Синхронизация',
    actions: actions.map((a) => ({ ...a, onPress: () => { if (useStore.getState().session === s.session) a.onPress(); } })),
  });
};

/** Выбор на экране, ещё не сохранённый: только то, что меняли */
type Draft = { theme?: ThemePref; uiScale?: UiScale; micMode?: MicMode; language?: RecognitionLang };

export function accountStatus(online: boolean, issues: number) {
  if (issues) return 'В очереди · ' + issues;
  return online ? 'На связи' : 'Нет сети';
}

export function useAccountQuota(active: boolean, attempt = 0) {
  const today = voiceDay(Date.parse(useClock().nowIso));
  const session = useStore((s) => s.session);
  const online = useStore((s) => s.net === 'ok');
  const quota = useStore((s) => s.voiceQuotaDay === today ? s.voiceQuota : null);
  useFocusEffect(useCallback(() => {
    if (!active || !session || (!attempt && !online && useStore.getState().voiceQuotaDay === today)) return;
    let alive = true;
    const before = useStore.getState().voiceQuota;
    void fetchVoiceQuota().then((q) => {
      const current = useStore.getState();
      if (alive && q && today === voiceDay() && current.session === session && before === current.voiceQuota) current.setVoiceQuota(q);
    });
    return () => { alive = false; };
  }, [active, today, session, online, attempt]));
  return quota;
}

type Section = 'theme' | 'scale' | 'voice' | 'about';
const backToSettings = () => router.canGoBack() ? router.back() : router.replace('/settings/app');
const openSection = (section: Section) => router.push({ pathname: '/settings/options', params: { section } });

export function SettingsContainer({ section = 'options' }: { section?: Section | 'options' }) {
  const insets = useInsets();
  const vpnOn = useVpnActive();
  const st = useStore(
    useShallow((s) => ({
      theme: s.theme,
      micMode: s.micMode,
      voiceLang: s.voiceLang,
      reminders: s.reminders,
      voiceQuota: s.voiceQuota,
      net: s.net,
    })),
  );
  const [draft, setDraft] = useState<Draft>({});
  const savedScale = useStore((s) => s.uiScale);
  const uiScale = draft.uiScale ?? savedScale;
  const compact = useStore((s) => s.compactLists);
  const setCompact = useStore((s) => s.setCompactLists);
  const bugButton = useStore((s) => s.bugButton);
  const toggleBugButton = useStore((s) => s.setBugButton);
  const session = useStore((s) => s.session);
  const reporting = useBug((s) => !!s.report);
  const trashCount = useStore((s) => s.trash.length);
  const outbox = useStore((s) => s.outbox);
  const quarantine = useStore((s) => s.quarantine);
  const syncStatus = useMemo(() => syncCounts(outbox, quarantine), [outbox, quarantine]);
  const saved = useMemo(() => settingsProps({ ...st, vpnOn, version: VERSION }), [st, vpnOn]);
  const data = useMemo(() => ({ ...saved, ...draft }), [saved, draft]);
  const canSave =
    data.theme !== saved.theme || data.micMode !== saved.micMode || data.language !== saved.language ||
    uiScale !== savedScale;

  const { permission } = useReminderPermission(section === 'options');
  const back = section === 'options' ? backToProfile : backToSettings;

  const navigation = useNavigation();
  const [pendingExit, setPendingExit] = useState<(() => void) | null>(null);
  const [phoneInfo, setPhoneInfo] = useState(false);
  const leaving = useRef(false);
  const exit = (go: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    setPendingExit(null);
    go();
  };
  useEffect(() => {
    if (!canSave) return;
    navigation.setOptions({ gestureEnabled: false });
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (leaving.current || !useStore.getState().me) return;
      event.preventDefault();
      setPendingExit(() => () => navigation.dispatch(event.data.action));
    });
    return () => {
      unsubscribe();
      navigation.setOptions({ gestureEnabled: true });
    };
  }, [navigation, canSave]);
  // На корневой странице выбор применяется сразу, на вложенных — черновик до «Сохранить»
  const root = section === 'options';
  const onChangeTheme = useCallback((theme: ThemePref) => root ? useStore.getState().setTheme(theme) : setDraft((d) => ({ ...d, theme })), [root]);
  const onChangeUiScale = useCallback((next: UiScale) => root ? useStore.getState().setUiScale(next) : setDraft((d) => ({ ...d, uiScale: next })), [root]);
  const onChangeMicMode = useCallback((micMode: MicMode) => root ? useStore.getState().setMicMode(micMode) : setDraft((d) => ({ ...d, micMode })), [root]);
  const onChangeLanguage = useCallback((language: RecognitionLang) => root ? useStore.getState().setVoiceLang(voiceLangOf(language)) : setDraft((d) => ({ ...d, language })), [root]);
  const toggleReminders = useCallback((enabled: boolean) => {
    // Без доступа к уведомлениям включать нечего: доступ запрашивает страница напоминаний
    if (enabled && Platform.OS !== 'web' && permission !== 'allow') router.push(nav.reminders());
    else useStore.getState().setReminders({ enabled });
  }, [permission]);
  const save = (go: () => void) => {
    const store = useStore.getState();
    if (data.theme !== saved.theme) store.setTheme(data.theme);
    if (data.micMode !== saved.micMode) store.setMicMode(data.micMode);
    if (data.language !== saved.language) store.setVoiceLang(voiceLangOf(data.language));
    if (uiScale !== savedScale) store.setUiScale(uiScale);
    setDraft({});
    exit(go);
  };

  return (
    <SchemePreview.Provider value={section === 'theme' ? data.theme : undefined}>
      <SettingsScreen
        {...data}
        uiScale={uiScale}
        insets={insets}
        onContactSupport={contactSupport}
        onOpenPrivacy={openPrivacy}
        onOpenSpend={openSpend}
        onOpenPractice={openPractice}
        canSave={canSave}
        section={section}
        onSection={(next) => {
          if (next !== 'reminders') openSection(next);
          else if (Platform.OS === 'web') setPhoneInfo(true);
          else router.push(nav.reminders());
        }}
        status={accountStatus(st.net === 'ok', syncStatus.pending + syncStatus.rejected)}
        onSync={openSync}
        onBack={() => canSave ? setPendingExit(() => back) : exit(back)}
        onChangeTheme={onChangeTheme}
        onChangeUiScale={onChangeUiScale}
        onChangeMicMode={onChangeMicMode}
        onChangeLanguage={onChangeLanguage}
        reminderPermission={permission}
        onToggleReminders={toggleReminders}
        compact={compact}
        onCompact={setCompact}
        onOpenWidget={OPEN_WIDGET}
        onOpenPhoneCalendars={Platform.OS === 'web' ? undefined : openPhoneCalendars}
        onOpenNoteImport={Platform.OS === 'web' ? undefined : openNoteImport}
        trashCount={trashCount}
        onOpenTrash={openTrash}
        onOpenFeedback={openFeedback}
        bugButton={bugButton}
        onToggleBugButton={toggleBugButton}
        feedbackDraft={!reporting && !!readBugText('normal', session)?.text.trim()}
        syncStatus={syncStatus}
        onOpenSync={openSync}
        onCancel={() => exit(back)}
        onSave={() => save(back)}
      />
      {pendingExit && (
        <AccountDialog mode="changes" bottom={insets.bottom} canSave={canSave}
          onStay={() => setPendingExit(null)} onSave={() => save(pendingExit)} onDiscard={() => exit(pendingExit)} />
      )}
      {phoneInfo && (
        <AccountDialog mode="confirm" bottom={insets.bottom} info danger={false} title="Напоминания на телефоне"
          message="Браузер не присылает напоминания о делах. В приложении на iOS или Android зайдите в настройки, выберите «Напоминания» и разрешите уведомления."
          label="Закрыть" onConfirm={() => setPhoneInfo(false)} onStay={() => setPhoneInfo(false)} />
      )}
    </SchemePreview.Provider>
  );
}

/** Виджет на рабочем столе есть только на Android (на iOS — со сборкой под платный аккаунт) */
const OPEN_WIDGET = Platform.OS === 'android' ? () => router.push(nav.widgetSettings()) : undefined;
