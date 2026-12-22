/**
 * Обои рабочего стола для превью виджета: небо (градиент как в CSS linear-gradient), звёзды и три слоя пиксельных ёлок.
 */
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export const WALLPAPER = {
  light: ['#6796c6', '#aecce3', '#ffd4ab'],
  dark: ['#1c3152', '#5b669f', '#eeaa98'],
} as const;

const SKY_ANGLE = 164;

const TREE_COLORS = {
  light: ['#59769a', '#36587b', '#183651'],
  dark: ['#384971', '#233755', '#132638'],
} as const;

/** Слои ёлок от дальнего к ближнему: left и bottom — доли ширины и высоты обоев */
const LAYERS = [
  { left: -0.02, bottom: 0.15, scaleY: 1, opacity: 0.65 },
  { left: -0.01, bottom: 0.07, scaleY: 1.3, opacity: 0.8 },
  { left: -0.02, bottom: -0.02, scaleY: 1.65, opacity: 1 },
] as const;

const TREES = 36;
const ROW_WIDTH = 1.04;

/** Контур ёлки слева направо в процентах: пары «вертикаль до y, горизонталь до x» */
const TREE_STEPS = [
  [82, 14], [75, 0], [66, 14], [50, 29], [44, 14], [31, 29], [14, 43], [0, 57],
  [14, 71], [31, 86], [44, 71], [50, 86], [66, 100], [75, 86], [82, 100],
] as const;

const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 61) % 99) / 100,
  y: ((i * 47) % 79) / 100,
  opacity: 0.23 + ((i * 7) % 6) * 0.12,
}));

const treeHeight = (n: number, i: number) => 14 + (((n + 5 * i) * 17) % 23) + Math.round(12 * Math.cos(n * 0.32 + i));

/** Весь слой ёлок одним контуром, залитым до нижнего края обоев */
const forestPath = (w: number, h: number, i: number) => {
  const layer = LAYERS[i];
  const heights = Array.from({ length: TREES }, (_, n) => treeHeight(n, i));
  const rowHeight = Math.max(...heights);
  // scaleY относительно центра ряда опускает основание на половину прироста высоты
  const base = h * (1 - layer.bottom) + (rowHeight * (layer.scaleY - 1)) / 2;
  const floor = Math.max(base, h);
  const left = w * layer.left;
  const treeWidth = (w * ROW_WIDTH) / TREES;
  let d = `M${left.toFixed(2)} ${floor.toFixed(2)}`;
  heights.forEach((height, n) => {
    const x0 = left + n * treeWidth;
    const y0 = base - height * layer.scaleY;
    for (const [y, x] of TREE_STEPS) {
      d += `V${(y0 + (height * layer.scaleY * y) / 100).toFixed(2)}H${(x0 + (treeWidth * x) / 100).toFixed(2)}`;
    }
  });
  return `${d}V${floor.toFixed(2)}Z`;
};

/** Концы линии CSS-градиента под углом angle (градусы) для прямоугольника w × h */
export const cssGradientLine = (w: number, h: number, angle = 160) => {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  return { x1: w / 2 - (dx * len) / 2, y1: h / 2 - (dy * len) / 2, x2: w / 2 + (dx * len) / 2, y2: h / 2 + (dy * len) / 2 };
};

export const Wallpaper = memo(function Wallpaper({ dark }: { dark: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const [a, b, c] = dark ? WALLPAPER.dark : WALLPAPER.light;
  const trees = dark ? TREE_COLORS.dark : TREE_COLORS.light;
  const g = cssGradientLine(size.w, size.h, SKY_ANGLE);
  const paths = useMemo(() => (size.w > 0 ? LAYERS.map((_, i) => forestPath(size.w, size.h, i)) : []), [size.w, size.h]);
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {size.w > 0 ? (
        <Svg width={size.w} height={size.h}>
          <Defs>
            <LinearGradient id="wp" gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
              <Stop offset="0" stopColor={a} />
              <Stop offset="0.55" stopColor={b} />
              <Stop offset="1" stopColor={c} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.w} height={size.h} fill="url(#wp)" />
          {STARS.map((s, i) => (
            <Rect key={i} x={s.x * size.w} y={s.y * size.h} width={2} height={2} fill="#ffffff" fillOpacity={s.opacity} />
          ))}
          {paths.map((d, i) => (
            <Path key={i} d={d} fill={trees[i]} fillOpacity={LAYERS[i].opacity} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
});
