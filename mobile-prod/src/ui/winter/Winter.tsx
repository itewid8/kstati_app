/**
 * Зимнее оформление веб-версии (макет «Зима в Кстати»): снег на кнопках, гирлянда, снеговик и ёлка в сугробе,
 * падающий снег, пиксельные снежинки. Вне зимы (WINTER = false, телефон) компоненты ничего не рисуют.
 */
import { memo, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useDesktop } from '../desktop';
import { useTheme } from '../useTheme';
import { MARK_FLAKE, TINY_FLAKE } from './motifs';
import { CAP, cap, flakes, garlandAt, garlandSags, motif, pixels, sink, type GarlandPath, type PixelArt, type Sunk } from './pixel';
import { WINTER, winterColors, type WinterColors } from './season';

export function useWinterColors(): WinterColors {
  return winterColors[useTheme().scheme];
}

/** Стили анимации react-native-web (keyframes и пр.) — их нет в типах React Native */
const css = (s: Record<string, unknown>) => s as ViewStyle;

const reducedMotion = (): boolean => {
  const mm = (globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia;
  return !!mm && mm('(prefers-reduced-motion: reduce)').matches;
};

/* ---------- снег на кнопке ---------- */

type CapProps = {
  /** Зерно рисунка: у каждой кнопки свой сугроб */
  seed: number;
  /** Толщина рамки кнопки, внутри которой стоит сугроб (позиция считается от внутреннего края) */
  inset?: number;
  /** Ширина кнопки, если известна заранее (иначе меряется) */
  width?: number;
};

/**
 * Сугроб на верхней кромке кнопки или панели: шире её на 3 px с каждой стороны, края свисают на углы.
 * Ставится последним ребёнком элемента (рамка задаёт inset); касания проходят насквозь.
 */
export const SnowCap = memo(function SnowCap({ seed, inset = 0, width }: CapProps) {
  const w = useWinterColors();
  const [measured, setMeasured] = useState(0);
  const full = width != null ? width + 2 * CAP.over : measured;
  const paths = useMemo(() => (full > 2 * CAP.over + 6 ? cap(full - 2 * CAP.over, seed) : null), [full, seed]);
  if (!WINTER) return null;
  const onLayout = width != null ? undefined : (e: LayoutChangeEvent) => setMeasured(Math.round(e.nativeEvent.layout.width * 2) / 2);
  return (
    <View
      pointerEvents="none"
      onLayout={onLayout}
      style={[styles.cap, { left: -CAP.over - inset, right: -CAP.over - inset, top: -CAP.line - inset }]}
    >
      {paths ? (
        <Svg width={full} height={CAP.height} viewBox={`0 0 ${paths.vw} ${CAP.height}`} preserveAspectRatio="none">
          <Path d={paths.fill} fill={w.capFill} />
          {paths.shade ? <Path d={paths.shade} fill={w.capShade} /> : null}
          <Path d={paths.edge} fill={w.capEdge} />
        </Svg>
      ) : null}
    </View>
  );
});

/* ---------- пиксельные рисунки ---------- */

export const PixelSprite = memo(function PixelSprite({ art, style }: { art: PixelArt; style?: ViewStyle }) {
  return (
    <Svg width={art.w} height={art.h} viewBox={`0 0 ${art.w} ${art.h}`} style={style}>
      {art.parts.map((p) => (
        <Path key={p.fill} d={p.d} fill={p.fill} />
      ))}
    </Svg>
  );
});

const treeColors = (w: WinterColors) => ({ g: '#4FAE78', G: w.green, d: w.greenDark, W: '#FFFFFF', Y: '#F2B705', R: w.red, o: '#9A9A95', L: '#3B7BE0', B: '#6B4A2E' });
const manColors = (w: WinterColors) => ({ W: '#FFFFFF', s: w.shade, H: w.hat, R: w.red, r: '#A11A12', O: '#F2711C', T: '#6B4A2E', K: w.outline });

export function useTree(cell: number): PixelArt {
  const w = useWinterColors();
  return useMemo(() => pixels(motif('tree'), cell, treeColors(w)), [cell, w]);
}

export function useSnowman(cell: number): PixelArt {
  const w = useWinterColors();
  return useMemo(() => pixels(motif('man'), cell, manColors(w), 'WsRrOT'), [cell, w]);
}

/** Красная пиксельная снежинка 9×9: «сегодня» в календаре (1.4) и кнопка записи (2.8) */
export const MarkFlake = memo(function MarkFlake({ cell, color }: { cell: number; color: string }) {
  const art = useMemo(() => pixels(MARK_FLAKE, cell, { X: color }), [cell, color]);
  return <PixelSprite art={art} style={styles.block} />;
});

type SunkProps = {
  kind: 'man' | 'tree';
  cell: number;
  /** Какая доля высоты в сугробе */
  frac: number;
  /** Насколько передний сугроб спускается ниже кромки (на рамке — 3, на дне ячейки — 0) */
  lip: number;
  seed: number;
  /** Насколько передний сугроб шире рисунка */
  pad?: number;
  side: 'left' | 'right';
  /** Отступ рисунка от края */
  x: number;
  /** edge — стоит на верхней кромке панели (сугроб на рамке); floor — на дне ячейки */
  ground?: 'edge' | 'floor';
};

/** Снеговик или ёлка, частично в сугробе: рисунок, а спереди свой сугроб закрывает его низ */
export const SunkSprite = memo(function SunkSprite({ kind, cell, frac, lip, seed, pad = 14, side, x, ground = 'edge' }: SunkProps) {
  const w = useWinterColors();
  const tree = useTree(cell);
  const man = useSnowman(cell);
  const s: Sunk = useMemo(() => sink(kind === 'man' ? man : tree, frac, lip, seed, pad), [kind, man, tree, frac, lip, seed, pad]);
  if (!WINTER) return null;
  const dx = (pad / 2) | 0;
  const objPos: ViewStyle = ground === 'edge' ? { top: s.o.t } : { bottom: -cell };
  const driftPos: ViewStyle = ground === 'edge' ? { top: s.d.t } : { bottom: 0 };
  return (
    <>
      <View pointerEvents="none" style={[styles.sprite, { [side]: x, zIndex: 3 }, objPos]}>
        <PixelSprite art={s.o} />
      </View>
      <View pointerEvents="none" style={[styles.sprite, { [side]: x - dx, zIndex: 4 }, driftPos]}>
        <Svg width={s.d.w} height={s.d.h} viewBox={`0 0 ${s.d.w} ${s.d.h}`}>
          <Path d={s.d.fill} fill={w.capFill} />
          {s.d.shade ? <Path d={s.d.shade} fill={w.capShade} /> : null}
          <Path d={s.d.edge} fill={w.capEdge} />
        </Svg>
      </View>
    </>
  );
});

/* ---------- гирлянда ---------- */

const GLOW = [{ '0%': { opacity: 1 }, '45%': { opacity: 0.4 }, '100%': { opacity: 1 } }];

const Lamps = memo(function Lamps({ g, w }: { g: GarlandPath; w: WinterColors }) {
  const still = reducedMotion();
  return (
    <>
      {g.bulbs.map((b, i) => (
        <View key={i} pointerEvents="none" style={[styles.bulb, { left: b.x, top: b.y }]}>
          <View style={[styles.socket, { backgroundColor: w.socket }]} />
          <View
            style={[
              styles.lamp,
              css({ filter: `drop-shadow(0 0 ${w.lampGlow}px ${b.color})` }),
              still
                ? null
                : css({
                    animationKeyframes: GLOW,
                    animationDuration: '3s',
                    animationTimingFunction: 'steps(3)',
                    animationIterationCount: 'infinite',
                    animationDelay: `${b.delay.toFixed(2)}s`,
                  }),
            ]}
          >
            <View style={[styles.lampBody, { backgroundColor: b.color }]} />
            <View style={[styles.lampTail, { backgroundColor: b.color }]} />
          </View>
          <View style={styles.lampShine} />
        </View>
      ))}
    </>
  );
});

type GarlandProps = {
  /** Точки крепления (x от левого края полосы) — нижние углы кнопок */
  hooks: readonly number[];
  /** Сколько лампочек в каждом пролёте */
  per: readonly number[];
  /** Верх гирлянды относительно родителя (нижняя кромка кнопок минус 4) */
  top: number;
  left?: number;
};

/** Гирлянда под рядом кнопок: провод провисает между нижними углами кнопок, на каждом углу — крючок */
export const Garland = memo(function Garland({ hooks, per, top, left = 0 }: GarlandProps) {
  const w = useWinterColors();
  const g = useMemo(() => garlandAt(hooks, per), [hooks, per]);
  if (!WINTER || hooks.length < 2) return null;
  const width = hooks[hooks.length - 1];
  return (
    <View pointerEvents="none" style={[styles.garland, { top, left, width }]}>
      <Svg width={width} height={40} style={styles.visible}>
        <Path d={g.a} fill="none" stroke={w.wire} strokeWidth={1.5} />
        {g.hooks.map((x, i) => (
          <Rect key={i} x={x} y={1} width={3} height={4.5} fill={w.wire} />
        ))}
      </Svg>
      <Lamps g={g} w={w} />
    </View>
  );
});

/** Гирлянда провисами под выбором группы на компьютере (две дуги по три лампочки) */
export const SagGarland = memo(function SagGarland({ width, top }: { width: number; top: number }) {
  const w = useWinterColors();
  const g = useMemo(() => garlandSags(width, 2, 3), [width]);
  if (!WINTER || width <= 0) return null;
  return (
    <View pointerEvents="none" style={[styles.garland, { top, left: 0, width }]}>
      <Svg width={width} height={40} style={styles.visible}>
        <Path d={g.a} fill="none" stroke={w.wire} strokeWidth={1.5} />
      </Svg>
      <Lamps g={g} w={w} />
    </View>
  );
});

/* ---------- падающий снег ---------- */

const FALL = (h: number) => [{ from: { transform: [{ translateY: -h }] }, to: { transform: [{ translateY: h }] } }];

/**
 * Падающий снег за содержимым экрана. phone — пиксельные снежинки 7–13 px (45 штук),
 * desktop — белые квадратики 3–6 px (70 штук), как в макетах. Ставится первым ребёнком экрана.
 */
export const Snowfall = memo(function Snowfall({ kind: forced }: { kind?: 'phone' | 'desktop' }) {
  const { dark } = useTheme();
  const desktop = useDesktop();
  const kind = forced ?? (desktop ? 'desktop' : 'phone');
  const w = useWinterColors();
  const list = useMemo(
    () => (kind === 'phone' ? flakes(45, [7, 8, 9, 10, 13], dark, 17) : flakes(70, [3, 3, 4, 4, 6], dark, 11)),
    [kind, dark],
  );
  const tiny = useMemo(() => pixels(TINY_FLAKE, 1, { X: w.snow }), [w.snow]);
  if (!WINTER) return null;
  const still = reducedMotion();
  const fall = FALL(kind === 'phone' ? 900 : 1000);
  return (
    <View pointerEvents="none" style={styles.snow}>
      {list.map((f, i) => (
        <View
          key={i}
          style={[
            styles.flake,
            { left: `${f.left}%`, top: `${f.top}%`, width: f.size, height: f.size, opacity: f.op },
            kind === 'desktop' ? css({ backgroundColor: w.snow, boxShadow: w.snowShadow }) : null,
            still
              ? null
              : css({
                  animationKeyframes: fall,
                  animationDuration: `${f.dur}s`,
                  animationDelay: `${f.delay}s`,
                  animationTimingFunction: 'linear',
                  animationIterationCount: 'infinite',
                }),
          ]}
        >
          {kind === 'phone' ? (
            <Svg
              width={f.size}
              height={f.size}
              viewBox={`0 0 ${tiny.w} ${tiny.h}`}
              style={css({ overflow: 'visible', filter: dark ? 'none' : 'drop-shadow(0 0 0.5px rgba(60,80,110,0.8))' })}
            >
              <Path d={tiny.parts[0]?.d ?? ''} fill={w.snow} />
            </Svg>
          ) : null}
        </View>
      ))}
    </View>
  );
});

/** Большая вязаная снежинка водяным знаком в углу (компьютер) */
export const KnitWatermark = memo(function KnitWatermark() {
  const w = useWinterColors();
  const art = useMemo(() => pixels(motif('flake'), 6, { X: w.flakeFill }), [w.flakeFill]);
  if (!WINTER) return null;
  return (
    <View pointerEvents="none" style={styles.watermark}>
      <PixelSprite art={art} />
    </View>
  );
});

/** Обёртка для элемента со снегом: даёт ему position: relative (сугроб и гирлянда — абсолютные дети) */
export const Snowy = ({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) => (
  <View style={[styles.rel, style]}>{children}</View>
);

const styles = StyleSheet.create({
  cap: { position: 'absolute', height: CAP.height, zIndex: 2 },
  block: css({ display: 'block' }),
  sprite: { position: 'absolute' },
  garland: { position: 'absolute', height: 40, zIndex: 3, overflow: 'visible' },
  visible: css({ overflow: 'visible', position: 'absolute', left: 0, top: 0 }),
  bulb: { position: 'absolute', width: 6, height: 12 },
  socket: { position: 'absolute', left: 1.5, top: 0, width: 3, height: 3 },
  lamp: { position: 'absolute', left: 0, top: 3, width: 6, height: 9 },
  lampBody: { position: 'absolute', left: 0, top: 0, width: 6, height: 7.5 },
  lampTail: { position: 'absolute', left: 1.5, top: 7.5, width: 3, height: 1.5 },
  lampShine: { position: 'absolute', left: 1.5, top: 4.5, width: 1.5, height: 3, backgroundColor: 'rgba(255,255,255,0.7)' },
  snow: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden', zIndex: 0 },
  flake: { position: 'absolute' },
  watermark: { position: 'absolute', right: 96, bottom: 96 },
  rel: { position: 'relative' },
});
