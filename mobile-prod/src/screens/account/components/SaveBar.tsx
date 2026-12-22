import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, space, useTheme } from '@/ui';

/** Плашка 76px над линией: кнопки 44px с полями 16 (как в окнах редактирования) */
export const SAVE_BAR = 76;
const BUTTON = 44;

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
  const saveOff = !canSave || busy;
  return (
    <View style={[styles.bar, { height: SAVE_BAR + S.hairline + bottomInset, paddingBottom: 16 + bottomInset, backgroundColor: c.bg, borderTopColor: c.hair }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Отмена"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onCancel}
        style={[styles.button, styles.cancel, { borderColor: c.hair, backgroundColor: c.panel }]}
      >
        <Text style={[styles.label, { color: c.text }]}>Отмена</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saveLabel}
        accessibilityState={{ disabled: saveOff, busy }}
        disabled={saveOff}
        onPress={onSave}
        style={[styles.button, styles.save, { borderColor: c.text, backgroundColor: c.text, opacity: saveOff ? 0.4 : 1 }]}
      >
        <Text style={[styles.label, { color: c.bg }]}>{saveLabel}</Text>
      </Pressable>
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  bar: {
    paddingTop: px(16),
    paddingHorizontal: px(space.side),
    borderTopWidth: S.hairline,
    flexDirection: 'row',
    gap: px(8),
  },
  button: { height: BUTTON, borderWidth: S.hairline, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  /** 1 : 1.6 от основы 15px — как УДАЛИТЬ / СОХРАНИТЬ в окнах редактирования (EditorScaffold) */
  cancel: { flexGrow: 1, flexShrink: 1, flexBasis: 15 },
  save: { flexGrow: 1, flexShrink: 1, flexBasis: 15 },
}));
