import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Marquee, size as S, useTheme } from '@/ui';
import { accountText, useAccountPalette } from './accountTheme';
import { spacing } from '@/ui/tokens';

type Props = {
  label: string;
  /** Подпись под названием «ЗА 2 Ч · НАКАНУНЕ В 20:00» */
  meta?: string;
  /** Значение справа «САНЯ», «ПАРА · 2» */
  value?: string;
  /** Второстепенное значение («О приложении») */
  smallValue?: boolean;
  /** Шеврон «перейти» справа (по умолчанию есть) */
  chevron?: boolean;
  /** Своё содержимое справа (образцы цвета) */
  right?: ReactNode;
  /** Красное название — удаление */
  danger?: boolean;
  /** Линия сверху (нет у первой строки без шапки) */
  divider?: boolean;
  /** Подпись для экранного диктора, по умолчанию label */
  accessibilityLabel?: string;
  onPress?: () => void;
};

/** Строка настроек 46px: название, значение, шеврон */
export const AccountRow = memo(function AccountRow({
  label,
  meta,
  value,
  smallValue,
  chevron = true,
  right,
  danger,
  divider = true,
  accessibilityLabel,
  onPress,
}: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const pal = useAccountPalette();
  const ink = danger ? pal.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, { backgroundColor: c.panel }, divider && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}
    >
      {meta ? (
        <View style={styles.main}>
          <Marquee style={[accountText.rowLabelTight, { color: ink }]}>
            {label}
          </Marquee>
          <Marquee style={[accountText.rowMeta, { color: c.muted }]}>
            {meta}
          </Marquee>
        </View>
      ) : (
        <Marquee style={[accountText.rowLabel, styles.label, { color: ink }]}>
          {label}
        </Marquee>
      )}
      {value ? (
        <Marquee style={[smallValue ? accountText.rowValueSmall : accountText.rowValue, styles.value, { color: c.muted }]}>
          {value}
        </Marquee>
      ) : null}
      {right}
      {chevron ? <Icon name="chevronRight" size={12} color={c.muted} strokeWidth={2.2} /> : null}
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { minHeight: hit(S.row), paddingVertical: px(spacing[4]), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  label: { flex: 1, minWidth: 0 },
  main: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  /** Длинное значение не вытесняет название */
  value: { flexShrink: 1, maxWidth: '55%' },
}));
