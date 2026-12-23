/**
 * Окно «Обратная связь»: сегменты «Ошибка / Предложение»; текст (или голосом);
 * снимок — свёрнут в превью, по «Изменить» открываются рамка, обрезка, на весь экран, убрать, отменить / вернуть;
 * свёрнутое «Что получит поддержка» — что уйдёт вместе с отзывом; одна кнопка отправки.
 * Вместе с отчётом уходят сведения (lib/diag.ts): приложение, устройство, экран, состояние, журнал событий, падение.
 * Своё окно-модалка поверх всего; рамка «впекается» в снимок снимком самого превью.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { FeedbackScreen } from '@/screens/account/FeedbackScreen';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { appendText, useDictation } from '@/containers/account/useDictation';
import { DEVICE } from '@/containers/account/FeedbackContainer';
import { sendFeedback, type FeedbackKind } from '@/lib/api';
import { clearBugText, dropForeignBugTexts, readBugText, saveBugText, useBug, type BugMode, type BugReportDraft } from '@/lib/bugReport';
import { ShotViewer } from './ShotViewer';
import { collectContext, logError } from '@/lib/diag';
import { captureView, cropImage, imageSize, jpegBase64 } from '@/lib/screenshot';
import { useStore } from '@/lib/store';
import { Icon, fonts, size as S, useInputColors, useTheme, type IconName } from '@/ui';

type Rect = { x: number; y: number; w: number; h: number };
type Mode = 'frame' | 'crop';

/** Предел длины отзыва, вместе с надиктованным */
const MAX_TEXT = 4000;
/** Вход из настроек: без снимка и служебного контекста */
const SETTINGS_ROUTE = '/settings/feedback';
const currentSession = (): unknown => useStore.getState().session;

const norm = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});
const big = (r: Rect | null): r is Rect => !!r && r.w > 12 && r.h > 12;

/** Состояние приложения для отчёта: только служебное, без текстов дел и заметок */
function appState(): Record<string, unknown> {
  const s = useStore.getState() as unknown as Record<string, unknown>;
  const len = (k: string) => (Array.isArray(s[k]) ? (s[k] as unknown[]).length : undefined);
  const pick = (k: string) => s[k];
  return {
    signedIn: !!pick('session'),
    currentGroupId: pick('currentGroupId'),
    tasksView: pick('tasksView'),
    calendarView: pick('calendarView'),
    calendarDate: pick('calendarDate'),
    theme: pick('theme'),
    micMode: pick('micMode'),
    voiceLang: pick('voiceLang'),
    net: pick('net'),
    outbox: len('outbox'),
    counts: { groups: len('groups'), tasks: len('tasks'), watch: len('watch'), wishes: len('wishes'), topics: len('topics'), ideas: len('ideas') },
  };
}

type Btn = { label?: string; icon?: IconName; on?: boolean; strong?: boolean; disabled?: boolean; onPress?: () => void; a11y?: string; style?: object };

/** Кнопка-плашка с тонкой рамкой: текст или значок */
function Tool({ label, icon, on, strong, disabled, onPress, a11y, style }: Btn) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.tool, icon && !label ? styles.toolIcon : styles.flex, { borderColor: strong ? c.text : c.border, backgroundColor: on ? c.text : c.panel }, disabled && styles.off, style]}
    >
      {icon ? <Icon name={icon} size={18} color={on ? c.bg : c.text} /> : null}
      {label ? <Text style={[styles.toolText, on && styles.toolTextOn, { color: on ? c.bg : c.text }]}>{label}</Text> : null}
    </Pressable>
  );
}

/** Кнопка-значок без рамки */
function HeadButton({ icon, size = 44, disabled, onPress, a11y }: { icon: IconName; size?: number; disabled?: boolean; onPress?: () => void; a11y: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={[styles.sq, { width: size, height: size }, disabled && styles.off]}
    >
      <Icon name={icon} size={20} color={c.text} />
    </Pressable>
  );
}

