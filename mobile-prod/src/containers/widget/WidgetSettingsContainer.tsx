/**
 * Настройки виджета. Без widgetId — общие для всех виджетов (из настроек приложения): сохраняются в «default»,
 * свои настройки виджетов сбрасываются. С widgetId — окно «Настроить» одного виджета на Android.
 */
import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { BackHandler } from 'react-native';
import { useStore } from '@/lib/store';
import {
  PREFS_DEFAULT_KEY,
  myGroups,
  prefsFor,
  todayOf,
  visibleAt,
  faceDays,
  faceWhen,
  type WidgetItem,
  widgetFile,
  widgetHeader,
  withSharedPrefs,
  withWidgetPrefs,
  type WidgetPrefs,
} from '@/lib/widgetData';
import { useTheme } from '@/ui';
import { AccountDialog } from '@/screens/account/components/AccountDialog';
import { WidgetSettingsScreen, type WidgetPreviewData, type WidgetSize } from '@/screens/widget/WidgetSettingsScreen';
import { finishWidgetConfig, reloadWidget, reloadWidgets } from '../../../modules/kstati-widget';
import { readPrefsFile, writePrefsFile } from '../../widget/files';
import { updateWidget } from '../../widget/sync';
import { nav, useInsets } from '../common';

type Props = { widgetId?: number };

type Dialog = 'changes' | 'confirm' | null;

const samePrefs = (a: WidgetPrefs, b: WidgetPrefs) => JSON.stringify(a) === JSON.stringify(b);

/** Есть ли в файле свои настройки отдельных виджетов — общая запись их сбросит. */
const hasOwnPrefs = (file: Record<string, WidgetPrefs>) => Object.keys(file).some((key) => key !== PREFS_DEFAULT_KEY);

type GuardProps = {
  dirty: boolean;
  leaving: RefObject<boolean>;
  onBlocked: (resume: () => void) => void;
};

/** Только для общих настроек: у окна отдельного виджета нет провайдера навигации. */
function SharedLeaveGuard({ dirty, leaving, onBlocked }: GuardProps) {
  const navigation = useNavigation();

  // Экран мог остаться в стеке после перехода в профиль: при возврате защита снова нужна
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        leaving.current = false;
      }),
    [navigation, leaving],
  );

  useEffect(() => {
    if (!dirty) return;
    // Нативный жест закрывает экран в обход preventDefault
    navigation.setOptions({ gestureEnabled: false });
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (leaving.current) return;
      e.preventDefault();
      const { action } = e.data;
      onBlocked(() => navigation.dispatch(action));
    });
    return () => {
      unsubscribe();
      navigation.setOptions({ gestureEnabled: undefined });
    };
  }, [navigation, dirty, leaving, onBlocked]);

  return null;
}

