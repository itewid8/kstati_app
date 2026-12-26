/** Строка связанной записи: полоса раздела, название и пояснение; справа — «×» (убрать связь) или своя кнопка */
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { Icon, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { FoundRow } from './Found';
import { controlSize } from '@/ui/tokens';

type Props = {
  row: LinkRow;
  onPress?: () => void;
  onRemove?: () => void;
  right?: ReactNode;
  first?: boolean;
  /** Действие нажатия для скринридера: «Открыть», «Связать с» */
  pressLabel?: string;
};

export const LinkRowView = memo(function LinkRowView({ row, onPress, onRemove, right, first, pressLabel }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const label = `${row.kind}: ${row.title}${row.meta ? `, ${row.match === 'meta' ? 'в подписи: ' : ''}${row.meta}` : ''}${row.snippet ? `, в описании: ${row.snippet}` : ''}`;
  return (
    <FoundRow kind={row.ref.type} label={row.kind} title={row.title} context={row.meta} snippet={row.snippet} words={row.words} first={first}
      onPress={onPress} accessibilityLabel={onPress && pressLabel ? `${pressLabel}: ${label}` : label}
      right={right ?? (onRemove ? (
        <View style={styles.side}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Убрать связь с «${row.title}»`} onPress={onRemove} style={styles.remove}>
            <Icon name="close" size={14} color={c.muted} />
          </Pressable>
        </View>
      ) : undefined)} />
  );
});

const useStyles = createDensityStyles(({ hit }) => StyleSheet.create({
  side: { flexDirection: 'row', alignItems: 'center' },
  remove: { width: hit(controlSize[44]), height: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
}));
