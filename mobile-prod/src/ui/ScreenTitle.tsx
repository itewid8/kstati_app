import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { size as S, type as T } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';
import { PixelSprite, useSnowman } from './winter/Winter';
import { WINTER } from './winter/season';

/** Экраны, у которых зимой в мобильном вебе справа от заголовка стоит снеговик */
const SNOWMAN_TITLES = ['Хочу', 'Смотреть', 'Заметки'];

/** В compact строка ниже на 12 px: снеговик чуть меньше и поднимается над ней к гирлянде */
function TitleSnowman({ compact }: { compact?: boolean }) {
  const { px } = useDensity();
  const { width } = useWindowDimensions();
  const height = Math.min(width < 346 ? 36 : 42, S.titleHeight) - (compact ? 4 : 0);
  const art = useSnowman(px(height) / 36);
  return <View pointerEvents="none" style={{ marginTop: -12 }}><PixelSprite art={art} /></View>;
}

type Props = {
  title: string;
  /** Справа, прижато к низу строки (переключатель вида) */
  right?: ReactNode;
  /** Высота строки заголовка уменьшена на 12 px */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Заголовок основной вкладки */
export const ScreenTitle = memo(function ScreenTitle({ title, right, compact, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const desktop = useDesktop();
  const snowman = WINTER && Platform.OS === 'web' && !desktop && !right && SNOWMAN_TITLES.includes(title);
  return (
    <View style={[styles.row, compact && styles.compactRow, style]}>
      <Text accessibilityRole="header" style={[T.h1, { color: c.text }]}>
        {title}
      </Text>
      {right}
      {snowman ? <TitleSnowman compact={compact} /> : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { height: px(S.titleHeight), flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  compactRow: { height: px(S.titleHeight - 12) },
}));
