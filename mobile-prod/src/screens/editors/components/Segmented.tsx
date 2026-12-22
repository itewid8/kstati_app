/**
 * Сегменты с тонкой рамкой и зазором 2px: выбранный — фон alt, рамка accent и полужирный текст.
 * Обычный — 44px, подпись по центру; с caption — 48px, две строки слева («НАЧАЛО / СР 7 ОКТ · 07:00»).
 * flash — короткая подсветка сегмента (конец периода сдвинулся вслед за началом, C-TimeStory 06).
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { Marquee, fonts, size as S, tint, useTheme } from '@/ui';
import { ET } from './text';

export type SegmentItem<K extends string> = {
  key: K;
  label: string;
  /** Подпись сверху мелким — включает двухстрочный вид 48px */
  caption?: string;
};

export type SegmentFlash<K extends string> = {
  key: K;
  /** Меняется — сегмент вспыхивает заново (первое значение не вспыхивает) */
  token: number;
  /** Цвет человека под тему; заливка — с прозрачностью tintAlpha + 0.15 */
  color: string;
};

type Props<K extends string> = {
  items: ReadonlyArray<SegmentItem<K>>;
  /** Выбранный сегмент; массив — выбрано несколько (дни недели) */
  value: K | null | ReadonlyArray<K>;
  onChange?: (key: K) => void;
  flash?: SegmentFlash<K> | null;
  style?: StyleProp<ViewStyle>;
};

const FLASH_IN_MS = 90;
const FLASH_HOLD_MS = 450;
const FLASH_OUT_MS = 350;

/** Подсветка сегмента: быстро проявляется, держится и гаснет */
const Flash = memo(function Flash({ token, color }: { token: number; color: string }) {
  const { c } = useTheme();
  const opacity = useSharedValue(0);
  const shown = useRef(token);
  useEffect(() => {
    if (shown.current === token) return;
    shown.current = token;
    opacity.value = withSequence(
      withTiming(1, { duration: FLASH_IN_MS }),
      withDelay(FLASH_HOLD_MS, withTiming(0, { duration: FLASH_OUT_MS })),
    );
  }, [token, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: tint(color, c.tintAlpha + 0.15) }, style]}
    />
  );
});

function isOn<K extends string>(value: K | null | ReadonlyArray<K>, key: K): boolean {
  return typeof value === 'string' ? value === key : value ? value.includes(key) : false;
}

function SegmentedInner<K extends string>({ items, value, onChange, flash, style }: Props<K>) {
  const styles = useStyles();
  const { c } = useTheme();
  const tall = items.some((i) => i.caption);
  return (
    <View style={[styles.row, { height: tall ? 48 : 44 }, style]}>
      {items.map((item) => {
        const on = isOn(value, item.key);
        const ink = c.text;
        return (
          <View key={item.key} style={styles.cell}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={item.caption ? `${item.caption} ${item.label}` : item.label}
              onPress={onChange ? () => onChange(item.key) : undefined}
              style={[
                styles.button,
                tall ? styles.tall : styles.plain,
                { borderColor: on ? c.accent : c.hair, backgroundColor: on ? c.alt : c.panel },
              ]}
            >
              {flash && flash.key === item.key && !on ? <Flash token={flash.token} color={flash.color} /> : null}
              {item.caption ? (
                <>
                  <Marquee style={[ET.segCaption, styles.caption, { color: ink }]}>
                    {item.caption}
                  </Marquee>
                  <Marquee style={[ET.segValue, on ? styles.textStrong : styles.text, { color: ink }]}>
                    {item.label}
                  </Marquee>
                </>
              ) : (
                <Text numberOfLines={1} style={[on ? ET.chipStrong : ET.chip, on ? styles.textStrong : styles.text, { color: ink }]}>
                  {item.label}
                </Text>
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

export const Segmented = memo(SegmentedInner) as typeof SegmentedInner;

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { flexDirection: 'row', gap: px(2) },
  text: { fontFamily: fonts.sans500, letterSpacing: 0 },
  textStrong: { fontFamily: fonts.sans600, letterSpacing: 0 },
  cell: { flex: 1, minWidth: 0 },
  button: { flex: 1, borderWidth: S.hairline, borderRadius: 8, overflow: 'hidden' },
  plain: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: px(2) },
  tall: { alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: px(8), gap: px(2) },
  caption: { opacity: 0.7, fontFamily: fonts.sans500, letterSpacing: 0 },
}));
