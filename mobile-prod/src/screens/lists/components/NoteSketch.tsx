// Вставка зарисовки как вложения заметки.
import { useEffect, useRef, useState } from 'react';
import {
  Modal, Platform, Pressable, StyleSheet, View, useColorScheme, useWindowDimensions,
  type GestureResponderEvent, type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';

type Stroke = { color: string; d: string };
const W = 400;
const H = 300;
const LINE = 4;
// Тот же предел, что в pickNotePhoto.
const MAX_BASE64 = 60000;
const SIZES = [[720, 0.8], [480, 0.6], [320, 0.5]] as const;
const COLORS = [['#000000', 'Чёрный'], ['#1565C0', 'Синий'], ['#D32F2F', 'Красный']] as const;
const webCanvas = Platform.OS === 'web'
  ? ({ touchAction: 'none', userSelect: 'none', cursor: 'crosshair' } as unknown as ViewStyle) : null;

/** Фон и текст берём только парой, чтобы не потерять контраст. */
function palette(theme: unknown, dark: boolean) {
  const root = (theme ?? {}) as Record<string, unknown>;
  const source = (root.colors ?? root.c ?? root) as Record<string, unknown>;
  const find = (keys: string[]) =>
    keys.map((key) => source[key]).find((v): v is string => typeof v === 'string');
  const bg = find(['surface', 'card', 'bg', 'background']);
  const fg = find(['text', 'ink', 'foreground', 'fg']);
  if (bg && fg) return { bg, fg };
  return dark ? { bg: '#1C1C1E', fg: '#FFFFFF' } : { bg: '#FFFFFF', fg: '#1C1C1E' };
}

function renderWeb(strokes: Stroke[], width: number, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = (width * H) / W;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(width / W, width / W);
  ctx.lineWidth = LINE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    ctx.strokeStyle = stroke.color;
    ctx.stroke(new Path2D(stroke.d));
  }
  return canvas.toDataURL('image/jpeg', quality).replace(/^data:[^,]*,/, '');
}

export function NoteSketch({ onSave, onCancel }: { onSave: (jpeg: string) => void; onCancel: () => void }) {
  const { bg, fg } = palette(useTheme(), useColorScheme() === 'dark');
  const win = useWindowDimensions();
  const width = Math.round(Math.max(160, Math.min(win.width - 58, 480, ((win.height - 260) * W) / H)));
  const height = Math.round((width * H) / W);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const field = useRef<View>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const saving = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const point = (e: GestureResponderEvent, from: { x: number; y: number }) => {
    const fit = (v: number, size: number, max: number) =>
      Math.round(Math.max(0, Math.min(max, (v / size) * max)) * 10) / 10;
    return { x: fit(e.nativeEvent.pageX - from.x, width, W), y: fit(e.nativeEvent.pageY - from.y, height, H) };
  };
  const start = (e: GestureResponderEvent) => {
    const n = e.nativeEvent;
    // Начало холста на странице: дальнейшие точки не зависят от цели события.
    const from = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
    origin.current = from;
    const { x, y } = point(e, from);
    setError(false);
    // Короткий отрезок, чтобы касание оставляло точку.
    setStrokes((all) => [...all, { color, d: `M${x} ${y}L${x + 0.1} ${y}` }]);
  };
  const move = (e: GestureResponderEvent) => {
    if (!origin.current || (e.nativeEvent.touches?.length ?? 0) > 1) return;
    const { x, y } = point(e, origin.current);
    setStrokes((all) => {
      const last = all[all.length - 1];
      return last ? [...all.slice(0, -1), { ...last, d: `${last.d}L${x} ${y}` }] : all;
    });
  };
  const end = () => { origin.current = null; };

  const save = async () => {
    if (saving.current || !strokes.length) return;
    end();
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      let jpeg: string | null = null;
      for (const [w, quality] of SIZES) {
        let raw: string;
        if (Platform.OS === 'web') raw = renderWeb(strokes, w, quality);
        else {
          const { captureRef } = await import('react-native-view-shot');
          raw = await captureRef(field, { format: 'jpg', result: 'base64', quality, width: w, height: (w * H) / W });
        }
        const clean = raw.replace(/\s/g, '');
        if (clean.startsWith('/9j/') && clean.length <= MAX_BASE64) { jpeg = clean; break; }
      }
      if (!jpeg) throw new Error('sketch size');
      if (alive.current) onSave(jpeg);
    } catch {
      if (alive.current) setError(true);
    } finally {
      saving.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const button = (label: string, onPress: () => void, disabled = false, primary = false) => (
    <Pressable
      accessibilityRole='button' accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.button, primary && { backgroundColor: fg }, disabled && styles.disabled]}
    >
      <Text style={[styles.label, { color: primary ? bg : fg }]}>{label}</Text>
    </Pressable>
  );
  const locked = busy || !strokes.length;

  return (
    <Modal visible transparent animationType='fade' statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: bg, width: width + 34 }]}>
          <Text accessibilityRole='header' style={[styles.title, { color: fg }]}>Рисунок</Text>
          <View style={styles.frame}>
            <View
              ref={field} collapsable={false} accessibilityLabel='Поле для рисования'
              style={[{ width, height, backgroundColor: '#FFFFFF' }, webCanvas]}
              onStartShouldSetResponder={() => !busy} onMoveShouldSetResponder={() => false}
              onResponderTerminationRequest={() => false}
              onResponderGrant={start} onResponderMove={move} onResponderRelease={end} onResponderTerminate={end}
            >
              <View pointerEvents='none'>
                <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
                  {strokes.map((s, i) => (
                    <Path key={i} d={s.d} stroke={s.color} strokeWidth={LINE} strokeLinecap='round' strokeLinejoin='round' fill='none' />
                  ))}
                </Svg>
              </View>
            </View>
          </View>
          <View style={styles.row}>
            {COLORS.map(([value, label]) => (
              <Pressable
                key={value} accessibilityRole='radio' accessibilityLabel={label}
                accessibilityState={{ checked: color === value }} onPress={() => setColor(value)}
                style={[styles.swatch, { borderColor: color === value ? fg : 'transparent' }]}
              >
                <View style={[styles.dot, { backgroundColor: value }]} />
              </Pressable>
            ))}
            {button('Отменить штрих', () => { end(); setStrokes((all) => all.slice(0, -1)); }, locked)}
            {button('Очистить', () => { end(); setStrokes([]); }, locked)}
          </View>
          {error && (
            <Text accessibilityRole='alert' style={[styles.label, { color: fg }]}>
              Не удалось сохранить рисунок. Упростите его или попробуйте ещё раз.
            </Text>
          )}
          <View style={[styles.row, styles.actions]}>
            {button('Отмена', onCancel)}
            {button(busy ? 'Сохраняем…' : 'Вставить', () => { void save(); }, locked, true)}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { borderRadius: 20, padding: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: '600' },
  frame: { borderWidth: 1, borderColor: '#8E8E93', alignSelf: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  actions: { justifyContent: 'flex-end' },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#8E8E93' },
  button: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center' },
  label: { fontSize: 15 },
  disabled: { opacity: 0.4 },
});
