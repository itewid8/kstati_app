import { memo, useMemo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Svg, { Path } from 'react-native-svg';
import { fonts, useTheme, WINTER, Snowfall } from '@/ui';

// Геометрия пиксельной деревни из согласованной формы входа.
// Последовательные фигуры одного цвета объединяем в один контур.
function village(night: boolean, paper: string, winter: boolean) {
  const tone = (a: string, b: string) => '#' + (night ? b : a);
  const far = winter ? tone('b9cddc', '313d59') : tone('c8d7be', '2b3e43');
  const mid = winter ? tone('869faf', '425478') : tone('85a393', '355353');
  const dark = tone('243d4c', '121c2b'),
    pine = tone('35615f', '244952'),
    edge = tone('4d8277', '3b6466');
  const snow = winter ? tone('fffefa', 'b3c9de') : tone('d3d89a', '637963');
  const ice = winter ? tone('c9d9e5', '526785') : tone('acbd80', '414f43');
  const ground = winter ? tone('e7eff4', '344966') : tone('e3e2af', '394c40');
  const sky = winter ? tone('d6e7f2', '1b2848') : tone('e5ecdb', '1a2f43');
  const horizon = winter ? tone('f9e5d5', '725267') : tone('ffe2b4', '8b5e51');
  const clay = tone('d76148', 'b65344'),
    shadow = tone('8e4339', '682f31'),
    sun = tone('ffe9b4', 'ffd794');
  const ink = tone('433a39', '1d2031'),
    pane = tone('ffcc66', 'ffb34a');

  const layers: { fill: string; d: string }[] = [];
  function path(d: string, fill: string) {
    const prev = layers[layers.length - 1];
    if (prev && prev.fill === fill) prev.d += d;
    else layers.push({ fill, d });
  }
  const r = (x: number, y: number, w: number, h: number, col: string) => path(`M${x} ${y}h${w}v${h}h-${w}Z`, col);
  const dot = (x: number, y: number, col: string) => r(x, y, 1, 1, col);
  const mix = (a: string, b: string, t: number) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  r(0, 0, 144, 38, sky);
  for (let i = 0; i < 15; i++) r(0, 18 + i, 144, 1, mix(sky, horizon, i * 0.06));
  for (let i = 0; i < 10; i++) r(0, i * 2, 144, 2, mix(paper, sky, 0.6 + i * 0.04));
  for (const [x, y, size] of [
    [62, 17, 8],
    [48, 25, 12],
    [108, 12, 7],
    [3, 29, 9],
    [123, 21, 17],
    [96, 17, 5],
  ]) {
    r(x, y, size, 1, tone('fdf9ee', '5b5873'));
    r(x + 2, y - 1, Math.max(1, size - 5), 1, tone('fdf9ee', '5b5873'));
  }
  for (let y = -5; y <= 5; y++) {
    const a = Math.round(Math.sqrt(30 - y * y));
    r(81 - a, 14 + y, 2 * a + 1, 1, sun);
  }
  r(74, 17, 9, 1, tone('fdf6e6', 'e5bc98'));
  for (const [x, y] of [
    [53, 11],
    [117, 7],
    [99, 23],
    [37, 23],
    [126, 15],
    [66, 23],
    [15, 25],
  ]) {
    r(x - 1, y, 3, 1, snow);
    r(x, y - 1, 1, 3, snow);
  }
  function hill(y: number, amp: number, phase: number, c: string) {
    for (let i = 0; i < 144; i += 2) {
      const k = Math.round(y + amp * Math.sin(i / 13 + phase) + 1.8 * Math.cos(i / 6 + phase));
      r(i, k, 2, 53 - k, c);
    }
  }
  hill(32, 3, 1, far);
  hill(37, 3, 4, mid);
  function tree(x: number, y: number, height: number, col: string, hi: string, flock: boolean) {
    const top = y - height;
    const trunk = height > 22 ? 3 : 1;
    r(x - Math.floor(trunk / 2), top + 2, trunk, height - 2, dark);
    const levels = height > 30 ? 4 : height > 16 ? 3 : 2;
    let light = '',
      shade = '',
      caps = '',
      glints = '';
    for (let i = 0; i < levels; i++) {
      const start = top + Math.round((i * (height - 3)) / (levels + 1));
      const end = i === levels - 1 ? y - 3 : top + Math.round(((i + 1.55) * (height - 3)) / (levels + 1));
      let prev = 0;
      for (let j = start; j < end; j++) {
        const z = (j - start) / Math.max(1, end - start - 1);
        const w = Math.floor((0.12 + (0.11 * i) / (levels - 1)) * height * z);
        const line = (a: number, n: number) => 'M' + a + ' ' + j + 'h' + n + 'v1h-' + n + 'Z';
        light += line(x - w, w + 1);
        if (w) shade += line(x + 1, w);
        if (flock && w > prev) {
          caps += line(x - w, Math.min(3, 1 + w - prev));
          if (w > 1) glints += line(x + w - 1, 2);
        }
        if (j === end - 1 && w > 1) shade += line(x - w, 2 * w + 1);
        prev = w;
      }
    }
    path(light, hi);
    path(shade, col);
    if (caps) path(caps, snow);
    if (glints) path(glints, ice);
  }
  for (let i = 0; i < 24; i++) tree(2 + 6 * i, 47, ((i * 7) % 10) + 9, mid, mid, false);
  r(0, 42, 144, 14, ice);
  path('M0 44h15v1h28v2h23v-2h19v-1h30v-1h29v17H0Z', ground);
  for (const [x, y, h] of [
    [16, 47, 19],
    [28, 46, 14],
    [60, 47, 20],
    [68, 46, 14],
    [121, 46, 32],
    [128, 49, 24],
    [139, 48, 30],
  ])
    tree(x, y, h, pine, edge, winter);
  function house(x: number, y: number, w: number, h: number, col: string, roof: string) {
    const a = x + Math.floor(w * 0.36),
      b = h + Math.floor(w * 0.27);
    r(x, y - h, w, h, col);
    r(x + Math.floor(w * 0.65), y - h, Math.floor(w * 0.35) + 1, h, shadow);
    r(x + w - 6, y - b - 3, 3, 8, shadow);
    r(x + w - 7, y - b - 3, 5, 1, snow);
    for (let i = 0; i < b - h; i++) {
      r(a - i - 1, y - b + i, Math.floor(w * 0.55) + i * 2, 1, roof);
      r(a - i - 1, y - b + i, 2 * i + 1, 1, col);
      r(a - i - 2, y - b + i, 2, 2, ink);
      r(a + i, y - b + i, 2, 2, ink);
      if (winter) {
        r(a - i - 2, y - b + i - 1, 2, 1, snow);
        r(a + i, y - b + i - 1, 2, 1, snow);
      }
    }
    r(a - 1, y - b - 1, Math.floor(w * 0.55), 1, winter ? snow : roof);
    r(x + Math.floor(w * 0.65), y - h, Math.floor(w * 0.35) + 2, 2, ink);
    if (winter) r(x + Math.floor(w * 0.65) - 1, y - h - 1, Math.floor(w * 0.35) + 4, 1, snow);
    const win = (xx: number, yy: number) => {
      r(xx, yy, 5, 6, ink);
      r(xx + 1, yy + 1, 3, 4, pane);
      r(xx + 1, yy + 1, 1, 2, sun);
      r(xx + 2, yy, 1, 5, shadow);
      r(xx, yy + 3, 4, 1, shadow);
      r(xx, yy + 6, 5, 1, winter ? snow : shadow);
    };
    if (w > 20) {
      r(a - 2, y - 9, 6, 9, ink);
      r(a - 1, y - 8, 4, 8, shadow);
      r(a - 1, y - 8, 3, 3, sun);
      dot(a + 2, y - 4, pane);
      win(x + 1, y - 10);
      win(x + w - 7, y - 10);
      r(a - 1, y - h - 3, 3, 4, ink);
      r(a, y - h - 2, 1, 2, sun);
      r(x - 1, y, w + 3, 1, ice);
      for (let i = 0; i < 4; i++) r(x + w - 6 + (i % 3), y - b - 6 - 2 * i, 2 + (i % 2), 1, ground);
    } else win(x + 3, y - 7);
  }
  house(36, 47, 15, 8, tone('c49772', '935950'), tone('577691', '405272'));
  house(83, 48, 29, 14, clay, tone('36495b', '273451'));
  if (winter) {
    for (let i = 0; i < 10; i++) {
      r(82 + i * 3.5, 32 - Math.max(0, 9 - Math.abs(i * 3.5 - 11)), 1, 2, [sun, tone('fc845a', 'ff865c'), tone('ffeec2', 'ffe6a0')][i % 3]);
    }
  }
  path('M91 48h7v2h-3v1h-6v2h4v1h5v2h6v3H85v-2h-5v-4h4v-2h7Z', ice);
  tree(79, 51, 27, dark, pine, winter);
  tree(116, 52, 21, dark, pine, winter);
  for (let i = 0; i < 8; i++) {
    const x = 5 + i * 6,
      y = 50 + (i > 4 ? 1 : 0);
    r(x, y - 4, 6, 1, shadow);
    r(x, y - 2, 6, 1, shadow);
    r(x, y - 6, 2, 7, ink);
    if (winter) r(x, y - 7, 2, 1, snow);
  }
  tree(5, 53, 27, dark, edge, winter);
  tree(135, 55, 41, dark, pine, winter);
  r(54, 42, 1, 12, ink);
  r(51, 41, 8, 6, shadow);
  r(52, 40, 6, 1, clay);
  r(52, 41, 6, 4, clay);
  r(53, 42, 4, 1, ink);
  r(52, 45, 6, 1, snow);
  if (winter) {
    const x = 65,
      y = 51;
    r(x - 3, y - 4, 7, 5, dark);
    r(x - 2, y - 5, 5, 7, dark);
    r(x - 2, y - 4, 5, 5, snow);
    r(x - 1, y - 5, 3, 6, snow);
    r(x - 2, y - 9, 5, 5, dark);
    r(x - 1, y - 8, 3, 3, snow);
    dot(x - 1, y - 8, ink);
    r(x - 3, y - 7, 2, 1, clay);
    r(x - 3, y - 10, 7, 1, ink);
    r(x - 2, y - 12, 5, 2, ink);
    r(x - 2, y - 11, 5, 1, clay);
    r(x - 2, y - 5, 5, 1, clay);
    r(x + 1, y - 4, 1, 2, clay);
    dot(x, y - 2, dark);
  }
  r(0, 56, 144, 8, paper);
  path('M0 51h8v1h9v2h16v1h19v-2h7v1h14v-1h11v3h23v-2h11v-2h14v1h12v8H0Z', paper);
  for (const [x, y] of [
    [9, 55],
    [19, 57],
    [35, 51],
    [119, 56],
    [64, 55],
    [77, 56],
    [54, 52],
    [132, 57],
  ])
    r(x, y, 3, 1, ice);
  return layers;
}
export const WelcomeBanner = memo(function WelcomeBanner() {
  const { width } = useWindowDimensions();
  const { dark, c } = useTheme();
  const layers = useMemo(() => village(dark, c.bg, WINTER), [dark, c.bg]);
  return (
    <View style={{ width: '100%', overflow: 'hidden', aspectRatio: 144 / 63 }} pointerEvents="none">
      <Svg viewBox="0 0 144 63" width="100%" height="100%">
        {layers.map(({ fill, d }, i) => (
          <Path d={d} fill={fill} key={i} />
        ))}
      </Svg>
      {WINTER ? <Snowfall /> : null}
      <View style={{ position: 'absolute', top: 26, left: width <= 355 ? 18 : 24, flexDirection: 'row', alignItems: 'flex-end' }}>
        <Text style={{ color: c.text, fontFamily: fonts.sans600, fontSize: 29, lineHeight: 31, letterSpacing: -1 }}>Кстати</Text>
        <View style={{ width: 5, height: 5, marginLeft: 3, marginBottom: 6, borderRadius: 1, backgroundColor: dark ? '#ff816e' : '#df513e' }} />
      </View>
    </View>
  );
});
