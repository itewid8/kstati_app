/**
 * Шапка голосового окна (C-Voice, C-Ask*, окно записи): точка и длительность («Запись 00:04» во время записи),
 * волна громкости, ярлык распознанного действия.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, useTheme } from '@/ui';
import type { VoiceRate, VoiceSheetHeader } from '../types';
import { sentenceCase } from './SheetActions';
import { Waveform } from './Waveform';

/** Столбиков в волне */
const BARS = 40;

export const VoiceHeader = memo(function VoiceHeader({ header }: { header: VoiceSheetHeader }) {
  const styles = useStyles();
  const { c } = useTheme();
  const { live = false } = header;
  return (
    <View style={styles.head}>
      <View style={styles.timer}>
        <View
          style={[
            styles.dot,
            { backgroundColor: live ? c.red : c.muted },
          ]}
        />
        <Text style={[styles.time, { color: live ? c.text : c.muted }]}>
          {live ? `Запись ${header.duration}` : header.duration}
        </Text>
      </View>
      <Waveform levels={header.levels} live={live} bars={BARS} />
      {header.note ? (
        <Text style={[styles.note, { color: c.muted }]} numberOfLines={1}>
          {sentenceCase(header.note)}
        </Text>
      ) : header.badge ? (
        <View style={[styles.badge, { backgroundColor: c.alt }]}>
          <Text numberOfLines={1} style={[styles.badgeText, { color: c.text }]}>
            {sentenceCase(header.badge)}
          </Text>
        </View>
      ) : null}
      {header.rate ? <RateButtons rate={header.rate} /> : null}
    </View>
  );
});

/** 👍 / 👎 разбора команды: выбранная — на мягкой подложке, остальные — приглушённой иконкой */
const RateButtons = memo(function RateButtons({ rate }: { rate: VoiceRate }) {
  const styles = useStyles();
  const { c } = useTheme();
  const btn = (good: boolean) => {
    const on = rate.value === (good ? 'up' : 'down');
    return (
      <Pressable
        key={String(good)}
        accessibilityRole="button"
        accessibilityLabel={good ? 'Разобрано верно' : 'Разобрано неверно'}
        accessibilityState={{ selected: on }}
        onPress={good ? rate.onUp : rate.onDown}
        style={({ pressed }) => [styles.rateBtn, { backgroundColor: on ? c.alt : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] }]}
      >
        <Icon name={good ? 'thumbUp' : 'thumbDown'} size={18} color={on ? c.text : c.muted} />
      </Pressable>
    );
  };
  return (
    <View style={styles.rate}>
      {btn(true)}
      {btn(false)}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: px(10) },
  timer: { flexDirection: 'row', alignItems: 'center', gap: px(7) },
  dot: { width: 8, height: 8, borderRadius: 4 },
  time: { fontFamily: fonts.sans500, fontSize: 13, fontVariant: ['tabular-nums'] },
  badge: { minHeight: 28, flexShrink: 1, paddingHorizontal: px(8), borderRadius: 8, justifyContent: 'center' },
  badgeText: { fontFamily: fonts.sans500, fontSize: 13 },
  note: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13 },
  rate: { flexDirection: 'row', marginRight: -8 },
  rateBtn: { width: hit(44), height: hit(44), borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
}));
