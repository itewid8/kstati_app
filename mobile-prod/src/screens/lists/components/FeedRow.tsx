/**
 * Событие ленты (C-Activity и главная): круг-аватар 29px цветом человека, «Имя действие»,
 * ниже название записи, группа и подробность; справа время и красная точка непрочитанного.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';

const NARROW_WIDTH = 350;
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
  const { width } = useWindowDimensions();
  const narrow = width <= NARROW_WIDTH;
  const disabled = !onPress && !onLongPress;

  const title = blocked ? 'Запись недоступна' : target;
  const shownGroup = blocked ? undefined : group;
  const shownInfo = blocked ? undefined : info;
  const arrowAt = !compact && shownInfo ? shownInfo.indexOf('→') : -1;
  const byline = blocked ? 'Изменились права доступа' : `${name} ${text}`;
  const label = [fresh ? 'Новое' : '', byline, title, shownGroup, shownInfo, meta].filter(Boolean).join(', ');
  const padding = compact
    ? narrow ? styles.padCompactNarrow : styles.padCompact
    : narrow ? styles.padNarrow : styles.pad;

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
        padding,
        separator ? [styles.separator, { borderTopColor: c.hair }] : null,
        pressed ? styles.pressed : null,
        style,
      ]}
    >
      <View style={[styles.avatar, narrow ? styles.avatarNarrow : null, { backgroundColor: blocked ? c.alt : color }]}>
        {blocked ? (
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={c.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Rect x={5} y={11} width={14} height={10} rx={2} />
            <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </Svg>
        ) : (
          <Text style={[styles.letter, { color: ink }]}>{letter}</Text>
        )}
      </View>
      <View style={styles.body}>
        <Text style={[styles.text, narrow ? styles.textNarrow : null, { color: c.muted }]}>
          {blocked ? (
            byline
          ) : (
            <>
              <Text style={[styles.name, { color: c.text }]}>{name}</Text> {text}
            </>
          )}
        </Text>
        {title ? (
          <Text
            numberOfLines={banner ? 2 : undefined}
            style={[
              styles.target,
              narrow ? styles.targetNarrow : null,
              fresh ? styles.name : null,
              gone || blocked ? styles.quiet : null,
              { color: gone || blocked ? c.muted : c.text },
            ]}
          >
            {title}
          </Text>
        ) : null}
        {shownGroup || shownInfo ? (
          <View style={styles.details}>
            {shownGroup ? <Text style={[styles.meta, { color: c.muted }]}>{shownGroup}</Text> : null}
            {shownInfo ? (
              <Text style={[styles.meta, { color: c.muted }]}>
                {arrowAt < 0 ? (
                  shownInfo
                ) : (
                  <>
                    {shownInfo.slice(0, arrowAt + 1)}
                    <Text style={[styles.name, { color: c.accent }]}>{shownInfo.slice(arrowAt + 1)}</Text>
                  </>
                )}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={styles.side}>
        <Text style={[styles.meta, styles.time, { color: c.muted }]}>{meta}</Text>
        {fresh ? <View style={[styles.dot, styles.fresh, { backgroundColor: c.red }]} /> : null}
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
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  pad: { minHeight: px(57), paddingVertical: px(11) },
  padNarrow: { minHeight: px(53), paddingVertical: px(9) },
  padCompact: { minHeight: px(57), paddingVertical: px(9) },
  padCompactNarrow: { minHeight: px(53), paddingVertical: px(7) },
  separator: { borderTopWidth: S.hairline },
  pressed: { opacity: 0.6 },
  avatar: { width: 29, height: 29, borderRadius: 15, marginTop: 3, marginRight: px(10), flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  avatarNarrow: { marginRight: px(8) },
  letter: { fontFamily: fonts.sans600, fontSize: 13 },
  body: { flex: 1, minWidth: 0 },
  text: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  textNarrow: { fontSize: 12.5, lineHeight: 16 },
  target: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19, letterSpacing: -0.26, marginTop: px(2) },
  targetNarrow: { fontSize: 14, lineHeight: 18 },
  name: { fontFamily: fonts.sans600 },
  quiet: { fontFamily: fonts.sans400 },
  details: { flexDirection: 'row', flexWrap: 'wrap', columnGap: px(9), marginTop: px(3) },
  meta: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  side: { flexShrink: 0, alignItems: 'flex-end', marginLeft: px(8) },
  time: { flexShrink: 0, letterSpacing: -0.15, fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  fresh: { marginTop: px(6) },

}));
