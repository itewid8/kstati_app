import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { UI_SCALES, type UiScale } from '@/lib/uiScale';
import { fonts, size as S, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { spacing, controlSize, radius } from '@/ui/tokens';

const THUMB = 16;
const AREA = 30;

type Props = { value: UiScale; onChange?: (scale: UiScale) => void };

/** Шкала 75…110. Масштаб меняется, когда палец отпущен: иначе шкала уезжала бы из-под него */
export const ScaleSlider = memo(function ScaleSlider({ value, onChange }: Props) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<UiScale | null>(null);
  const shown = drag ?? value;
  const last = UI_SCALES.length - 1;
  const track = Math.max(1, width - THUMB);
  const at = (x: number) => UI_SCALES[Math.round(Math.max(0, Math.min(1, (x - THUMB / 2) / track)) * last)];
  const index = UI_SCALES.indexOf(shown);
  const step = (by: number) => {
    const next = UI_SCALES[UI_SCALES.indexOf(value) + by];
    if (next !== undefined) onChange?.(next);
  };
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .activeOffsetX([-4, 4])
    .failOffsetY([-10, 10])
    .onUpdate((e) => setDrag(at(e.x)))
    .onEnd((e) => onChange?.(at(e.x)))
    .onFinalize(() => setDrag(null));
  const tap = Gesture.Tap().runOnJS(true).onEnd((e) => onChange?.(at(e.x)));

  return (
    <View style={styles.box}>
      <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
        <View
          style={styles.area}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Масштаб, %"
          accessibilityValue={{ min: UI_SCALES[0], max: UI_SCALES[last], now: value }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <View style={[styles.track, { backgroundColor: c.hairStrong }]} />
          <View style={[styles.thumb, { left: (index / last) * track, backgroundColor: c.text }]} />
        </View>
      </GestureDetector>
      <View style={styles.labels} aria-hidden importantForAccessibility="no-hide-descendants">
        {UI_SCALES.map((s) => (
          <Text key={s} allowFontScaling={false} numberOfLines={1} style={[styles.label, s === shown ? { fontFamily: fonts.mono600, color: c.text } : { color: c.muted }]}>{s}</Text>
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing[12], paddingBottom: spacing[7] },
  area: { height: AREA },
  track: { position: 'absolute', left: 0, right: 0, top: (AREA - S.border) / 2, height: S.border },
  thumb: { position: 'absolute', top: (AREA - 20) / 2, width: THUMB, borderRadius: radius.mark, height: controlSize[20] },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -spacing[4] },
  label: { width: controlSize[24], textAlign: 'center', fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 },
});
