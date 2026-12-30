/**
 * Шторка записи голосовой команды и разбора (макет press) и общие части голосовых экранов: VoicePanel, VoiceMeter, VoiceAction.
 * Без Modal: он перехватил бы палец, который держит REC.
 *   Запись (header.live): шторка и затемнение заканчиваются над нижней навигацией — REC видна и нажимается.
 *     hold — подсказки и прогресс жеста отмены вместо кнопок; tap — кнопки из actions.
 *   Разбор: шторка до низа экрана, записанная волна и кнопки из actions.
 */
import { useDensity } from '@/ui/density';
import { memo, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { dragProgress } from '@/adapters/voice/recording';
import { useStore } from '@/lib/store';
import { useTinyPreview, useTinyProgress, useTinySpeech as tinyEnabled } from '@/lib/tinySpeech';
import { DIALOG_WIDTH, PushButton, SheetHead, WIN, fonts, size as S, space, type as T, useDesktop, useTheme } from '@/ui';
import { Meter } from '../account/components/AccountMenu';
import type { RecDrag } from '@/ui/BottomNav';
import type { RecordingMode, SheetAction, VoiceSheetHeader } from './types';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type RecordingSheetProps = {
  /** live — идёт запись; иначе разбор */
  header: VoiceSheetHeader;
  mode: RecordingMode;
  /** Ряд кнопок; пусто — без ряда (запись пальцем) */
  actions: readonly SheetAction[];
  /** Сдвиг пальца на REC (UI-поток): по нему заполняется прогресс отмены. Нет — стоит на месте */
  drag?: RecDrag | null;
  bottomInset?: number;
  /** Нажатие на затемнение или крестик */
  onClose?: () => void;
  /** Остаток команд на сегодня; нет данных — «Остаток неизвестен» */
  quota?: VoiceQuota | null;
  /** Палец удержан достаточно долго: можно отпускать */
  ready?: boolean;
};

export type VoiceQuota = { used: number; left: number; limit: number };

export type VoicePanelProps = {
  title: string;
  onClose?: () => void;
  bottomInset?: number;
  /** Идёт запись: низ панели и затемнения — над навигацией */
  live?: boolean;
  children: ReactNode;
};

export type VoiceActionProps = {
  label: string;
  onPress?: () => void;
  tone?: 'primary' | 'default' | 'subtle' | 'danger';
  /** Кнопка в ряду: делит ширину с соседями */
  row?: boolean;
};

const BARS = 54;
const BAR_MIN = 3;
const BAR_MAX = 42;
const TRACK = 80;
const THUMB = 9;

/** Шторка на телефоне, окно по центру на компьютере */
export function VoicePanel({ title, onClose, bottomInset = 0, live = false, children }: VoicePanelProps) {
  const { c } = useTheme();
  const desktop = useDesktop();
  const { nav } = useDensity();
  const navTop = bottomInset + S.navBottom + nav + WIN.nav;
  const bottom = live && !desktop ? navTop : 0;
  const paddingBottom = 17 + (live || desktop ? 0 : bottomInset);
  return (
    <View pointerEvents="box-none" style={[styles.area, desktop ? styles.center : styles.end, { bottom }]}>
      <Pressable
        accessibilityRole="button"
        accessible={false}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
      />
      <View
        style={[
          styles.panel,
          desktop ? styles.dialog : styles.sheet,
          { backgroundColor: c.bg, borderColor: c.border, paddingBottom },
        ]}
      >
        {desktop ? null : <View style={[styles.grabber, { backgroundColor: c.hairStrong }]} />}
        <View accessibilityLiveRegion="polite"><SheetHead title={title} onClose={onClose} /></View>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollBody}
          alwaysBounceVertical={false}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

/** Остаток голосовых команд на сегодня */
export const VoiceMeter = memo(function VoiceMeter({ quota, top }: { quota?: VoiceQuota | null; top?: number }) {
  const { c } = useTheme();
  let status = '';
  if (quota) {
    if (quota.left <= 0) status = 'Лимит исчерпан';
    else if (quota.left === 1) status = 'Осталась одна';
    else status = `Осталось ${quota.left} из ${quota.limit}`;
  }
  return (
    <View style={[styles.meter, top ? { marginTop: top } : null]}>
      {quota ? <Meter used={quota.used} limit={quota.limit} /> : null}
      <View style={styles.meterRow}>
        <Text style={[T.caption, { color: c.muted }]}>{quota ? 'Команды сегодня' : 'Остаток неизвестен'}</Text>
        {quota ? <Text style={[T.caption, { fontFamily: fonts.mono600, color: quota.left <= 0 ? c.red : c.text }]}>{status}</Text> : null}
      </View>
    </View>
  );
});

/** Кнопка голосовых экранов */
export const VoiceAction = memo(function VoiceAction({ label, onPress, tone = 'default', row = false }: VoiceActionProps) {
  return (
    <PushButton
      label={label}
      kind={tone === 'primary' ? 'primary' : tone === 'danger' ? 'danger' : 'plain'}
      disabled={!onPress}
      onPress={onPress}
      style={row ? styles.actionRow : undefined}
    />
  );
});

/** Последние уровни записи; пока их мало, слева тишина */
const Wave = memo(function Wave({ levels, color }: { levels: readonly number[]; color: string }) {
  const start = levels.length - BARS;
  return (
    <View style={styles.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: BARS }, (_, i) => {
        const level = levels[start + i] ?? 0;
        const height = Math.max(BAR_MIN, Math.min(BAR_MAX, (level / 100) * BAR_MAX));
        return <View key={i} style={[styles.bar, { height, backgroundColor: color }]} />;
      })}
    </View>
  );
});

