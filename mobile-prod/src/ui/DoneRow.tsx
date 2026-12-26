import { createDensityStyles } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { finishHold, LONG_PRESS_MS } from './lift';
import { memo, useRef } from 'react';
import { Pressable, StyleSheet, type StyleProp, View, type ViewStyle } from 'react-native';
import { Checkbox } from './Checkbox';
import { Marquee } from './Marquee';
import { size as S, type as T, spacing, controlSize } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  title: string;
  /** Справа моноширинным: «ОТ КАРИНЫ», «28 СЕН» */
  meta?: string;
  /** Галочка (по умолчанию отмечена); снятая — строка задержалась в истории до нового фокуса */
  checked?: boolean;
  hideCheck?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  onToggle?: () => void;
  /** Что делает снятие галочки: «Вернуть в список» */
  checkLabel: string;
  style?: StyleProp<ViewStyle>;
};

export const DoneRow = memo(function DoneRow({ title, meta, checked = true, hideCheck, onPress, onLongPress, onToggle, checkLabel, style }: Props) {
  const styles = useStyles();
  const ref = useRef<View>(null);
  const { c } = useTheme();
  const compact = useStore((s) => s.compactLists);
  const rowHeight = useRowHeight(compact ? S.doneRow : S.doneRow + 12);
  return (
    <Pressable ref={ref} onPress={onPress} delayLongPress={LONG_PRESS_MS}
      onLongPress={onLongPress ? () => { finishHold(ref.current); onLongPress(); } : undefined}
      accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={title} style={[styles.row, { height: rowHeight }, { borderTopColor: c.hair }, style]}>
      {hideCheck ? <View style={styles.placeholder} /> : <Checkbox checked={checked} onPress={onToggle} accessibilityLabel={`${checkLabel}: ${title}`} tapWidth={40} tapHeight={40} />}
      <Marquee style={[T.doneTitle, styles.title, { color: c.muted }]}>{title}</Marquee>
      {meta ? <Text style={[T.doneMeta, { color: c.muted }]}>{meta}</Text> : null}
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  row: {
    height: S.doneRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[8]),
    paddingRight: px(spacing[8]),
    borderTopWidth: S.hairline,
  },
  placeholder: { width: hit(controlSize[40]) },
  title: { flex: 1, minWidth: 0, textDecorationLine: 'line-through' },
}));
