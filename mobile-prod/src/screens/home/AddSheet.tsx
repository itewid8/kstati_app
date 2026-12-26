import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { Glyph, SheetHead, size as S, space, type as T, useTheme, type GlyphName } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import type { HomeKind } from './types';
import { spacing, radius } from '@/ui/tokens';

/** Вид, значок, подпись, подпись для чтения с экрана в шторке */
export const ADD_KINDS: readonly { kind: HomeKind; glyph: GlyphName; label: string; name: string }[] = [
  { kind: 'task', glyph: 'task', label: 'Дело', name: 'Добавить дело' },
  { kind: 'wish', glyph: 'wish', label: 'Желание', name: 'Добавить желание' },
  { kind: 'watch', glyph: 'film', label: 'Смотреть', name: 'Добавить фильм' },
  { kind: 'note', glyph: 'note', label: 'Заметка', name: 'Добавить заметку' },
];

/** Плюс внизу: выбор вида. Редактор открывается, только когда шторка снята */
export function AddSheet({ visible, onClose, onCreate }: { visible: boolean; onClose: () => void; onCreate: (kind: HomeKind) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const picked = useRef<HomeKind | null>(null);
  useEffect(() => {
    if (visible) picked.current = null;
  }, [visible]);
  const pick = (kind: HomeKind) => {
    if (!visible || picked.current) return;
    picked.current = kind;
    onClose();
  };
  const onClosed = () => {
    const kind = picked.current;
    picked.current = null;
    if (kind) onCreate(kind);
  };
  return (
    <Sheet visible={visible} onClose={onClose} onClosed={onClosed} compact>
      <View style={s.body}>
        <SheetHead title="Что добавить?" onClose={onClose} />
        <View style={[s.tiles, { borderColor: c.border, backgroundColor: c.panel }]}>
          {ADD_KINDS.map(({ kind, glyph, label, name }, i) => (
            <Pressable key={kind} onPress={() => pick(kind)} accessibilityRole="button" accessibilityLabel={name}
              style={({ pressed }) => [s.tile, i > 0 && [s.next, { borderLeftColor: c.border }], pressed && s.pressed]}>
              <Glyph name={glyph} color={c.text} />
              <Text style={[T.small, { color: c.text }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  body: { paddingHorizontal: space.side, paddingBottom: spacing[18], gap: px(spacing[12]) },
  tiles: { height: px(78), flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  tile: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, gap: px(spacing[7]) },
  next: { borderLeftWidth: S.border },
  pressed: { opacity: 0.55 },
}));