export function WidgetSettingsContainer({ widgetId }: Props) {
  const insets = useInsets();
  const me = useStore((s) => s.me);
  const allGroups = useStore((s) => s.groups);
  const groups = useMemo(() => (me ? myGroups({ me, groups: allGroups }) : []), [me, allGroups]);
  const initial = useMemo(() => prefsFor(readPrefsFile(), widgetId ?? null), [widgetId]);
  const [baseline, setBaseline] = useState(initial);
  const [prefs, setPrefs] = useState(initial);
  // У нового виджета ещё нет своей записи: значения по умолчанию можно сохранить без изменений
  const [firstSetup] = useState(() => widgetId !== undefined && !(String(widgetId) in readPrefsFile()));
  const { scheme } = useTheme();
  const users = useStore((s) => s.users);
  const tasks = useStore((s) => s.tasks);
  const theme = useStore((s) => s.theme);
  const file = useMemo(() => (me ? widgetFile({ me, users, groups: allGroups, tasks }, theme, new Date()) : null), [me, users, allGroups, tasks, theme]);
  const [error, setError] = useState<string | undefined>();
  const [size, setSize] = useState<WidgetSize>('4x2');
  const preview = useMemo((): WidgetPreviewData => {
    const now = Date.now();
    const today = todayOf(now);
    const items = file ? visibleAt(file.items, now, 12, prefs.groups) : [];
    const dark = scheme === 'dark';
    const strip = (x: WidgetItem) => x.c.map((pair) => (dark ? pair[1] : pair[0]));
    return {
      header: widgetHeader(file?.groups ?? [], prefs.groups, today),
      days: faceDays(items, today).map((d) => ({
        key: d.date,
        label: d.label,
        rows: d.items.map((x) => ({ key: `${x.id}@${x.occ ?? ''}`, title: x.title, time: x.time ?? '—', strip: strip(x), done: x.d === true })),
      })),
      items: items.slice(0, 6).map((x) => ({ key: `${x.id}@${x.occ ?? ''}`, title: x.title, when: faceWhen(x.date, x.time, today, true), strip: strip(x) })),
      dark,
    };
  }, [file, prefs.groups, scheme]);

  const dirty = !!error || !samePrefs(prefs, baseline);
  const [dialog, setDialog] = useState<Dialog>(null);
  const dialogRef = useRef<Dialog>(null);
  const leaving = useRef(false);
  // Переход, остановленный beforeRemove: продолжаем его после решения пользователя
  const resumeRef = useRef<(() => void) | null>(null);

  const showDialog = useCallback((next: Dialog) => {
    dialogRef.current = next;
    setDialog(next);
  }, []);

  const close = useCallback(
    (saved: boolean) => {
      if (leaving.current) return;
      leaving.current = true;
      const resume = resumeRef.current;
      resumeRef.current = null;
      showDialog(null);
      if (widgetId !== undefined) finishWidgetConfig(saved);
      else if (resume) resume();
      else if (router.canGoBack()) router.back();
      else router.navigate(nav.profile());
    },
    [widgetId, showDialog],
  );

  const onStay = useCallback(() => {
    resumeRef.current = null;
    showDialog(null);
  }, [showDialog]);

  const onFail = useCallback(
    (e: unknown) => {
      console.warn('Настройки виджета не сохранены', e);
      setError('Не получилось сохранить настройки. Попробуйте ещё раз');
      onStay();
    },
    [onStay],
  );

  const save = useCallback(() => {
    if (leaving.current) return;
    try {
      writePrefsFile(widgetId !== undefined ? withWidgetPrefs(readPrefsFile(), widgetId, prefs) : withSharedPrefs(prefs));
      updateWidget();
      if (widgetId !== undefined) reloadWidget(widgetId);
      else reloadWidgets();
    } catch (e) {
      onFail(e);
      return;
    }
    setError(undefined);
    setBaseline(prefs);
    close(true);
  }, [prefs, widgetId, close, onFail]);

  const onSave = useCallback(() => {
    if (leaving.current) return;
    let needsConfirm = false;
    try {
      needsConfirm = widgetId === undefined && hasOwnPrefs(readPrefsFile());
    } catch (e) {
      onFail(e);
      return;
    }
    if (needsConfirm) showDialog('confirm');
    else save();
  }, [widgetId, save, onFail, showDialog]);

  const onDiscard = useCallback(() => {
    setPrefs(baseline);
    setError(undefined);
    close(false);
  }, [baseline, close]);

  const requestLeave = useCallback(() => {
    if (leaving.current || dialogRef.current) return;
    if (dirty) showDialog('changes');
    else close(false);
  }, [dirty, close, showDialog]);

  const onBlocked = useCallback(
    (resume: () => void) => {
      if (dialogRef.current) return;
      resumeRef.current = resume;
      showDialog('changes');
    },
    [showDialog],
  );

  // Подписываемся один раз, чтобы не перехватывать Back раньше открытого диалога
  const requestLeaveRef = useRef(requestLeave);
  useEffect(() => {
    requestLeaveRef.current = requestLeave;
  }, [requestLeave]);
  useEffect(() => {
    if (widgetId === undefined) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      requestLeaveRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [widgetId]);

  return (
    <>
      {widgetId === undefined ? <SharedLeaveGuard dirty={dirty} leaving={leaving} onBlocked={onBlocked} /> : null}
      <WidgetSettingsScreen
        prefs={prefs}
        preview={preview}
        size={size}
        onChangeSize={setSize}
        groups={groups}
        canSave={dirty || firstSetup}
        error={error}
        insets={insets}
        onChange={setPrefs}
        onCancel={requestLeave}
        onSave={onSave}
      />
      {dialog === 'changes' ? (
        <AccountDialog mode="changes" bottom={insets.bottom} canSave onStay={onStay} onDiscard={onDiscard} onSave={onSave} />
      ) : null}
      {dialog === 'confirm' ? (
        <AccountDialog
          mode="confirm"
          bottom={insets.bottom}
          danger={false}
          title="Применить ко всем виджетам?"
          message="На этом телефоне есть виджет со своими настройками. Если продолжить, их заменят общие настройки."
          label="Применить ко всем"
          onStay={onStay}
          onConfirm={save}
        />
      ) : null}
    </>
  );
}
