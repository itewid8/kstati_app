/**
 * Зимнее оформление веб-версии (макет «Зима в Кстати»): снег на кнопках, гирлянда, снеговик и ёлка в сугробе,
 * падающий снег, пиксельные снежинки. Вне зимы (WINTER = false, телефон) компоненты ничего не рисуют.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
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

/**
 * Анимация по нажатию: kick() перезапускает её (счётчик идёт в key, CSS-анимация стартует заново),
 * через ms возвращает 0 — рисунок снова в покое
 */
function useKick(ms: number): [number, () => void] {
  const [k, setK] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kick = useCallback(() => {
    setK((n) => n + 1);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setK(0), ms);
  }, [ms]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return [k, kick];
}

/** Метка снеговика и ёлки в DOM (data-winter): нажатие по ним не ловит заодно снежинку рядом */
const SPRITE_MARK = { dataSet: { winter: 'sprite' } } as object;

/* ---------- снег на кнопке ---------- */

type CapProps = {
  /** Зерно рисунка: у каждой кнопки свой сугроб */
  seed: number;
  /** Толщина рамки кнопки, внутри которой стоит сугроб (позиция считается от внутреннего края) */
  inset?: number;
  /** Ширина кнопки, если известна заранее (иначе меряется) */
  width?: number;
  /** Невысокий сугроб: у аватара в шапке над кнопкой мало места */
  low?: boolean;
};

/**
 * Сугроб на верхней кромке кнопки или панели: шире её на 3 px с каждой стороны, края свисают на углы.
 * Ставится последним ребёнком элемента (рамка задаёт inset); касания проходят насквозь.
 */
