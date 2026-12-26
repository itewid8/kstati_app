/**
 * Название темы или заметки: пока не правят — одной строкой (очень длинное — с многоточием), нажатие — поле ввода
 * с курсором в конце. Пустое и новое — сразу поле. Enter (клавиша «Далее») — дальше, к тексту (onNext).
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { useInputColors, useTheme } from '@/ui';
import { spacing } from '@/ui/tokens';

/** В вебе ref поля — сам <input> */
type WebInput = { value: string; setSelectionRange?: (start: number, end: number) => void };

type Props = {
  value: string;
  /** Без onChange — только показывается */
  onChange?: (value: string) => void;
  onNext?: () => void;
  autoFocus?: boolean;
  placeholder: string;
  maxLength: number;
  textStyle: StyleProp<TextStyle>;
};

export const TitleField = memo(function TitleField({ value, onChange, onNext, autoFocus, placeholder, maxLength, textStyle }: Props) {
  const { c } = useTheme();
  const ic = useInputColors();
  const [editing, setEditing] = useState(!!autoFocus);
  const input = useRef<TextInput>(null);
  const editable = !!onChange;
  // Браузер при автофокусе может поставить курсор в начало — переносим в конец, как на телефоне
  useEffect(() => {
    if (Platform.OS !== 'web' || !editing) return;
    const el = input.current as unknown as WebInput | null;
    el?.setSelectionRange?.(el.value.length, el.value.length);
  }, [editing]);
  if (editable && (editing || !value)) {
    return (
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => onChange?.(t.replace(/\s*\n\s*/g, ' '))}
        autoFocus={editing}
        // Пустое поле показано и без правки: после первой буквы оно не должно закрыться
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        maxLength={maxLength}
        returnKeyType="next"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={onNext}
        selectionColor={ic.selectionColor}
        cursorColor={ic.cursorColor}
        style={[textStyle, styles.input, WEB_INPUT, { color: c.text }]}
      />
    );
  }
  return (
    <Pressable accessibilityRole={editable ? 'button' : 'header'} accessibilityLabel={value} disabled={!editable} onPress={() => setEditing(true)}>
      <Text numberOfLines={1} ellipsizeMode="tail" style={[textStyle, styles.text, { color: c.text }]}>
        {value}
      </Text>
    </Pressable>
  );
});

/** Без системной рамки браузера; в типах React Native значения 'none' нет */
const WEB_INPUT = Platform.OS === 'web' ? ({ width: '100%', minWidth: 0, outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = StyleSheet.create({
  input: { padding: 0, margin: 0, includeFontPadding: false, paddingRight: spacing[2] },
  /** Хвост последней буквы при отрицательном межбуквенном не срезается */
  text: { includeFontPadding: false, paddingRight: spacing[2] },
});