/** Подсказки при удержании REC и прогресс жеста отмены */
const HoldHint = memo(function HoldHint({ drag, ready }: { drag?: RecDrag | null; ready: boolean }) {
  const { c } = useTheme();
  const calm = useAnimatedStyle(() => {
    const p = drag ? dragProgress(drag.x.value, drag.y.value) : 0;
    return { opacity: p > 0.5 ? 0 : 1 };
  });
  const alert = useAnimatedStyle(() => {
    const p = drag ? dragProgress(drag.x.value, drag.y.value) : 0;
    return { opacity: p > 0.5 ? 1 : 0 };
  });
  const fill = useAnimatedStyle(() => {
    const p = drag ? dragProgress(drag.x.value, drag.y.value) : 0;
    return { width: THUMB / 2 + (TRACK - THUMB) * p };
  });
  const thumb = useAnimatedStyle(() => {
    const p = drag ? dragProgress(drag.x.value, drag.y.value) : 0;
    return { transform: [{ translateX: -(TRACK - THUMB) * p }] };
  });
  return (
    <View style={styles.hold} pointerEvents="none">
      <Text style={[styles.prompt, { color: c.text }]}>
        {ready ? 'Отпустите для разбора' : 'Удерживайте микрофон'}
      </Text>
      {/* Два слоя вместо анимации цвета: текст остаётся на общем ScaledText */}
      <View style={styles.hintBox}>
        <Animated.View style={calm}>
          <Text style={[styles.hint, { color: c.muted }]}>‹ Влево или вверх для отмены</Text>
        </Animated.View>
        <Animated.View
          style={[styles.hintOver, alert]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={[styles.hint, { color: c.red }]}>‹ Влево или вверх для отмены</Text>
        </Animated.View>
      </View>
      <View style={styles.gesture}>
        <View style={[styles.gestureTrack, { backgroundColor: c.hair }]}>
          <Animated.View style={[styles.gestureFill, { backgroundColor: c.red }, fill]} />
        </View>
        <Animated.View style={[styles.thumb, { backgroundColor: c.red }, thumb]} />
      </View>
    </View>
  );
});

const PREVIEW_CHARS = 160;

/** Конец фразы в одну строку, начало отрезается по границе слова */
function previewTail(text: string) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= PREVIEW_CHARS) return line;
  const tail = line.slice(-PREVIEW_CHARS);
  const space = tail.indexOf(' ');
  return `…${space >= 0 ? tail.slice(space + 1) : tail}`;
}

