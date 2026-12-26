/**
 * Ряды кнопок окна быстрых действий: плитки 60px (значок 18 + подпись) и ряд «Перенести» / «В тему» 44px.
 * Колонки равные, ряд в общей рамке 1.5, между кнопками линия.
 */
import { SectionReveal } from '@/ui/RowMotion';
import { createDensityStyles } from '@/ui/density';
import { memo, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Svg, { Path } from 'react-native-svg';
import { Icon, Marquee, size as S, type as T, useTheme } from '@/ui';
import type { QuickSection, QuickSegment, QuickTile, QuickTileKey } from '../types';
import { radius, controlSize, spacing } from '@/ui/tokens';

type Glyph = 'check' | 'edit' | 'plan' | 'copy' | 'gift' | 'link' | 'toTask' | 'bell';

/** Значки 18×18 из макетов C-Quick* (прямоугольники — замкнутыми путями) */
const GLYPHS: Record<Glyph, readonly string[]> = {
  check: ['M3 9.5l4 4 8-9'],
  edit: ['M3 15h3l8.5-8.5-3-3L3 12z', 'M10 5l3 3'],
  plan: ['M2.5 3.5h13v11h-13z', 'M2.5 7.5h13M7 7.5v7'],
  copy: ['M5.5 5.5h10v10h-10z', 'M2.5 12.5v-10h10'],
  gift: ['M2.5 7h13v8.5h-13z', 'M2.5 7h13M9 7v8.5M9 7C7 3 4 4 5.5 7M9 7c2-4 5-3 3.5 0'],
  link: ['M7 4H3.5v10.5H14V11', 'M10 3h5v5M15 3l-7 7'],
  toTask: ['M2.5 2.5h13v13h-13z', 'M5.5 9l2.5 2.5 4.5-5'],
  bell: ['M4.5 12.5V8a4.5 4.5 0 0 1 9 0v4.5l1.5 1.5h-12z', 'M7.5 16h3'],
};

const GLYPH_OF: Record<QuickTileKey, Glyph> = {
  done: 'check',
  watched: 'check',
  received: 'check',
  gift: 'gift',
  edit: 'edit',
  plan: 'plan',
  openPlan: 'plan',
  copy: 'copy',
  link: 'link',
  toTask: 'toTask',
  remind: 'bell',
};

const TileGlyph = memo(function TileGlyph({ glyph, color }: { glyph: Glyph; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="square">
      {GLYPHS[glyph].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
});

/** Подпись целиком заглавными кириллицей — в обычный регистр; остальные строки без изменений */
export function sentence(label: string): string {
  if (!/[А-ЯЁ]/.test(label) || label !== label.toLocaleUpperCase('ru-RU')) return label;
  const lower = label.toLocaleLowerCase('ru-RU');
  return lower.charAt(0).toLocaleUpperCase('ru-RU') + lower.slice(1);
}

/** Для дела подпись — команда, а не состояние */
function tileText(tile: QuickTile): string {
  const text = sentence(tile.label);
  if (tile.key !== 'done') return text;
  if (text === 'Готово') return 'Выполнить';
  return text === 'Не готово' ? 'Вернуть' : text;
}

type TileProps = { tile: QuickTile; first: boolean; onTile?: (key: QuickTileKey) => void };

const Tile = memo(function Tile({ tile, first, onTile }: TileProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const press = useCallback(() => onTile?.(tile.key), [onTile, tile.key]);
  const label = tileText(tile);
  const ink = tile.disabled ? c.faint : c.text;
  return (
    <View style={styles.cell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!tile.disabled }}
        disabled={tile.disabled || !onTile}
        onPress={press}
        style={[styles.tile, !first && styles.joined, { borderColor: c.border }]}
      >
        <TileGlyph glyph={GLYPH_OF[tile.key]} color={ink} />
        <Marquee style={[styles.tileLabel, { color: ink }]}>{label}</Marquee>
      </Pressable>
    </View>
  );
});

export const QuickTiles = memo(function QuickTiles({ tiles, onTile }: { tiles: readonly QuickTile[]; onTile?: (key: QuickTileKey) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, { borderColor: c.border, backgroundColor: c.panel }]}>
      {tiles.map((t, i) => (
        <Tile key={t.key} tile={t} first={i === 0} onTile={onTile} />
      ))}
    </View>
  );
});

type SegmentProps = { segment: QuickSegment; first: boolean; onSegment?: (key: string) => void };

