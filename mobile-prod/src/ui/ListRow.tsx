import { createDensityStyles } from '@/ui/density';
import { Text, useRowHeight } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Checkbox } from './Checkbox';
import { Icon } from './Icon';
import { LONG_PRESS_MS, useLift, type LiftHandler } from './lift';
import { Marquee } from './Marquee';
import { size as S, type as T, spacing, radius } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  title: string;
  meta?: string;
  /** Полоса 1.5px слева: цвет человека; два цвета — общее (верх/низ) */
  strip?: string | readonly [string, string];
  checked?: boolean;
  onToggle?: () => void;
  /** Что делает галочка: «Подарено», «Посмотрели», «Готово» */
  checkLabel: string;
  /** Нажатие на строку (открыть карточку) */
  onPress?: () => void;
  /** Удержание: строка отдаёт своё место в окне и копию (быстрые действия) */
  onLongPress?: LiftHandler;
  /** Справа: число, время, кнопка-ссылка */
  right?: ReactNode;
  /** Отступ справа (8 по умолчанию; 6, если справа кнопка 32px) */
  rightInset?: number;
  /** Галочка в конце строки, после right (по умолчанию — слева) */
  checkAtEnd?: boolean;
  /** Длинное название переносится на вторую строку, строка становится выше */
  wrapTitle?: boolean;
  /** Своя высота строки при 100% вместо общей */
  rowSize?: number;
  titleStyle?: StyleProp<TextStyle>;
  /** Готовая подпись вместо meta */
  metaContent?: ReactNode;
  /** Вместо галочки: квадрат выбора или пустое место */
  end?: ReactNode;
  /** Полная подпись строки для скринридера */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** Копия поднятой строки: без разделителя сверху (вокруг — рамка) */
const LIFTED: ViewStyle = { borderTopWidth: 0 };

/** Строка списка 46px: полоса, галочка, название 14/17 и подпись 10/12 */
export const ListRow = memo(function ListRow(props: Props) {
  const styles = useStyles();
  const { title, meta, strip, checked = false, onToggle, checkLabel, onPress, onLongPress, right, rightInset = 8, checkAtEnd = false, rowSize, wrapTitle, titleStyle, metaContent, end, label, style } = props;
  const { c } = useTheme();
  const compact = useStore((s) => s.compactLists);
  const rowHeight = useRowHeight(rowSize ?? (compact ? S.row : S.row + 12));
  const lift = useLift(onLongPress, 'row', () => <ListRow {...props} onToggle={undefined} onPress={undefined} onLongPress={undefined} style={[style, LIFTED]} />);
  const check = (
    <Checkbox
      checked={checked}
      onPress={onToggle}
      accessibilityLabel={`${checkLabel}: ${title}`}
      style={checkAtEnd ? styles.checkEnd : styles.check}
    />
  );
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      onPress={onPress}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      disabled={!onPress && !lift.onLongPress}
      style={[styles.row, wrapTitle ? { height: 'auto', minHeight: rowHeight } : { height: rowHeight }, checkAtEnd && styles.rowCheckEnd, { paddingRight: rightInset, backgroundColor: checked && checkLabel === 'Выбрать' ? c.bg : c.panel, borderTopColor: c.hair }, style]}
    >
      {typeof strip === 'string' ? <View style={[styles.strip, { backgroundColor: strip }]} /> : null}
      {Array.isArray(strip) ? (
        <View style={styles.strip}>
          <View style={[styles.half, { backgroundColor: strip[0] }]} />
          <View style={[styles.half, { backgroundColor: strip[1] }]} />
        </View>
      ) : null}
      {checkAtEnd ? null : end ? <View style={styles.check}>{end}</View> : check}
      <View style={[styles.text, wrapTitle && styles.wrap]}>
        {wrapTitle ? <Text numberOfLines={2} style={[T.rowTitle, titleStyle, checked && checkLabel !== 'Выбрать' ? styles.done : null, { color: checked && checkLabel !== 'Выбрать' ? c.muted : c.text }]}>{title}</Text>
          : <Marquee style={[T.rowTitle, titleStyle, checked && checkLabel !== 'Выбрать' ? styles.done : null, { color: checked && checkLabel !== 'Выбрать' ? c.muted : c.text }]}>{title}</Marquee>}
        {metaContent ?? (meta ? <Marquee style={[T.rowMeta, { color: c.muted }]}>{meta}</Marquee> : null)}
      </View>
      {right}
      {checkAtEnd ? (end ?? check) : null}
    </Pressable>
  );
});

type LinkProps = { onPress?: () => void; accessibilityLabel?: string };

/** Квадратная кнопка 32px со стрелкой «открыть ссылку» для правого слота строки */
export const RowLinkButton = memo(function RowLinkButton({ onPress, accessibilityLabel = 'Открыть ссылку' }: LinkProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.link, { borderColor: c.border }]}
    >
      <Icon name="arrow" size={14} color={c.text} />
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: {
    height: hit(S.row),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[8]),
    paddingLeft: px(spacing[7]),
    borderTopWidth: S.hairline,
  },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  half: { flex: 1 },
  done: { textDecorationLine: 'line-through' },
  check: { marginLeft: -spacing[3] },
  checkEnd: { marginRight: -spacing[3] },
  rowCheckEnd: { paddingLeft: px(spacing[12]) },
  text: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  wrap: { paddingVertical: px(spacing[6]) },
  link: {
    width: hit(S.rowAction),
    height: hit(S.rowAction),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    borderRadius: radius.control,
    borderWidth: S.border,
  },
}));
