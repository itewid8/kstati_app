/** Строка связанной записи: полоса раздела, название и пояснение; справа — «×» (убрать связь) или своя кнопка */
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { Icon, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { FoundRow } from './Found';

type Props = {
  row: LinkRow;
  onPress?: () => void;
  onRemove?: () => void;
  right?: ReactNode;
  last?: boolean;
  /** Действие нажатия для скринридера: «Открыть», «Связать с» */
  pressLabel?: string;
};

export const LinkRowView = memo(function LinkRowView({ row, onPress, onRemove, right, last, pressLabel }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const label = `${row.kind}: ${row.title}${row.meta ? `, ${row.match === 'meta' ? 'в подписи: ' : ''}${row.meta}` : ''}${row.snippet ? `, в описании: ${row.snippet}` : ''}`;
  return (
    <FoundRow kind={row.ref.type} label={row.kind} title={row.title} context={row.meta} snippet={row.snippet} words={row.words} last={last}
      onPress={onPress} accessibilityLabel={onPress && pressLabel ? `${pressLabel}: ${label}` : label}
      right={right ?? (onRemove ? (
        <View style={styles.side}>
          <Icon name="chevronRight" size={15} color={c.muted} />
          <View style={[styles.rule, { backgroundColor: c.hair }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Убрать связь с «${row.title}»`} onPress={onRemove} style={styles.remove}>
            <Icon name="close" size={14} color={c.muted} />
          </Pressable>
        </View>
      ) : undefined)} />
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  side: { flexDirection: 'row', alignItems: 'center' },
  rule: { width: StyleSheet.hairlineWidth, height: px(22), marginLeft: px(12) },
  remove: { width: hit(44), height: hit(44), marginRight: -px(4), alignItems: 'center', justifyContent: 'center' },
}));
