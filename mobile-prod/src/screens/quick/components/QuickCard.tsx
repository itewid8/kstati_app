import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { LinkCards } from './LinkCards';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Marquee, fonts, size as S, type as T, useTheme } from '@/ui';
import { PersonStrip } from '../../voice/components/PersonStrip';
import type { QuickCard as Card } from '../types';
import { sentence } from './QuickTiles';
import { spacing, radius } from '@/ui/tokens';

/** Карточка записи в окне быстрых действий: полоса цвета людей, название и ярлык в строку, подпись */
export const QuickCard = memo(function QuickCard({ card }: { card: Card }) {
  const styles = useStyles();
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  return (
    <View style={[styles.card, { borderColor: c.border, backgroundColor: c.panel }]}>
      <PersonStrip colors={card.colors} />
      <View style={styles.top}>
        <Marquee style={[styles.title, { color: c.text }]}>{card.title}</Marquee>
        {card.tag ? <Marquee style={[styles.tag, { color: c.muted }]}>{sentence(card.tag)}</Marquee> : null}
      </View>
      <Marquee style={[styles.meta, { color: c.muted }]}>{card.meta}</Marquee>
      {card.description || card.links?.length ? (
        <ScrollView nestedScrollEnabled style={{ maxHeight: Math.min(265, height * 0.32) }}>
          {card.description ? <Text selectable style={{ color: c.text, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20, paddingTop: spacing[5] }}>{card.description}</Text> : null}
          <LinkCards urls={card.links} poster={card.poster} />
        </ScrollView>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  card: { borderRadius: radius.section, borderWidth: S.border, overflow: 'hidden', paddingTop: px(spacing[9]), paddingBottom: px(spacing[9]), paddingLeft: px(spacing[12]), paddingRight: px(spacing[10]), gap: px(spacing[3]) },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(spacing[8]) },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 15 },
  tag: { flexShrink: 1, maxWidth: '50%', ...T.rowMeta },
  meta: T.rowMeta,
}));
