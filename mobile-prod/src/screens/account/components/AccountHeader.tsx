import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { IconButton, Marquee, type as T, size as S, space, useTheme } from '@/ui';
import { spacing } from '@/ui/tokens';

type Props = {
  /** «НАСТРОЙКИ», «ГРУППА · ВЫ СОЗДАТЕЛЬ» */
  caption?: string;
  /** Название страницы прямо в шапке (над ним — подпись мелко): одна строка 40 вместо шапки и заголовка 40/42 */
  title?: string;
  /** Нажатие на название (переименовать группу) */
  onPressTitle?: () => void;
  /** Без кнопки «Назад» (вход, первая группа) */
  back?: boolean;
  onBack?: () => void;
  /** Справа, прижато к краю (знак приложения на экране кода) */
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Верхняя панель вложенных экранов: «Назад» 40×40 и рядом — название 24/28 с подписью над ним
 * (или только подпись, если названия нет — вход, первая группа)
 */
export const AccountHeader = memo(function AccountHeader({ caption, title, onPressTitle, back = true, onBack, right, style }: Props) {
  const { c } = useTheme();
  const name = title ? (
    <View style={styles.names}>
      {caption ? (
        <Marquee style={[T.backLabel, styles.small, { color: c.muted }]}>{caption}</Marquee>
      ) : null}
      <View accessible accessibilityRole="header" accessibilityLabel={title}>
        <Marquee style={[styles.title, { color: c.text }]}>{title}</Marquee>
      </View>
    </View>
  ) : null;
  return (
    <View style={[styles.bar, style]}>
      {back ? <IconButton icon="back" accessibilityLabel="Назад" onPress={onBack} iconSize={S.iconSmall} /> : null}
      {title ? (
        onPressTitle ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Название: ${title}`} onPress={onPressTitle} hitSlop={4} style={styles.flex}>
            {name}
          </Pressable>
        ) : (
          <View style={styles.flex}>{name}</View>
        )
      ) : caption ? (
        <Marquee style={[styles.caption, styles.flex, { color: c.muted }]}>
          {caption}
        </Marquee>
      ) : (
        <View style={styles.flex} />
      )}
      {right}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: space.barGap + 2 },
  flex: { flex: 1, minWidth: 0 },
  names: { gap: spacing[1] },
  caption: T.caption,
  small: { lineHeight: 11 },
  title: T.innerTitle,
});
