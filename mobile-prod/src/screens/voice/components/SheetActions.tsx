import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { PushButton } from '@/ui';
import type { SheetAction } from '../types';
import { spacing } from '@/ui/tokens';

type Props = { actions: readonly SheetAction[] };

/** Подпись целиком заглавными — в обычный регистр: «ТОЛЬКО 10 ОКТ» → «Только 10 окт»; остальные без изменений */
export const sentenceCase = (label: string) =>
  label === label.toUpperCase() ? label.toLowerCase().replace(/[a-zа-яё]/, (ch) => ch.toUpperCase()) : label;

/** Ряд кнопок окна высотой 46: «Отмена», «Изменить», «Сохранить» */
export const SheetActions = memo(function SheetActions({ actions }: Props) {
  return (
    <View style={styles.row}>
      {actions.map(({ key, label, tone = 'default', flex = 1, onPress }) => (
        <PushButton key={key} label={sentenceCase(label)} kind={tone === 'default' ? 'plain' : tone} onPress={onPress} style={{ flex }} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: spacing[8] } });
