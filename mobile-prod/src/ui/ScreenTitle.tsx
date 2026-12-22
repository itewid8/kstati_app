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
  /** Высота строки заголовка уменьшена на 12 px */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Заголовок основной вкладки */
export const ScreenTitle = memo(function ScreenTitle({ title, right, compact, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.row, compact && styles.compactRow, style]}>
      <Text accessibilityRole="header" style={[T.h1, { color: c.text }]}>
        {title}
      </Text>
      {right}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { height: px(S.titleHeight), flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  compactRow: { height: px(S.titleHeight - 12) },
}));
