/**
 * Событие ленты (C-Activity): квадрат-аватар 24px цветом человека, «Имя действие» 12.5/16
 * (переносится), под ним «17:40 · ГРУППА», справа красная точка непрочитанного.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Marquee, fonts, size as S, useTheme } from '@/ui';

type Props = {
  letter: string;
  /** Цвет человека и текст поверх (уже под тему) */
  color: string;
  ink: string;
  name: string;
  text: string;
  /** «17:40 · МЫ С КАРИНОЙ» */
  meta: string;
  fresh?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export const FeedRow = memo(function FeedRow({ letter, color, ink, name, text, meta, fresh, onPress, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }, style]}
    >
      <View style={[styles.avatar, { backgroundColor: color }]}>
        <Text style={[styles.letter, { color: ink }]}>{letter}</Text>
      </View>
      <View style={styles.body}>
        <Text style={[styles.text, { color: c.text }]}>
          <Text style={styles.name}>{name}</Text> {text}
        </Text>
        <Marquee style={[styles.meta, { color: c.muted }]}>
          {meta}
        </Marquee>
      </View>
      {fresh ? <NewDot style={styles.fresh} /> : null}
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
  row: { flexDirection: 'row', gap: px(8), padding: px(8), borderTopWidth: S.hairline },
  avatar: { width: 28, height: 28, borderRadius: 8, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.sans600, fontSize: 12 },
  body: { flex: 1, minWidth: 0, gap: px(2) },
  text: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  name: { fontFamily: fonts.sans600 },
  meta: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  dot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  fresh: { marginTop: px(4) },
}));
