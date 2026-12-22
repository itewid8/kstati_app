/**
 * Строка списка 44px как ListRow из src/ui, но со значком сразу после названия
 * (C-Ideas: иконка «общая тема» 11px). Раскладка и отступы — как у ListRow с checkAtEnd.
 * Кандидат в src/ui: проп titleIcon у ListRow.
 */
import { useRowHeight } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Checkbox, Icon, LONG_PRESS_MS, Marquee, contextMenu, size as S, type as T, useTheme, type IconName } from '@/ui';

type Props = {
  title: string;
  meta?: string;
  /** Не рисуется: полосы слева в макете нет, проп оставлен для совместимости вызовов */
  strip?: string;
  /** Значок после названия цветом muted */
  titleIcon?: IconName;
  titleIconLabel?: string;
  checked?: boolean;
  onToggle?: () => void;
  checkLabel: string;
  hideCheck?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export const AccessoryListRow = memo(function AccessoryListRow({
  title,
  meta,
  titleIcon,
  titleIconLabel,
  checked = false,
  onToggle,
  checkLabel,
  hideCheck,
  onPress,
  onLongPress,
  right,
  style,
}: Props) {
  const { c } = useTheme();
  const compact = useStore((s) => s.compactLists);
  const rowHeight = useRowHeight(compact ? S.row : S.row + 12);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      onLongPress={onLongPress}
      {...contextMenu(onLongPress)}
      delayLongPress={LONG_PRESS_MS}
      disabled={!onPress && !onLongPress}
      style={[styles.row, { height: rowHeight }, { backgroundColor: checked && checkLabel === 'Выбрать' ? c.alt : c.bg, borderTopColor: c.hair }, style]}
    >
      <View style={styles.text}>
        <View style={styles.titleLine}>
          <Marquee style={[T.rowTitle, styles.title, { color: c.text }]}>
            {title}
          </Marquee>
          {titleIcon ? (
            <View accessible={!!titleIconLabel} accessibilityLabel={titleIconLabel} style={styles.icon}>
              <Icon name={titleIcon} size={11} color={c.muted} />
            </View>
          ) : null}
        </View>
        {meta ? (
          <Marquee style={[T.rowMeta, { color: c.muted }]}>
            {meta}
          </Marquee>
        ) : null}
      </View>
      {right}
      {!hideCheck && <Checkbox checked={checked} onPress={onToggle} accessibilityLabel={`${checkLabel}: ${title}`} style={styles.check} />}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    height: S.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  check: { marginRight: -3 },
  text: { flex: 1, minWidth: 0, gap: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, minWidth: 0 },
  icon: { flexShrink: 0 },
});