/** Скруглённая панель с тонкой рамкой */
function Box({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={[styles.box, { borderColor: c.border, backgroundColor: c.panel }]}>{children}</View>;
}

/** Название раздела, с которого снят экран */
const SCREENS: Record<string, string> = { '/': 'Домой', '/home': 'Домой', '/tasks': 'Дела', '/calendar': 'Дела', '/wishes': 'Хочу', '/watch': 'Смотреть', '/ideas': 'Заметки' };

const eventsWord = (n: number) => {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return 'событие';
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return 'события';
  return 'событий';
};

/** Что уйдёт вместе с отзывом — строками «Экран / Версия / …» */
function infoRows(ctx: Record<string, unknown>, crash: BugReportDraft['crash']): [string, string][] {
  const app = (ctx.app ?? {}) as { version?: string; build?: string | number };
  const dev = (ctx.device ?? {}) as { os?: string; osVersion?: string; model?: string | null };
  const st = (ctx.state ?? {}) as { net?: string; outbox?: number; tasksView?: string };
  const events = Array.isArray(ctx.events) ? ctx.events.length : 0;
  const route = String(ctx.route ?? '');
  const os = dev.os === 'ios' ? 'iOS' : dev.os === 'android' ? 'Android' : (dev.os ?? '');
  const rows: [string, string][] = [
    ['Экран', route || '—'],
    ['Версия', `${app.version ?? '—'} (${app.build ?? '—'})`],
    ['Телефон', [dev.model, `${os} ${dev.osVersion ?? ''}`.trim()].filter(Boolean).join(' · ')],
    ['Связь', `${st.net === 'offline' ? 'Нет связи' : 'Сервер отвечает'} · ${st.outbox ?? 0} в очереди`],
    ['Журнал', `${events} ${eventsWord(events)} · без текстов`],
  ];
  rows.push(['Состояние', 'Вход, группа, вид, дата, тема, голос, счётчики']);
  if (crash) rows.push(['Падение', crash.message.slice(0, 120)]);
  return rows;
}

/** Состояние снимка для «отменить / вернуть»: сам снимок (после обрезки — новый файл) и рамка на нём */
type Snap = { shot: string | null; frame: Rect | null };

export function FeedbackEditor({ draft, close, modalBack }: { draft: BugReportDraft; close: () => void; modalBack?: { current: (() => void) | null } }) {
  const insets = useSafeAreaInsets();
  const offline = useStore((state) => state.net === 'offline');
  const { c } = useTheme();
  const ic = useInputColors();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [hist, setHist] = useState<{ list: Snap[]; at: number }>({ list: [{ shot: draft.shot, frame: null }], at: 0 });
  const { shot, frame } = hist.list[hist.at]!;
  const [img, setImg] = useState<{ width: number; height: number } | null>(null);
  const [mode, setMode] = useState<Mode>('frame');
  const [crop, setCrop] = useState<Rect | null>(null);
  const [live, setLive] = useState<Rect | null>(null);
  const bugMode: BugMode = draft.crash ? 'crash' : 'normal';
  const fromSettings = draft.route === SETTINGS_ROUTE && !draft.shot && !draft.crash;
  const [session] = useState<unknown>(() => currentSession());
  const [saved] = useState(() => readBugText(bugMode, session));
  const [kind, setKind] = useState<FeedbackKind>(saved?.kind ?? 'bug');
  const [text, setText] = useState(saved?.text ?? '');
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const [editing, setEditing] = useState(false);
  const [zoom, setZoom] = useState(false);
  const preview = useRef<View>(null);
  // Пока идёт диктовка, поле не редактируется — text здесь актуален
  const dictation = useDictation((t) => {
    const next = appendText(text, t);
    setText(next.slice(0, MAX_TEXT));
    if (next.length > MAX_TEXT) setError(`Поместилось не всё — предел ${MAX_TEXT} знаков`);
  }, setError);
  const rows = useMemo<[string, string][]>(
    () => (fromSettings ? [] : infoRows(collectContext(draft.route, appState()), draft.crash)),
    [draft, fromSettings],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Черновик в памяти: переживает закрытие формы любым способом
  useEffect(() => {
    if (currentSession() === session) saveBugText(bugMode, { session, text, kind });
  }, [bugMode, session, text, kind]);

  const push = useCallback((next: Snap) => {
    setHist((h) => ({ list: [...h.list.slice(0, h.at + 1), next], at: h.at + 1 }));
    setCrop(null);
  }, []);
  const undo = useCallback(() => {
    setHist((h) => ({ ...h, at: Math.max(0, h.at - 1) }));
    setCrop(null);
  }, []);
  const redo = useCallback(() => {
    setHist((h) => ({ ...h, at: Math.min(h.list.length - 1, h.at + 1) }));
    setCrop(null);
  }, []);

  useEffect(() => {
    if (!shot) return setImg(null);
    let alive = true;
    imageSize(shot)
      .then((sz) => alive && setImg(sz))
      .catch(() => alive && setImg({ width: screenW, height: screenH }));
    return () => {
      alive = false;
    };
  }, [shot, screenW, screenH]);

  // Превью — во всю ширину блока, не выше 60% экрана
  const box = useMemo(() => {
    if (!img) return null;
    const maxW = screenW - 32 - 2 * S.border - 16;
    const maxH = screenH * 0.6;
    const k = Math.min(maxW / img.width, maxH / img.height);
    return { w: img.width * k, h: img.height * k, k };
  }, [img, screenW, screenH]);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const boxRef = useRef(box);
  boxRef.current = box;
  const snapRef = useRef({ shot, frame });
  snapRef.current = { shot, frame };
  const draw = useMemo(() => {
    let a = { x: 0, y: 0 };
    const inside = (x: number, y: number) => {
      const b = boxRef.current;
      return b ? { x: Math.min(Math.max(x, 0), b.w), y: Math.min(Math.max(y, 0), b.h) } : { x, y };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        a = inside(e.nativeEvent.locationX, e.nativeEvent.locationY);
        setLive(null);
      },
      onPanResponderMove: (_e, g) => setLive(norm(a, inside(a.x + g.dx, a.y + g.dy))),
      onPanResponderRelease: (_e, g) => {
        const r = norm(a, inside(a.x + g.dx, a.y + g.dy));
        setLive(null);
        if (!big(r)) return;
        if (modeRef.current === 'frame') push({ shot: snapRef.current.shot, frame: r });
        else setCrop(r);
      },
    });
  }, [push]);

  /** Обрезать снимок по выделению: превью → пиксели картинки */
  const applyCrop = useCallback(async () => {
    if (!shot || !box || !big(crop)) return;
    try {
      const out = await cropImage(shot, { x: crop.x / box.k, y: crop.y / box.k, w: crop.w / box.k, h: crop.h / box.k });
      setImg({ width: out.width, height: out.height });
      push({ shot: out.uri, frame: null });
      setMode('frame');
    } catch (e) {
      logError(e);
      setError('Не обрезалось');
    }
  }, [shot, box, crop, push]);

  /** Последний снимок до удаления — для «вернуть снимок» */
  const lastShot = useMemo(() => {
    for (let i = hist.at; i >= 0; i--) {
      const s = hist.list[i]!.shot;
      if (s) return hist.list[i]!;
    }
    return null;
  }, [hist]);

  const recording = dictation.state === 'recording';
  const idle = dictation.state === 'idle';

  const send = useCallback(async () => {
    if (busy || !idle) return;
    if (!text.trim() && !shot && !draft.crash) return setError(kind === 'bug' ? 'Опишите, что пошло не так' : 'Опишите идею');
    setBusy(true);
    setError(null);
    let screenshot: string | null = null;
    try {
      if (shot) {
        // Рамка — впекается снимком превью (без выделения обрезки), иначе — сам снимок
        const uri = frame ? await captureView(preview) : shot;
        const sz = frame ? await imageSize(uri) : (img ?? (await imageSize(uri)));
        screenshot = await jpegBase64(uri, sz.width);
      }
    } catch (e) {
      logError(e);
    }
    const body = text.trim() || (draft.crash ? 'Приложение упало' : 'Без описания');
    // Из настроек — только текст и устройство, контекст даже не собираем
    if (currentSession() !== session || !mounted.current) return;
    const problem = fromSettings
      ? await sendFeedback(kind, body, DEVICE)
      : await sendFeedback(kind, body, DEVICE, {
          screenshot,
          context: collectContext(draft.route, appState(), {
            ...(draft.crash && { crash: draft.crash }),
            ...(shot && !screenshot && { screenshotFailed: true }),
          }),
        });
    setBusy(false);
    if (problem) return setError(problem);
    if (currentSession() !== session) return;
    clearBugText(bugMode, text);
    useStore.getState().notice('Отправлено');
    // Форму могли закрыть и открыть заново, пока шла отправка
    if (mounted.current) close();
  }, [busy, idle, text, shot, frame, img, draft, kind, close, bugMode, fromSettings, session]);

  if (fromSettings) {
    return (
      <FeedbackScreen
        insets={insets}
        modalBack={modalBack}
        onBack={close}
        kind={kind}
        onChangeKind={setKind}
        text={text}
        onChangeText={(value) => { setError(null); setText(value); }}
        device={DEVICE}
        dictate={dictation.state}
        onDictate={dictation.toggle}
        busy={busy}
        error={error}
        offline={offline}
        onCancelDictation={dictation.cancel}
        onDiscardDraft={() => { if (currentSession() === session) clearBugText(bugMode, text); }}
        onSend={send}
      />
    );
  }

  const rectStyle = (r: Rect, color: string, dashed?: boolean) => ({
    left: r.x,
    top: r.y,
    width: r.w,
    height: r.h,
    borderColor: color,
    borderStyle: dashed ? ('dashed' as const) : ('solid' as const),
  });
  const shown = crop ?? (mode === 'crop' ? live : null);
  const canCrop = mode === 'crop' && big(crop);
  // Свёрнутый снимок — то же полноразмерное превью под масштабом: рамка впекается без потери качества
  const full = box ? { w: box.w + 2, h: box.h + 2 } : null;
  const thumbK = full ? Math.min(72 / full.w, 106 / full.h) : 1;
  const thumb = full ? { w: full.w * thumbK, h: full.h * thumbK } : null;
  const sendLabel = shot && !text.trim() && !draft.crash ? 'Отправить снимок' : 'Отправить';

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: c.bg }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.head}>
          <HeadButton icon="back" a11y="Закрыть" onPress={close} />
          <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, styles.flex, { color: c.text }]}>
            {draft.crash ? 'Сбой приложения' : 'Обратная связь'}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" scrollEnabled={!live}>
          <View style={[styles.seg, { backgroundColor: c.alt }]}>
            <Tool label="Ошибка" style={[styles.segItem, kind !== 'bug' && styles.segOff]} on={kind === 'bug'} onPress={() => setKind('bug')} />
            <Tool label="Предложение" style={[styles.segItem, kind !== 'idea' && styles.segOff]} on={kind === 'idea'} onPress={() => setKind('idea')} />
          </View>

          <Box>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              editable={!busy && idle}
              accessibilityLabel="Текст отзыва"
              maxLength={MAX_TEXT}
              placeholder={draft.crash ? 'Комментарий — по желанию' : kind === 'bug' ? 'Что произошло и как это повторить?' : 'Что предлагаете?'}
              placeholderTextColor={c.muted}
              textAlignVertical="top"
              underlineColorAndroid="transparent"
              selectionColor={ic.selectionColor}
              cursorColor={ic.cursorColor}
              style={[styles.input, { color: c.text }]}
            />
            <View style={styles.inputFoot}>
              <Text accessibilityLabel={`Знаков: ${text.length} из ${MAX_TEXT}`} style={[styles.count, { color: text.length >= MAX_TEXT ? c.red : c.muted }]}>
                {`${text.length} / ${MAX_TEXT}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={recording ? 'Остановить и распознать' : 'Надиктовать'}
                disabled={busy || dictation.state === 'working'}
                onPress={() => void dictation.toggle()}
                hitSlop={4}
                style={[styles.mic, recording && { backgroundColor: c.red }]}
              >
                {dictation.state === 'working' ? (
                  <ActivityIndicator size="small" color={c.muted} />
                ) : recording ? (
                  <View style={[styles.stop, { backgroundColor: c.bg }]} />
                ) : (
                  <Icon name="mic" size={22} color={c.accent} />
                )}
              </Pressable>
            </View>
          </Box>

          {draft.shot ? (
            <Box>
              {editing ? (
                <View style={[styles.shotHead, { borderBottomColor: c.hair }]}>
                  <Text style={[styles.label, styles.flex, { color: c.text }]}>Снимок</Text>
                  <HeadButton icon="undo" size={40} a11y="Отменить" disabled={hist.at === 0} onPress={undo} />
                  <HeadButton icon="redo" size={40} a11y="Вернуть" disabled={hist.at === hist.list.length - 1} onPress={redo} />
                  <Pressable accessibilityRole="button" onPress={() => (setCrop(null), setEditing(false))} style={styles.link}>
                    <Text style={[styles.linkText, { color: c.text }]}>Готово</Text>
                  </Pressable>
                </View>
              ) : null}
              {shot && box && full && thumb ? (
                <>
                  <View style={editing ? styles.shotWrap : styles.shotRow}>
                    <View collapsable={false} style={editing ? null : [styles.thumb, { width: thumb.w, height: thumb.h }]}>
                    <View
                      style={[
                        styles.shot,
                        { borderColor: c.hair },
                        !editing && {
                          position: 'absolute',
                          left: (thumb.w - full.w) / 2,
                          top: (thumb.h - full.h) / 2,
                          width: full.w,
                          height: full.h,
                          transform: [{ scale: thumbK }],
                        },
                      ]}
                    >
                      <View ref={preview} collapsable={false} style={{ width: box.w, height: box.h }}>
                        <Image source={{ uri: shot }} style={{ width: box.w, height: box.h }} resizeMode="stretch" />
                        {frame ? <View pointerEvents="none" style={[styles.rect, rectStyle(frame, c.red)]} /> : null}
                      </View>
                      {shown ? (
                        <>
                          <View pointerEvents="none" style={[styles.dim, { left: 0, top: 0, width: box.w, height: shown.y }]} />
                          <View pointerEvents="none" style={[styles.dim, { left: 0, top: shown.y + shown.h, width: box.w, height: box.h - shown.y - shown.h }]} />
                          <View pointerEvents="none" style={[styles.dim, { left: 0, top: shown.y, width: shown.x, height: shown.h }]} />
                          <View pointerEvents="none" style={[styles.dim, { left: shown.x + shown.w, top: shown.y, width: box.w - shown.x - shown.w, height: shown.h }]} />
                          <View pointerEvents="none" style={[styles.rect, styles.cropRect, rectStyle(shown, c.text, true)]} />
                          {[
                            [shown.x, shown.y],
                            [shown.x + shown.w, shown.y],
                            [shown.x, shown.y + shown.h],
                            [shown.x + shown.w, shown.y + shown.h],
                          ].map(([x, y], i) => (
                            <View key={i} pointerEvents="none" style={[styles.handle, { left: x! - 5, top: y! - 5, backgroundColor: c.text, borderColor: c.bg }]} />
                          ))}
                        </>
                      ) : null}
                      {live && mode === 'frame' ? <View pointerEvents="none" style={[styles.rect, rectStyle(live, c.red)]} /> : null}
                      {editing ? <View {...draw.panHandlers} style={StyleSheet.absoluteFill} /> : null}
                    </View>
                    </View>
                    {editing ? null : (
                      <>
                        <View style={styles.flex}>
                          <Text numberOfLines={1} style={[styles.shotTitle, { color: c.text }]}>Снимок экрана</Text>
                          {SCREENS[draft.route.split('?')[0] ?? ''] ? <Text style={[styles.infoSub, { color: c.muted }]}>{SCREENS[draft.route.split('?')[0] ?? '']}</Text> : null}
                          <Pressable accessibilityRole="button" accessibilityLabel="Изменить снимок" onPress={() => setEditing(true)} style={styles.shotEdit}>
                            <Icon name="edit" size={18} color={c.accent} />
                            <Text style={[styles.linkText, { color: c.accent }]}>Изменить</Text>
                          </Pressable>
                        </View>
                        <Pressable accessibilityRole="button" accessibilityLabel="Убрать снимок" hitSlop={8} onPress={() => push({ shot: null, frame: null })} style={[styles.shotOff, { backgroundColor: c.alt }]}>
                          <Icon name="close" size={16} color={c.text} />
                        </Pressable>
                      </>
                    )}
                  </View>
                  {editing ? (
                    <View style={[styles.tools, { borderTopColor: c.hair }]}>
                      <Tool label="Рамка" on={mode === 'frame'} onPress={() => (setMode('frame'), setCrop(null))} />
                      <Tool label="Обрезка" on={mode === 'crop'} onPress={() => setMode('crop')} />
                      {canCrop ? (
                        <Tool label="Обрезать" strong style={styles.wide} onPress={() => void applyCrop()} />
                      ) : (
                        <>
                          <Tool icon="expand" a11y="На весь экран" onPress={() => setZoom(true)} />
                          <Tool icon="trash" a11y="Убрать снимок" onPress={() => push({ shot: null, frame: null })} />
                        </>
                      )}
                    </View>
                  ) : null}
                </>
              ) : !shot && lastShot ? (
                <View style={styles.restore}>
                  <Tool label="Вернуть снимок" onPress={() => push({ shot: lastShot.shot, frame: lastShot.frame })} />
                </View>
              ) : (
                <View style={styles.loading}>
                  <ActivityIndicator size="small" color={c.muted} />
                </View>
              )}
            </Box>
          ) : null}

          <View>
            <Pressable accessibilityRole="button" accessibilityLabel="Что получит поддержка" accessibilityState={{ expanded: info }} onPress={() => setInfo((v) => !v)} style={styles.infoRow}>
              <Icon name="info" size={22} color={c.text} />
              <View style={styles.flex}>
                <Text style={[styles.shotTitle, { color: c.text }]}>Что получит поддержка</Text>
                <Text numberOfLines={1} style={[styles.infoSub, { color: c.muted }]}>Профиль · Устройство · Диагностика</Text>
              </View>
              <Icon name={info ? 'chevronDown' : 'chevronRight'} size={14} color={c.muted} />
            </Pressable>
            {info
              ? rows.map(([k, v]) => (
                  <View key={k} style={[styles.kv, { borderTopColor: c.hair }]}>
                    <Text style={[styles.kvKey, { color: c.muted, borderRightColor: c.hair }]}>{k}</Text>
                    <Text style={[styles.kvValue, { color: c.text }]}>{v}</Text>
                  </View>
                ))
              : null}
          </View>
          <Text style={[styles.note, { color: c.muted }]}>
            {`Отправим тип отзыва, текст${shot ? ', снимок' : ''}${draft.crash ? ', данные о падении' : ''} и всё, что перечислено в «Что получит поддержка».`}
          </Text>
          {error ? <Text style={[styles.error, { color: c.red }]}>{error}</Text> : null}
        </ScrollView>
        <ShotViewer
          uri={zoom ? shot : null}
          size={img}
          frame={frame && box ? { x: frame.x / box.k, y: frame.y / box.k, w: frame.w / box.k, h: frame.h / box.k } : null}
          onClose={() => setZoom(false)}
        />
        <View style={[styles.buttons, { borderTopColor: c.hair }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sendLabel}
            accessibilityState={{ disabled: busy || !idle, busy }}
            disabled={busy || !idle}
            onPress={() => void send()}
            style={[styles.button, { backgroundColor: c.text }, (busy || !idle) && styles.dimmed]}
          >
            {busy ? <ActivityIndicator size="small" color={c.bg} /> : <Text style={[styles.buttonText, { color: c.bg }]}>{sendLabel}</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Окно отчёта — открыто, пока в useBug есть черновик */
export function BugReport() {
  const modalBack = useRef<(() => void) | null>(null);
  const draft = useBug((s) => s.report);
  const session = useStore((s) => s.session);
  useEffect(() => dropForeignBugTexts(session), [session]);
  const close = useBug((s) => s.close);
  return (
    <Modal visible={!!draft} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => modalBack.current ? modalBack.current() : close()}>
      {draft ? <FeedbackEditor modalBack={modalBack} close={close} key={`${draft.crash ? 'crash' : 'normal'}:${draft.route}:${draft.shot ?? ''}`} draft={draft} /> : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  head: { height: 44, marginTop: 12, marginLeft: 4, marginRight: 16, flexDirection: 'row', alignItems: 'center', gap: 4 },
  sq: { alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.sans700, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  box: { borderWidth: S.hairline, borderRadius: 10, overflow: 'hidden' },
  label: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  link: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: fonts.sans700, fontSize: 14, lineHeight: 20 },
  shotHead: { minHeight: 44, paddingLeft: 12, paddingRight: 4, flexDirection: 'row', alignItems: 'center', borderBottomWidth: S.hairline },
  shotRow: { minHeight: 130, paddingVertical: 12, paddingLeft: 24, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 26 },
  shotTitle: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 22 },
  shotEdit: { minHeight: 44, marginBottom: -8, flexDirection: 'row', alignItems: 'center', gap: 7 },
  shotOff: { position: 'absolute', top: 9, right: 9, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  infoSub: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  thumb: { borderRadius: 6, overflow: 'hidden' },
  restore: { flexDirection: 'row', padding: 8 },
  shotWrap: { padding: 8, alignItems: 'center' },
  shot: { borderWidth: 1, overflow: 'hidden' },
  rect: { position: 'absolute', borderWidth: 2.5 },
  cropRect: { borderWidth: 2 },
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.45)' },
  handle: { position: 'absolute', width: 10, height: 10, borderWidth: 1.5 },
  tools: { flexDirection: 'row', gap: 6, padding: 8, borderTopWidth: S.hairline },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 9 },
  segItem: { height: 40, borderWidth: 0, borderRadius: 6 },
  segOff: { backgroundColor: 'transparent' },
  tool: { height: 40, borderWidth: S.hairline, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  toolIcon: { width: 40 },
  wide: { flex: 1.3 },
  toolText: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  toolTextOn: { fontFamily: fonts.sans700 },
  loading: { height: 80, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  dimmed: { opacity: 0.4 },
  input: { minHeight: 150, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8, fontFamily: fonts.sans400, fontSize: 15, lineHeight: 20 },
  inputFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, paddingRight: 6, paddingBottom: 6 },
  count: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  note: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  mic: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 12, height: 12, borderRadius: 2 },
  infoRow: { minHeight: 56, paddingHorizontal: 2, flexDirection: 'row', alignItems: 'center', gap: 8 },
  kv: { flexDirection: 'row', borderTopWidth: S.hairline },
  kvKey: { width: 100, paddingLeft: 12, paddingRight: 8, paddingVertical: 8, borderRightWidth: 0, fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  kvValue: { flex: 1, paddingLeft: 8, paddingRight: 12, paddingVertical: 8, fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  error: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: S.hairline },
  button: { flex: 1, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.sans700, fontSize: 15, lineHeight: 20 },
});
