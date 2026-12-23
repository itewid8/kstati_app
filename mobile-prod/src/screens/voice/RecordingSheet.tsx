/**
 * Шторка записи голосовой команды и разбора (макет press) и общие части голосовых экранов: VoicePanel, VoiceMeter, VoiceAction.
 * Без Modal: он перехватил бы палец, который держит REC.
 *   Запись (header.live): шторка и затемнение заканчиваются над нижней навигацией — REC видна и нажимается.
 *     hold — подсказки и прогресс жеста отмены вместо кнопок; tap — кнопки из actions.
 *   Разбор: шторка до низа экрана, записанная волна и кнопки из actions.
 */
import { useDensity } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { dragProgress } from '@/adapters/voice/recording';
import { DIALOG_WIDTH, Icon, WIN, fonts, size as S, useDesktop, useTheme } from '@/ui';
import type { RecDrag } from '@/ui/BottomNav';
import type { RecordingMode, SheetAction, VoiceSheetHeader } from './types';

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

/** До этой ширины экрана — узкая вёрстка */
const NARROW = 365;
const BARS = 54;
const BAR_MIN = 3;
const BAR_MAX = 42;
const TRACK = 80;
const THUMB = 9;
const METER_FILL = '#3c76e4';

const tileColor = (dark: boolean) => (dark ? '#2c2e2e' : '#e7e7e0');

function useNarrow() {
  return useWindowDimensions().width <= NARROW;
}

/** Шторка на телефоне, окно по центру на компьютере */
export function VoicePanel({ title, onClose, bottomInset = 0, live = false, children }: VoicePanelProps) {
  const { c, dark } = useTheme();
  const desktop = useDesktop();
  const narrow = useNarrow();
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
        style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#00000088' : '#171b243e' }]}
      />
      <View
        style={[
          styles.panel,
          desktop ? styles.dialog : styles.sheet,
          { backgroundColor: c.bg, paddingHorizontal: narrow ? 13 : 17, paddingBottom },
        ]}
      >
        <View style={styles.head}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.title, narrow ? styles.titleNarrow : null, { color: c.text }]}>
            {title}
          </Text>
          {onClose ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
              <Icon name="close" size={21} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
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
  const { dark, c } = useTheme();
  let status = '';
  let percent = 0;
  if (quota) {
    if (quota.left <= 0) status = 'Лимит исчерпан';
    else if (quota.left === 1) status = 'Осталась одна';
    else status = `Осталось ${quota.left} из ${quota.limit}`;
    percent = quota.limit > 0 ? Math.min(100, Math.max(0, (quota.used / quota.limit) * 100)) : 100;
  }
  return (
    <View style={[styles.meter, { marginTop: top ?? 19 }]}>
      <View style={styles.meterRow}>
        <Text style={[styles.meterLabel, { color: c.muted }]}>{quota ? 'Команды на сегодня' : 'Остаток неизвестен'}</Text>
        {quota ? <Text style={[styles.meterValue, { color: c.accent }]}>{status}</Text> : null}
      </View>
      <View style={[styles.meterTrack, { backgroundColor: tileColor(dark) }]}>
        <View style={[styles.meterFill, { width: `${percent}%` }]} />
      </View>
    </View>
  );
});

/** Кнопка голосовых экранов */
export const VoiceAction = memo(function VoiceAction({ label, onPress, tone = 'default', row = false }: VoiceActionProps) {
  const { dark, c } = useTheme();
  const narrow = useNarrow();
  const backgroundColor = tone === 'primary' ? c.text : tone === 'subtle' ? 'transparent' : tileColor(dark);
  const color = tone === 'primary' ? c.bg : tone === 'subtle' ? c.accent : tone === 'danger' ? c.red : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        row ? styles.actionRow : styles.actionFull,
        { minHeight: narrow ? 44 : 47, backgroundColor, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.actionText, narrow ? styles.actionTextNarrow : null, { color }]}>{label}</Text>
    </Pressable>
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
  const { dark, c } = useTheme();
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
      <Text style={[styles.prompt, { color: ready ? c.accent : c.text }]}>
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
        <View style={[styles.gestureTrack, { backgroundColor: tileColor(dark) }]}>
          <Animated.View style={[styles.gestureFill, { backgroundColor: c.red }, fill]} />
        </View>
        <Animated.View style={[styles.thumb, { backgroundColor: c.red }, thumb]} />
      </View>
    </View>
  );
});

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
  panel: { maxHeight: '94%', paddingTop: 10, overflow: 'hidden' },
  sheet: { width: '100%', borderTopLeftRadius: 17, borderTopRightRadius: 17 },
  dialog: { width: DIALOG_WIDTH, maxWidth: '92%', borderRadius: 17 },
  head: { minHeight: 45, flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans700, fontSize: 22, lineHeight: 26, letterSpacing: -0.6 },
  titleNarrow: { fontSize: 20 },
  close: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  // Оставить место под обводку цитаты и отступ чекбокса за краем текста.
  scroll: { flexGrow: 0, flexShrink: 1, marginHorizontal: -7 },
  scrollBody: { paddingHorizontal: 7 },
  meter: { marginBottom: 12 },
  meterRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 4, columnGap: 7 },
  meterLabel: { fontFamily: fonts.sans400, fontSize: 12.5, lineHeight: 17 },
  meterValue: { fontFamily: fonts.sans500, fontSize: 12.5, lineHeight: 17 },
  meterTrack: { height: 4, marginTop: 9, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: 4, borderRadius: 3, backgroundColor: METER_FILL },
  action: { borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  actionRow: { flex: 1 },
  actionFull: { width: '100%', marginTop: 10 },
  actionText: { fontFamily: fonts.sans500, fontSize: 15, textAlign: 'center' },
  actionTextNarrow: { fontSize: 14 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  sound: { height: 52, marginTop: 3, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
  wave: { flex: 1, minWidth: 0, height: BAR_MAX, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { flex: 1, maxWidth: 5, borderRadius: 2 },
  duration: { fontFamily: fonts.mono500, fontSize: 16, lineHeight: 21, letterSpacing: -0.5 },
  hold: { alignItems: 'center', gap: 8, paddingTop: 7, paddingBottom: 3 },
  prompt: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  hintBox: { minHeight: 21, justifyContent: 'center' },
  hintOver: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' },
  hint: { fontFamily: fonts.sans400, fontSize: 13, textAlign: 'center' },
  gesture: { width: TRACK, height: THUMB, justifyContent: 'center' },
  gestureTrack: { width: TRACK, height: 3, borderRadius: 2, overflow: 'hidden' },
  gestureFill: { position: 'absolute', right: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute', right: 0, top: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2 },
});
