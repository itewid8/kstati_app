/** Строка заметки или темы 50px: полоса автора, название, под ним автор и первая строка, справа отметки и дата */
import { memo, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useStore } from '@/lib/store';
import { Icon, LONG_PRESS_MS, Marquee, SelectBox, contextMenu, fonts, size as S, type as T, useLift, useTheme, type LiftHandler } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text, useRowHeight } from '@/ui/ScaledText';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type NoteLineProps = {
  title: string;
  /** Имя автора или группа — перед описанием, выделено */
  owner?: string;
  meta?: string;
  strip?: string;
  /** «2/5» — отмеченные пункты */
  checks?: string | null;
  /** Сколько фото внутри */
  photos?: string;
  thumb?: string;
  /** Дата или число заметок */
  value?: string;
  first?: boolean;
  muted?: boolean;
  /** Режим выбора: отмечена ли; undefined — выбора нет, null — эту выбрать нельзя */
  selected?: boolean | null;
  /** Вместо стрелки в конце строки */
  end?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Удержание с копией строки (быстрые действия) */
  onLift?: LiftHandler;
};

export const NoteLine = memo(function NoteLine(p: NoteLineProps) {
  const s = useStyles();
  const { c } = useTheme();
  const compact = useStore((x) => x.compactLists);
  const minHeight = useRowHeight(compact ? S.row + 4 : S.row + 12);
  const lift = useLift(p.onLift, 'row', () => <NoteLine {...p} first onPress={undefined} onLift={undefined} />);
  const picking = p.selected !== undefined;
  const canPick = typeof p.selected === 'boolean';
  const disabled = !p.onPress && !p.onLongPress && !lift.onLongPress;
  return (
    <View style={[s.row, { minHeight, borderTopWidth: p.first ? 0 : S.hairline, borderTopColor: c.hair, backgroundColor: p.selected ? c.bg : c.panel }]}>
      <Pressable
        ref={lift.ref}
        accessibilityRole={canPick ? 'checkbox' : 'button'}
        accessibilityLabel={[p.title, p.owner, p.meta, p.photos, picking ? undefined : p.value].filter(Boolean).join(', ')}
        accessibilityState={canPick ? { checked: !!p.selected, disabled } : { disabled }}
        aria-checked={canPick ? !!p.selected : undefined}
        disabled={disabled}
        onPress={p.onPress}
        onLongPress={lift.onLongPress ?? p.onLongPress}
        {...(p.onLift ? lift.menu : contextMenu(p.onLongPress))}
        delayLongPress={LONG_PRESS_MS}
        style={s.main}
      >
        {p.strip ? <View style={[s.strip, { backgroundColor: p.strip }]} /> : null}
        {p.thumb ? <Image source={{ uri: p.thumb }} resizeMode="cover" style={s.thumb} /> : null}
        <View style={s.text}>
          <Marquee style={[T.rowTitle, { color: p.muted ? c.muted : c.text }]}>{p.title}</Marquee>
          {p.owner || p.meta || p.photos ? (
            <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>
              {p.owner ? <Text style={[s.owner, { color: c.text }]}>{p.owner}</Text> : null}
              {[p.meta, p.photos].filter(Boolean).map((x, i) => (i || p.owner ? `, ${x}` : x)).join('')}
            </Text>
          ) : null}
        </View>
        {p.checks ? (
          <View style={s.checks}>
            <Icon name="checklist" size={12} color={c.text} />
            <Text style={[s.checksText, { color: c.text }]}>{p.checks}</Text>
          </View>
        ) : null}
        {picking ? (canPick ? <SelectBox selected={!!p.selected} /> : null) : (
          <>
            {p.value ? <Text numberOfLines={1} style={[s.value, { color: c.muted }]}>{p.value}</Text> : null}
            {p.end === undefined ? <Icon name="chevronRight" size={12} color={c.muted} /> : null}
          </>
        )}
      </Pressable>
      {picking ? null : p.end}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingLeft: px(spacing[12]), paddingRight: px(spacing[10]), paddingVertical: px(spacing[6]) },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  thumb: { width: controlSize[36], borderRadius: radius.compact, height: controlSize[36] },
  text: { flex: 1, minWidth: 0, gap: px(spacing[3]) },
  owner: { fontFamily: fonts.mono600 },
  checks: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[4]) },
  checksText: { fontFamily: fonts.mono600, fontSize: 10, lineHeight: 12, letterSpacing: 0.6 },
  value: { flexShrink: 0, fontFamily: fonts.mono500, fontSize: 11, lineHeight: 14 },
}));
