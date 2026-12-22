/**
 * Смена пароля: текущий (если он есть — после входа через VK его нет), новый с оценкой надёжности и повтор.
 * Снизу ОТМЕНА / СОХРАНИТЬ. Презентационный экран.
 */
import { memo, useCallback, useRef } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, View, type TextInput } from 'react-native';
import { fonts, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { AccountPage } from './components/AccountMenu';
import { ErrorLine } from './components/ErrorLine';
import { Field } from './components/Field';
import { SaveBar } from './components/SaveBar';
import { STRENGTH_LABEL, type Strength } from './components/StrengthMeter';

export type PasswordScreenProps = {
  /** Есть текущий пароль — нужно ввести его */
  hasOld: boolean;
  old: string;
  password: string;
  repeat: string;
  strength: Strength;
  error?: string | null;
  canSave: boolean;
  busy?: boolean;
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onChangeOld?: (text: string) => void;
  onChangePassword?: (text: string) => void;
  onChangeRepeat?: (text: string) => void;
  onCancel?: () => void;
  onSave?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

/** До этой ширины окна включительно — узкие размеры макета */
const NARROW_WIDTH = 365;

/** Подпись поля и короткая подсказка справа */
function FieldHead({ label, hint, hintColor }: { label: string; hint?: string; hintColor?: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  return (
    <View style={[styles.head, narrow && styles.headNarrow]}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      {hint ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: hintColor ?? c.muted }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export const PasswordScreen = memo(function PasswordScreen(props: PasswordScreenProps) {
  const {
    hasOld,
    old,
    password,
    repeat,
    strength,
    error,
    canSave,
    busy = false,
    insets = NO_INSETS,
    onBack,
    onChangeOld,
    onChangePassword,
    onChangeRepeat,
    onCancel,
    onSave,
  } = props;
  const newRef = useRef<TextInput>(null);
  const repeatRef = useRef<TextInput>(null);
  const toNew = useCallback(() => newRef.current?.focus(), []);
  const toRepeat = useCallback(() => repeatRef.current?.focus(), []);
  const mismatch = repeat.length > 0 && !password.startsWith(repeat);
  const styles = useStyles();
  const { c } = useTheme();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  const ratio = password ? (strength + 1) / 3 : 0;
  const strengthColor = ratio < 0.5 ? c.red : ratio < 1 ? c.warn : c.success;
  const fieldStyle = [styles.field, narrow && styles.fieldNarrow];

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <AccountPage
        title={hasOld ? 'Сменить пароль' : 'Задать пароль'}
        insets={insets}
        onBack={onBack}
        footer={<SaveBar canSave={canSave} busy={busy} onCancel={onCancel} onSave={onSave} bottomInset={insets.bottom} />}
      >
        <Text style={[styles.note, styles.noteTop, { color: c.muted }]}>Используйте не меньше 8 символов. Избегайте простых сочетаний и повторов.</Text>

        {hasOld ? (
          <View style={fieldStyle}>
            <FieldHead label="Текущий пароль" />
            <Field
              personal
              framed
              accessibilityLabel="Текущий пароль"
              value={old}
              onChangeText={onChangeOld}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              autoFocus
              editable={!busy}
              returnKeyType="next"
              onSubmitEditing={toNew}
            />
          </View>
        ) : null}

        <View style={fieldStyle}>
          <FieldHead label="Новый пароль" hint={password ? STRENGTH_LABEL[strength] : undefined} hintColor={strengthColor} />
          <Field
            ref={newRef}
            personal
            framed
            accessibilityLabel="Новый пароль"
            value={password}
            onChangeText={onChangePassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            autoFocus={!hasOld}
            editable={!busy}
            returnKeyType="next"
            onSubmitEditing={toRepeat}
          />
          {/* Оценка уже названа словом в подписи — полосу от скринридера прячем */}
          <View
            style={[styles.track, { backgroundColor: c.hair }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: strengthColor }]} />
          </View>
        </View>

        <View style={fieldStyle}>
          <FieldHead label="Повторите пароль" hint={mismatch ? 'Не совпадает' : undefined} hintColor={c.red} />
          <Field
            ref={repeatRef}
            personal
            framed
            accessibilityLabel="Повторите пароль"
            value={repeat}
            onChangeText={onChangeRepeat}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            editable={!busy}
            invalid={mismatch}
            returnKeyType="done"
            onSubmitEditing={canSave && !busy ? onSave : undefined}
          />
        </View>

        <Text style={[styles.note, styles.noteBottom, { color: c.muted }]}>
          После сохранения на других устройствах понадобится повторный вход.
        </Text>
        <ErrorLine text={error} />
      </AccountPage>
    </KeyboardAvoidingView>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  root: { flex: 1 },
  note: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: -0.09 },
  noteTop: { marginTop: px(16) },
  noteBottom: { marginTop: px(15) },
  field: { marginTop: px(14) },
  fieldNarrow: { marginTop: px(9) },
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: px(8),
    marginBottom: px(6),
  },
  headNarrow: { marginBottom: px(4) },
  label: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 14, lineHeight: 20, letterSpacing: -0.2 },
  hint: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 12.5, lineHeight: 17 },
  track: { height: 4, borderRadius: 3, marginTop: px(8), overflow: 'hidden' },
  fill: { height: 4, borderRadius: 3 },
}));
