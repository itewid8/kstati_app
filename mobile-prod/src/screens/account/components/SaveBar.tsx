import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';

/** Резерв высоты под плашку: сама она по содержимому — 69 (61 на узком экране), при 110% около 76 */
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
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  const saveOff = !canSave || busy;
  return (
    <View style={[styles.bar, narrow && styles.barNarrow, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Отмена"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onCancel}
        style={[styles.button, styles.cancel, narrow && styles.buttonNarrow, { marginBottom: bottomInset, backgroundColor: dark ? '#2c2e2e' : '#e7e7e0' }]}
      >
        <Text numberOfLines={1} style={[styles.label, narrow && styles.labelNarrow, { color: c.text }]}>Отмена</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saveLabel}
        accessibilityState={{ disabled: saveOff, busy }}
        disabled={saveOff}
        onPress={onSave}
        style={[styles.button, styles.save, narrow && styles.buttonNarrow, { marginBottom: bottomInset, backgroundColor: c.text, opacity: saveOff ? 0.5 : 1 }]}
      >
        <Text numberOfLines={1} style={[styles.label, narrow && styles.labelNarrow, { color: c.bg }]}>{saveLabel}</Text>
      </Pressable>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  bar: {
    paddingTop: px(10),
    paddingBottom: px(14),
    paddingHorizontal: px(18),
    borderTopWidth: S.hairline,
    flexDirection: 'row',
    gap: px(8),
  },
  barNarrow: { paddingTop: px(8), paddingBottom: px(8), paddingHorizontal: px(13) },
  button: { minWidth: 0, minHeight: hit(45), paddingHorizontal: px(8), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  buttonNarrow: { paddingHorizontal: px(6) },
  label: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 17, letterSpacing: -0.15 },
  labelNarrow: { fontSize: 13, lineHeight: 16 },
  /** Ширины 1 : 2.2 */
  cancel: { flexBasis: '31%' },
  save: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
}));
