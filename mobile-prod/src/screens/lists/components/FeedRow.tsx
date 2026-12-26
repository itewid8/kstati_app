/**
 * Событие ленты (C-Activity и главная): квадрат 28 цветом человека, «Имя действие» мелко,
 * ниже название записи, группа и подробность; справа красная точка непрочитанного и время.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, type as T, useTheme } from '@/ui';
import { controlSize, radius, spacing } from '@/ui/tokens';

const LONG_PRESS_MS = 360;


type Props = {
  letter: string;
  /** Цвет человека и текст поверх (уже под тему) */
  color: string;
  ink: string;
  name: string;
  text: string;
  /** Только время справа: «17:40» */
  meta: string;
  /** Название записи */
  target?: string;
  /** Подпись снизу: группа или «Личное» */
  group?: string;
  /** Подробность рядом с группой */
  info?: string;
  /** Запись удалена — название приглушено */
  gone?: boolean;
  /** Нет доступа — данные и аватар скрыты */
  blocked?: boolean;
  /** Плотнее, для главной */
  compact?: boolean;
  /** Внутри баннера: заголовок не длиннее двух строк */
  banner?: boolean;
  /** Линия сверху — для всех строк, кроме первой */
  separator?: boolean;
  fresh?: boolean;
  onPress?: () => void;
  /** Удержание 360 мс; onPress после него не вызывается */
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** «перенесла дело», «16:30 → 18:30» → «перенесла на 18:30» */
const shortAction = (text: string, info: string) => {
  const to = info.split('→')[1]?.trim();
  return to && text.startsWith('перен') ? `${text.split(' ')[0]} на ${to}` : text;
};

export const FeedRow = memo(function FeedRow({
  letter,
  color,
  ink,
  name,
  text,
  meta,
  target,
  group,
  info,
  gone,
  blocked,
  compact,
  banner,
  separator,
  fresh,
  onPress,
  onLongPress,
  style,
}: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const disabled = !onPress && !onLongPress;

  const title = blocked ? 'Запись недоступна' : target;
  const shownGroup = blocked ? undefined : group;
  const shownInfo = blocked ? undefined : info;
  const byline = blocked ? 'Изменились права доступа' : `${name} ${compact && shownInfo ? shortAction(text, shownInfo) : text}`;
  const extra = [shownGroup, compact ? undefined : shownInfo].filter(Boolean).join(', ');
  const label = [fresh ? 'Новое' : '', blocked ? byline : `${name} ${text}`, title, shownGroup, shownInfo, meta].filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={LONG_PRESS_MS}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.row,
        separator ? [styles.separator, compact && styles.compactNext, { borderTopColor: c.hair }] : null,
        pressed ? styles.pressed : null,
        style,
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: blocked ? c.alt : color }]}>
        {blocked ? (
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={c.muted} strokeWidth={2}>
            <Rect x={5} y={11} width={14} height={10} />
            <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </Svg>
        ) : (
          <Text style={[styles.letter, { color: ink }]}>{letter}</Text>
        )}
      </View>
      <View style={styles.body}>
        <Text style={[T.rowMeta, { color: c.muted }]}>{byline}</Text>
        {title ? (
          <Text numberOfLines={compact ? 1 : banner ? 2 : undefined} style={[T.rowTitle, gone && styles.gone, { color: gone || blocked ? c.muted : c.text }]}>
            {title}
          </Text>
        ) : null}
        {extra ? <Text style={[T.rowMeta, { color: c.muted }]}>{extra}</Text> : null}
      </View>
      <View style={styles.side}>
        {fresh ? <View style={[styles.dot, { backgroundColor: c.red }]} /> : null}
        <Text style={[styles.time, { color: c.muted }]}>{meta}</Text>
      </View>
    </Pressable>
  );
});


/** Красная точка 7px со свечением — «новое» */
export const NewDot = memo(function NewDot({ style }: { style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  const { c } = useTheme();
  return <View style={[styles.dot, { backgroundColor: c.red, boxShadow: `0 0 6px ${c.glow}` }, style]} />;
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { minHeight: px(controlSize[50]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]), paddingLeft: px(spacing[9]), paddingRight: px(spacing[10]), paddingVertical: px(spacing[7]) },
  separator: { borderTopWidth: S.hairline },
  compactNext: { minHeight: px(50) + S.hairline },
  pressed: { opacity: 0.6 },
  avatar: { borderRadius: radius.compact, width: controlSize[28], height: controlSize[28], flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.mono600, fontSize: 12 },
  body: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  gone: { textDecorationLine: 'line-through' },
  side: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  time: { fontFamily: fonts.mono500, fontSize: 11, lineHeight: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
}));
