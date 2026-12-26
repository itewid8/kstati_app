import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { BottomSheet } from './BottomSheet';
import { size as S, fonts, type as T, spacing, radius, controlSize } from './tokens';
import { useTheme } from './useTheme';
import { useInputColors } from './inputColors';

type Props = {
  visible: boolean;
  /** Текст при открытии */
  value: string;
  /** Описание — несколько строк, можно сохранить пустым; одна строка (название) — только непустой */
  multiline?: boolean;
  maxLength?: number;
  /** Заголовок над полем */
  title?: string;
  /** Подпись кнопки вместо «СОХРАНИТЬ» */
  submitLabel?: string;
  /** Нижний отступ safe area (когда клавиатура закрыта) */
  bottomInset?: number;
  /** Текст без пробелов по краям */
  onSubmit: (text: string) => void;
  onClose: () => void;
};

/**
 * Окно ввода текста поверх экрана: поле Geist 15 в рамке 1.5px и кнопки ОТМЕНА / СОХРАНИТЬ.
 * Для названия дела, описания, переименования группы. Отдельное окно (Modal) — клавиатура поднимает его целиком
 */
export const InputSheet = memo(function InputSheet({ visible, value, multiline = false, maxLength, title, submitLabel = 'Сохранить', bottomInset = 0, onSubmit, onClose }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  const [text, setText] = useState(value);
  // Каждое открытие начинается с переданного текста
  useEffect(() => {
    if (visible) setText(value);
  }, [visible, value]);

  const trimmed = text.trim();
  const canSave = multiline || trimmed.length > 0;
  const save = () => {
    if (canSave) onSubmit(trimmed);
  };

  return (
    <Modal transparent visible={visible} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <BottomSheet visible onClose={onClose} bottomInset={bottomInset}>
          {title ? <Text style={[T.section, { color: c.muted }]}>{title}</Text> : null}
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline={multiline}
            maxLength={maxLength}
            textAlignVertical={multiline ? 'top' : 'center'}
            returnKeyType={multiline ? 'default' : 'done'}
            submitBehavior={multiline ? 'newline' : 'submit'}
            onSubmitEditing={multiline ? undefined : save}
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            accessibilityLabel="Текст"
            style={[styles.input, multiline && styles.multiline, { borderColor: c.border, backgroundColor: c.panel, color: c.text }]}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Отмена"
              onPress={onClose}
              style={[styles.button, { borderColor: c.border, backgroundColor: c.panel }]}
            >
              <Text style={[T.action, { color: c.text }]}>Отмена</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={submitLabel}
              accessibilityState={{ disabled: !canSave }}
              disabled={!canSave}
              onPress={save}
              style={[styles.button, styles.primary, { borderColor: c.border, backgroundColor: c.text, opacity: canSave ? 1 : 0.4 }]}
            >
              <Text style={[T.action, { color: c.bg }]}>{submitLabel}</Text>
            </Pressable>
          </View>
        </BottomSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fill: { flex: 1 },
  input: {
    borderRadius: radius.control,
    borderWidth: S.border,
    paddingHorizontal: px(spacing[12]),
    paddingVertical: px(spacing[11]),
    fontFamily: fonts.sans400,
    fontSize: 15,
    lineHeight: 20,
  },
  multiline: { minHeight: 112, maxHeight: 240 },
  actions: { flexDirection: 'row', gap: px(spacing[8]), height: hit(controlSize[44]) },
  button: { flex: 1, borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  primary: { flex: 1 },
}));