const Segment = memo(function Segment({ segment, first, onSegment }: SegmentProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const press = useCallback(() => onSegment?.(segment.key), [onSegment, segment.key]);
  return (
    <View style={styles.cell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sentence(segment.label)}
        accessibilityState={{ disabled: !!segment.disabled }}
        disabled={segment.disabled || !onSegment}
        onPress={press}
        style={[styles.segment, !first && styles.joined, { borderColor: c.border }]}
      >
        <Marquee style={[styles.segmentLabel, { color: segment.disabled ? c.faint : c.text }]}>{sentence(segment.label)}</Marquee>
      </Pressable>
    </View>
  );
});

/** Подпись («Перенести») и ряд кнопок под ней */
export const QuickSegments = memo(function QuickSegments({ section, onSegment, onUndo }: { section: QuickSection; onSegment?: (key: string) => void; onUndo?: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  if (section.dropdown) return <QuickDropdown section={section} current={section.dropdown.current} onSegment={onSegment} />;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={[styles.sectionLabel, { color: c.muted }]}>{sentence(section.label)}</Text>
        {onUndo ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Отменить перенос" onPress={onUndo} style={styles.undo}>
            <Text style={[styles.undoLabel, { color: c.text }]}>Отменить</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={[styles.row, { borderColor: c.border, backgroundColor: c.panel }]}>
        {section.segments.map((s, i) => (
          <Segment key={s.key} segment={s} first={i === 0} onSegment={onSegment} />
        ))}
      </View>
    </View>
  );
});

/** Подпись и раскрываемый список: строка с текущим значением, по нажатию — все варианты с прокруткой */
const QuickDropdown = memo(function QuickDropdown({ section, current, onSegment }: { section: QuickSection; current: string; onSegment?: (key: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionLabel, { color: c.muted }]}>{sentence(section.label)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${sentence(section.label)}: ${sentence(current)}`}
        disabled={!onSegment}
        onPress={toggle}
        style={[styles.dropHead, { borderColor: c.border, backgroundColor: open ? c.alt : c.panel }]}
      >
        <Marquee style={[styles.dropLabel, { color: c.text }]}>{sentence(current)}</Marquee>
        <View style={open && styles.flip}>
          <Icon name="chevronDown" size={12} color={c.muted} />
        </View>
      </Pressable>
      <SectionReveal open={open}>
        <ScrollView
          style={[styles.dropList, { borderColor: c.border, backgroundColor: c.panel }]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {section.segments.map((s, i) => (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              accessibilityLabel={sentence(s.label)}
              disabled={s.disabled || !onSegment}
              onPress={() => onSegment?.(s.key)}
              style={({ pressed }) => [styles.dropItem, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }, pressed && { backgroundColor: c.hair }]}
            >
              <Text numberOfLines={1} style={[styles.dropLabel, { color: s.disabled ? c.faint : c.text }]}>
                {sentence(s.label)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </SectionReveal>
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  dropHead: { height: hit(controlSize[44]), borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[12]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  dropLabel: { flex: 1, minWidth: 0, ...T.link },
  flip: { transform: [{ rotate: '180deg' }] },
  dropList: { maxHeight: 220, borderRadius: radius.control, borderWidth: S.border },
  dropItem: { height: hit(controlSize[44]), paddingHorizontal: px(spacing[12]), justifyContent: 'center' },
  /** Колонка сетки; кнопка в ней — на всю ширину */
  cell: { flex: 1, minWidth: 0, borderRadius: radius.control, flexDirection: 'row' },
  joined: { borderLeftWidth: S.border },
  tile: { flex: 1, minWidth: 0, height: hit(controlSize[60]), alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, gap: px(spacing[6]) },
  tileLabel: { maxWidth: '100%', ...T.small, letterSpacing: 0 },
  section: { gap: px(spacing[6]) },
  sectionLabel: T.section,
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  /** Зона нажатия 44 заходит в отступы вокруг подписи, не раздвигая блок */
  undo: { minHeight: hit(controlSize[44]), marginTop: -spacing[10], marginBottom: -spacing[6], marginRight: -spacing[8], paddingHorizontal: px(spacing[8]), justifyContent: 'center' },
  undoLabel: T.small,
  segment: { flex: 1, minWidth: 0, height: hit(controlSize[44]), paddingHorizontal: px(spacing[2]), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  segmentLabel: { maxWidth: '100%', ...T.small, letterSpacing: 0 },
}));
