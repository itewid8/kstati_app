/**
 * Событие календаря телефона в сетке (неделя, день): серое, пунктирная рамка, значок телефона у времени.
 * Узкая полоса (рядом стоит дело) — без текста: видно только, что время занято.
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useFontScaler, useUiScale } from '@/ui/ScaledText';
import type { PhoneBlock as Block } from '@/lib/calendarLayout';
import { Icon, fonts, tint, useTheme } from '@/ui';
import { radius, spacing } from '@/ui/tokens';
import { NowStroke } from './NowMarker';

export type PhoneBlockSize = { title: number; time: number; icon: number; padding: number };
export const WEEK_PHONE: PhoneBlockSize = { title: 8, time: 7, icon: 7, padding: 3 };
export const DAY_PHONE: PhoneBlockSize = { title: 12, time: 9.5, icon: 10, padding: 6 };

type Props = {
  block: Block;
  left: number;
  top: number;
  title: string;
  time: string;
  size: PhoneBlockSize;
  /** y линии «сейчас» от верха блока, px; только если она его пересекает */
  nowOffset?: number;
  onPress?: () => void;
};

export const PhoneBlock = memo(function PhoneBlock({ block, left, top, title, time, size, nowOffset, onPress }: Props) {
  const { c } = useTheme();
  const scale = useUiScale();
  const scaleFont = useFontScaler();
  const box = { left: left + block.x, top: top + block.y, width: block.w, height: block.h };
  // Отсчёт внутри блока идёт от внутреннего края рамки 1px
  const nowLine = nowOffset !== undefined ? <NowStroke y={nowOffset - 1} left={-1} width={block.w} /> : null;
  if (block.strip) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Из телефона: ${title}, ${time}`}
        hitSlop={{ left: 8, right: 4 }}
        onPress={onPress}
        style={[styles.abs, box, { backgroundColor: tint(c.muted, 0.35), borderColor: c.muted }, styles.strip]}
      >
        {nowLine}
      </Pressable>
    );
  }
  const titleHeight = scaleFont(size.title * 1.2, scale);
  const timeHeight = scaleFont(size.time, scale) * 1.4;
  const lines = Math.max(1, Math.floor((block.h - size.padding - timeHeight) / titleHeight));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Из телефона: ${title}, ${time}`}
      onPress={onPress}
      style={[styles.abs, box, styles.block, { borderColor: c.muted, backgroundColor: tint(c.panel, 0.75), padding: size.padding, paddingTop: size.padding - 1 }]}
    >
      {nowLine}
      <Text numberOfLines={lines} style={[styles.title, { color: c.muted, fontSize: size.title, lineHeight: size.title * 1.2 }]}>
        {title}
      </Text>
      {block.h > titleHeight + timeHeight + size.padding ? (
        <View style={styles.row}>
          <Icon name="phone" size={size.icon} color={c.muted} />
          <Text numberOfLines={1} style={[styles.time, { color: c.muted, fontSize: size.time }]}>
            {time}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  strip: { borderRadius: radius.compact, borderWidth: 1, borderStyle: 'dashed' },
  block: { borderRadius: radius.compact, borderWidth: 1, borderStyle: 'dashed', overflow: 'hidden' },
  title: { fontFamily: fonts.sans600 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  time: { fontFamily: fonts.mono400, flexShrink: 1 },
});
