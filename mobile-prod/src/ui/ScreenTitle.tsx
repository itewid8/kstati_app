import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { size as S, type as T } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  title: string;
  /** Справа, прижато к низу строки (переключатель вида) */
  right?: ReactNode;
  /** Компактный заголовок списка 19/24, строка ниже на 12 */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Заголовок экрана 40/42 */
export const ScreenTitle = memo(function ScreenTitle({ title, right, compact, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, compact && styles.compactRow, style]}>
      {/* Без numberOfLines: при letterSpacing −2 обрезка по рамке текста срезает хвост последней буквы */}
      <Text accessibilityRole="header" style={[T.h1, compact && styles.compactTitle, { color: c.text }]}>
        {title}
      </Text>
      {right}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { height: px(S.titleHeight), flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  compactRow: { height: px(S.titleHeight - 12) },
  compactTitle: { fontSize: 19, lineHeight: 24, letterSpacing: -0.4 },
}));
