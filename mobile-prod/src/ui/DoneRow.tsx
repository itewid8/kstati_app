import { useStore } from '@/lib/store';
import { finishHold, LONG_PRESS_MS } from './lift';
import { memo, useRef } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type View, type ViewStyle } from 'react-native';
import { Checkbox } from './Checkbox';
import { Marquee } from './Marquee';
import { size as S, type as T } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  title: string;
  /** Справа моноширинным: «ОТ КАРИНЫ», «28 СЕН» */
  meta?: string;
  /** Галочка (по умолчанию отмечена); снятая — строка задержалась в истории до нового фокуса */
  checked?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  onToggle?: () => void;
  /** Что делает снятие галочки: «Вернуть в список» */
  checkLabel: string;
  style?: StyleProp<ViewStyle>;
};

export const DoneRow = memo(function DoneRow({ title, meta, checked = true, onPress, onLongPress, onToggle, checkLabel, style }: Props) {
  const ref = useRef<View>(null);
  const { c } = useTheme();
  const compact = useStore((s) => s.compactLists);
  return (
    <Pressable ref={ref} onPress={onPress} delayLongPress={LONG_PRESS_MS}
      onLongPress={onLongPress ? () => { finishHold(ref.current); onLongPress(); } : undefined}
      accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={title} style={[styles.row, !compact && {height: S.doneRow + 12}, { borderTopColor: c.hair }, style]}>
      <Checkbox checked={checked} onPress={onToggle} accessibilityLabel={`${checkLabel}: ${title}`} tapWidth={40} tapHeight={40} />
      <Marquee style={[T.doneTitle, styles.title, { color: c.muted }]}>{title}</Marquee>
      {meta ? <Text style={[T.doneMeta, { color: c.muted }]}>{meta}</Text> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    height: S.doneRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, minWidth: 0 },
});