/** Живые слова под волной: место занято заранее, видны всегда последние слова */
function LivePreview({ live }: { live: boolean }) {
  const { c } = useTheme();
  const lang = useStore((s) => s.voiceLang);
  const words = previewTail(useTinyPreview());
  const progress = useTinyProgress();
  const hint = progress === null ? 'Слова появятся здесь' : `Загрузка распознавания · ${progress}%`;
  const scroll = useRef<ScrollView>(null);
  const toEnd = () => scroll.current?.scrollToEnd({ animated: false });
  const enabled = tinyEnabled(lang);
  // После остановки строка нужна, только пока модель ещё качается.
  if (!enabled || (!live && progress === null)) return null;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      scrollEnabled={false}
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={toEnd}
      onLayout={toEnd}
      style={styles.preview}
    >
      <Text style={[styles.previewText, { color: words ? c.text : c.muted }]}>{words || hint}</Text>
    </ScrollView>
  );
}

export const RecordingSheet = memo(function RecordingSheet({
  header,
  mode,
  actions,
  drag,
  bottomInset = 0,
  onClose,
  quota,
  ready = false,
}: RecordingSheetProps) {
  const { c } = useTheme();
  const live = header.live === true;
  return (
    <VoicePanel title={live ? 'Говорите' : 'Разбираем фразу…'} onClose={onClose} bottomInset={bottomInset} live={live}>
      <View style={styles.sound}>
        <Wave levels={header.levels ?? []} color={live ? c.red : c.muted} />
        <Text style={[styles.duration, { color: c.text }]}>{header.duration}</Text>
      </View>
      <LivePreview live={live} />
      {live ? <VoiceMeter quota={quota} /> : null}
      {live && mode === 'hold' ? (
        <HoldHint drag={drag} ready={ready} />
      ) : actions.length ? (
        <View style={styles.actions}>
          {actions.map((action) => (
            <VoiceAction key={action.key} label={action.label} tone={action.tone} onPress={action.onPress} row />
          ))}
        </View>
      ) : null}
    </VoicePanel>
  );
});

const styles = StyleSheet.create({
  area: { position: 'absolute', left: 0, right: 0, top: 0 },
  end: { justifyContent: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center' },
  panel: { maxHeight: '94%', paddingTop: spacing[8], paddingHorizontal: space.side, gap: spacing[10] },
  sheet: { width: '100%', borderTopLeftRadius: radius.section, borderTopRightRadius: radius.section, borderTopWidth: S.border },
  dialog: { width: DIALOG_WIDTH, maxWidth: '92%', borderRadius: radius.control, borderWidth: S.border },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, marginBottom: spacing[4] },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollBody: { gap: spacing[10] },
  meter: { gap: spacing[6] },
  meterRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing[4], columnGap: spacing[7] },
  actionRow: { flex: 1 },
  actions: { flexDirection: 'row', gap: spacing[8] },
  sound: { height: controlSize[52], flexDirection: 'row', alignItems: 'center', gap: spacing[14] },
  wave: { flex: 1, minWidth: 0, height: BAR_MAX, flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  bar: { flex: 1, maxWidth: 5,},
  preview: { flexGrow: 0, flexShrink: 0, minHeight: 22 },
  previewText: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 22 },
  duration: { fontFamily: fonts.mono600, fontSize: 22, lineHeight: 28, letterSpacing: -0.66 },
  hold: { alignItems: 'center', gap: spacing[8], paddingTop: spacing[7], paddingBottom: spacing[3] },
  prompt: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  hintBox: { minHeight: 21, justifyContent: 'center' },
  hintOver: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' },
  hint: { fontFamily: fonts.sans400, fontSize: 13, textAlign: 'center' },
  gesture: { width: TRACK, height: THUMB, justifyContent: 'center' },
  gestureTrack: { width: TRACK, height: 3, overflow: 'hidden' },
  gestureFill: { position: 'absolute', right: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute', right: 0, top: 0, width: THUMB, borderRadius: radius.control, height: THUMB,},
});