export const SnowCap = memo(function SnowCap({ seed, inset = 0, width, low }: CapProps) {
  const k = low ? 0.5 : 1;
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
      style={[styles.cap, { left: -CAP.over - inset, right: -CAP.over - inset, top: -CAP.line * k - inset, height: CAP.height * k }]}
    >
      {paths ? (
        <Svg width={full} height={CAP.height * k} viewBox={`0 0 ${paths.vw} ${CAP.height}`} preserveAspectRatio="none">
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

/** Снеговик или ёлка, частично в сугробе: рисунок, а спереди свой сугроб закрывает его низ. По нажатию оживают */
export const SunkSprite = memo(function SunkSprite({ kind, cell, frac, lip, seed, pad = 14, side, x, ground = 'edge' }: SunkProps) {
  const w = useWinterColors();
  const tree = useTree(cell);
  const man = useSnowman(cell);
  const s: Sunk = useMemo(() => sink(kind === 'man' ? man : tree, frac, lip, seed, pad), [kind, man, tree, frac, lip, seed, pad]);
  // Нажатие: снеговик подпрыгивает и качается, ёлка трясёт ветками
  const [k, kick] = useKick(900);
  if (!WINTER) return null;
  const dx = (pad / 2) | 0;
  const objPos: ViewStyle = ground === 'edge' ? { top: s.o.t } : { bottom: -cell };
  const driftPos: ViewStyle = ground === 'edge' ? { top: s.d.t } : { bottom: 0 };
  return (
    <>
      <Pressable
        accessible={false}
        focusable={false}
        onPress={kick}
        {...SPRITE_MARK}
        style={[styles.sprite, styles.tappable, { [side]: x, zIndex: 3 }, objPos]}
      >
        <View key={k} style={k ? (kind === 'man' ? styles.hop : styles.shake) : null}>
          <PixelSprite art={s.o} />
        </View>
      </Pressable>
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

/** small — лампочки 4×8 на пологом проводе (SagGarland на телефоне): масштаб от центра, поэтому x не меняется */
const Lamps = memo(function Lamps({ g, w, small = false }: { g: GarlandPath; w: WinterColors; small?: boolean }) {
  const still = reducedMotion();
  return (
    <>
      {g.bulbs.map((b, i) => (
        <View key={i} pointerEvents="none" style={[styles.bulb, { left: b.x, top: small ? b.y * 0.25 - 0.5 : b.y }, small ? styles.bulbSmall : null]}>
          <View style={[styles.socket, { backgroundColor: w.socket }]} />
          <View
            style={[
              styles.lamp,
              css({ filter: `drop-shadow(0 0 ${small ? `calc(${w.lampGlow}px * 1.5)` : `${w.lampGlow}px`} ${b.color})` }),
              // keyframes react-native-web понимает только в StyleSheet.create, задержка — у каждой лампочки своя
              still ? null : [styles.glow, css({ animationDelay: `${b.delay.toFixed(2)}s` })],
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

/** Гирлянда провисами: на компьютере две дуги по три лампочки, на телефоне три пологие (провод y 2–5, лампы до 13.5) */
export const SagGarland = memo(function SagGarland({ width, top }: { width: number; top: number }) {
  const w = useWinterColors();
  const desktop = useDesktop();
  const g = useMemo(() => garlandSags(width, desktop ? 2 : 3, 3), [width, desktop]);
  if (!WINTER || width <= 0) return null;
  return (
    <View pointerEvents="none" style={[styles.garland, { top, left: 0, width }]}>
      <Svg width={width} height={40} style={styles.visible}>
        {desktop ? (
          <Path d={g.a} fill="none" stroke={w.wire} strokeWidth={1.5} />
        ) : (
          <Path d={g.a} fill="none" stroke={w.wire} strokeWidth={1.2} transform="translate(0 1.5) scale(1 0.25)" vectorEffect="non-scaling-stroke" />
        )}
      </Svg>
      <Lamps g={g} w={w} small={!desktop} />
    </View>
  );
});

/* ---------- падающий снег ---------- */

/** Кнопки и поля: нажатие по ним снежинки не трогает */
const INTERACTIVE = '[role="button"],[role="tab"],[role="link"],[role="checkbox"],[role="switch"],a,input,textarea,[contenteditable="true"],[data-winter]';
/** Радиус, в котором нажатие ловит снежинку (снежинки мелкие и летят) */
const CATCH = 20;

type Live = { node: () => { getBoundingClientRect(): { left: number; top: number; width: number; height: number } } | null; kick: () => void };

type FlakeProps = {
  f: ReturnType<typeof flakes>[number];
  kind: 'phone' | 'desktop';
  w: WinterColors;
  dark: boolean;
  tinyPath: string;
  tinyBox: number;
  still: boolean;
  live: Set<Live>;
};

/** Одна снежинка: падает по кругу; по нажатию вспыхивает, кружится и тает, через пару секунд возвращается */
const Flake = memo(function Flake({ f, kind, w, dark, tinyPath, tinyBox, still, live }: FlakeProps) {
  const ref = useRef<View>(null);
  const [k, kick] = useKick(2400);
  useEffect(() => {
    const entry: Live = { node: () => ref.current as unknown as ReturnType<Live['node']>, kick };
    live.add(entry);
    return () => {
      live.delete(entry);
    };
  }, [live, kick]);
  return (
    <View
      ref={ref}
      style={[
        styles.flake,
        { left: `${f.left}%`, top: `${f.top}%`, width: f.size, height: f.size, opacity: f.op },
        still ? null : [kind === 'phone' ? styles.fallPhone : styles.fallDesktop, css({ animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` })],
      ]}
    >
      <View key={k} style={[styles.fill, k ? styles.pop : null, kind === 'desktop' ? css({ backgroundColor: w.snow, boxShadow: w.snowShadow }) : null]}>
        {kind === 'phone' ? (
          <Svg
            width={f.size}
            height={f.size}
            viewBox={`0 0 ${tinyBox} ${tinyBox}`}
            style={css({ overflow: 'visible', filter: dark ? 'none' : 'drop-shadow(0 0 0.5px rgba(60,80,110,0.8))' })}
          >
            <Path d={tinyPath} fill={w.snow} />
          </Svg>
        ) : null}
      </View>
    </View>
  );
});

/**
 * Падающий снег за содержимым экрана. phone — пиксельные снежинки 7–13 px (45 штук),
 * desktop — белые квадратики 3–6 px (70 штук), как в макетах. Ставится первым ребёнком экрана.
 * Снежинка ловится нажатием рядом с ней (не по кнопкам): слой лежит под содержимым, поэтому нажатие слушается у окна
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
  const live = useMemo(() => new Set<Live>(), []);
  useEffect(() => {
    const win = globalThis as unknown as {
      addEventListener?: (t: 'pointerdown', fn: (e: { clientX: number; clientY: number; target: unknown }) => void) => void;
      removeEventListener?: (t: 'pointerdown', fn: (e: { clientX: number; clientY: number; target: unknown }) => void) => void;
    };
    if (!WINTER || !win.addEventListener) return;
    const onDown = (e: { clientX: number; clientY: number; target: unknown }) => {
      const t = e.target as { closest?: (s: string) => unknown } | null;
      if (t?.closest?.(INTERACTIVE)) return;
      let best: Live | null = null;
      let bd = CATCH * CATCH;
      live.forEach((f) => {
        const r = f.node()?.getBoundingClientRect();
        if (!r || !r.width) return;
        const dx = r.left + r.width / 2 - e.clientX;
        const dy = r.top + r.height / 2 - e.clientY;
        if (dx * dx + dy * dy < bd) {
          bd = dx * dx + dy * dy;
          best = f;
        }
      });
      (best as Live | null)?.kick();
    };
    win.addEventListener('pointerdown', onDown);
    return () => win.removeEventListener?.('pointerdown', onDown);
  }, [live]);
  if (!WINTER) return null;
  const still = reducedMotion();
  return (
    <View pointerEvents="none" style={styles.snow}>
      {list.map((f, i) => (
        <Flake key={i} f={f} kind={kind} w={w} dark={dark} tinyPath={tiny.parts[0]?.d ?? ''} tinyBox={tiny.w} still={still} live={live} />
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
  bulbSmall: { transform: [{ scale: 2 / 3 }] },
  socket: { position: 'absolute', left: 1.5, top: 0, width: 3, height: 3 },
  lamp: { position: 'absolute', left: 0, top: 3, width: 6, height: 9 },
  lampBody: { position: 'absolute', left: 0, top: 0, width: 6, height: 7.5 },
  lampTail: { position: 'absolute', left: 1.5, top: 7.5, width: 3, height: 1.5 },
  lampShine: { position: 'absolute', left: 1.5, top: 4.5, width: 1.5, height: 3, backgroundColor: 'rgba(255,255,255,0.7)' },
  snow: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden', zIndex: 0 },
  flake: { position: 'absolute' },
  watermark: { position: 'absolute', right: 96, bottom: 96 },
  fill: { width: '100%', height: '100%' },
  tappable: css({ cursor: 'pointer' }),
  /* Анимации (keyframes — только здесь: react-native-web не принимает их во встроенном стиле) */
  fallPhone: css({
    animationKeyframes: [{ from: { transform: 'translateY(-900px)' }, to: { transform: 'translateY(900px)' } }],
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  }),
  fallDesktop: css({
    animationKeyframes: [{ from: { transform: 'translateY(-1000px)' }, to: { transform: 'translateY(1000px)' } }],
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  }),
  glow: css({
    animationKeyframes: [{ '0%': { opacity: 1 }, '45%': { opacity: 0.4 }, '100%': { opacity: 1 } }],
    animationDuration: '3s',
    animationTimingFunction: 'steps(3)',
    animationIterationCount: 'infinite',
  }),
  /** Снежинка: вспышка, оборот и тает; через 1.6 с проявляется снова */
  pop: css({
    animationKeyframes: [
      {
        '0%': { opacity: 1, transform: 'scale(1) rotate(0deg)' },
        '18%': { opacity: 1, transform: 'scale(2.4) rotate(120deg)' },
        '30%': { opacity: 0, transform: 'scale(3) rotate(200deg)' },
        '85%': { opacity: 0, transform: 'scale(0.2) rotate(0deg)' },
        '100%': { opacity: 1, transform: 'scale(1) rotate(0deg)' },
      },
    ],
    animationDuration: '2.4s',
    animationTimingFunction: 'ease-out',
  }),
  /** Снеговик: подпрыгивает из сугроба и качается */
  hop: css({
    transformOrigin: '50% 100%',
    animationKeyframes: [
      {
        '0%': { transform: 'translateY(0px) rotate(0deg)' },
        '18%': { transform: 'translateY(-14px) rotate(-8deg)' },
        '36%': { transform: 'translateY(0px) rotate(7deg)' },
        '52%': { transform: 'translateY(-6px) rotate(-5deg)' },
        '68%': { transform: 'translateY(0px) rotate(3deg)' },
        '84%': { transform: 'translateY(0px) rotate(-1.5deg)' },
        '100%': { transform: 'translateY(0px) rotate(0deg)' },
      },
    ],
    animationDuration: '0.9s',
    animationTimingFunction: 'ease-out',
  }),
  /** Ёлка: трясёт ветками, затухая */
  shake: css({
    transformOrigin: '50% 100%',
    animationKeyframes: [
      {
        '0%': { transform: 'rotate(0deg)' },
        '12%': { transform: 'rotate(-7deg)' },
        '26%': { transform: 'rotate(6deg)' },
        '40%': { transform: 'rotate(-4deg)' },
        '54%': { transform: 'rotate(3deg)' },
        '68%': { transform: 'rotate(-1.5deg)' },
        '82%': { transform: 'rotate(1deg)' },
        '100%': { transform: 'rotate(0deg)' },
      },
    ],
    animationDuration: '0.9s',
    animationTimingFunction: 'ease-out',
  }),
  rel: { position: 'relative' },
});
