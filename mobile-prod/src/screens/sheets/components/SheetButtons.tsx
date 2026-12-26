import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { PushButton } from '@/ui';
import { spacing } from '@/ui/tokens';

export type SheetButtonTone = 'default' | 'primary' | 'danger';

export type SheetButton = {
  key: string;
  label: string;
  /** default — панель, primary — заливка цветом текста, danger — красная рамка и текст */
  tone?: SheetButtonTone;
  /** Доля ширины (по умолчанию 1; главная — 1.3) */
  flex?: number;
  disabled?: boolean;
  onPress?: () => void;
};

type Props = { buttons: readonly SheetButton[] };

/** Нижний ряд окна высотой от 46: «Закрыть», «Отмена» + главное действие; удаление — красная рамка и текст */
export const SheetButtons = memo(function SheetButtons({ buttons }: Props) {
  return (
    <View style={styles.row}>
      {buttons.map(({ key, label, tone = 'default', flex = 1, disabled = false, onPress }) => (
        <PushButton
          key={key}
          name={label}
          label={label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label}
          kind={tone === 'primary' || tone === 'danger' ? tone : 'plain'}
          disabled={disabled || !onPress}
          onPress={onPress}
          style={{ flex }}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: spacing[8] } });
