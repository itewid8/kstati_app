import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { size as S, space, useTheme } from '@/ui';
import { WideButton } from './WideButton';
import { spacing, radius } from '@/ui/tokens';

/** Резерв высоты под плашку: кнопки 46 и поля 14 */
export const SAVE_BAR = 76;

type Props = {
  /** Есть что сохранить: иначе «Сохранить» бледная и не нажимается */
  canSave: boolean;
  /** Идёт сохранение: обе кнопки неактивны */
  busy?: boolean;
  /** «Сохранить» по умолчанию; «Создать», «Вступить» */
  saveLabel?: string;
  bottomInset?: number;
  onCancel?: () => void;
  onSave?: () => void;
};

/**
 * Нижняя плашка страниц профиля и настроек: ОТМЕНА (без изменений назад) и СОХРАНИТЬ (залита).
 * Стоит в колонке страницы последней — клавиатура поднимает её вместе со страницей
 */
export const SaveBar = memo(function SaveBar({ canSave, busy = false, saveLabel = 'Сохранить', bottomInset = 0, onCancel, onSave }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: c.bg, borderTopColor: c.hair }]}>
      <WideButton label="Отмена" variant="outline" disabled={busy} onPress={onCancel} style={[styles.button, { marginBottom: bottomInset }]} />
      <WideButton label={saveLabel} disabled={!canSave || busy} onPress={onSave} style={[styles.button, { marginBottom: bottomInset }]} />
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  bar: { paddingVertical: px(spacing[14]), paddingHorizontal: space.side, borderTopWidth: S.hairline, flexDirection: 'row', gap: px(spacing[8]) },
  button: { flex: 1, borderRadius: radius.control, minWidth: 0 },
}));
