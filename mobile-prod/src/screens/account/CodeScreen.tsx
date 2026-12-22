/**
 * Код из письма (C-Code): шаг регистрации и сброса пароля после ввода почты.
 * Шесть ячеек кода, повторная отправка с обратным отсчётом, переход ко входу.
 * Презентационный экран: код, отсчёт и ошибка — пропсами, проверка и отправка — у вызывающего.
 */
import { memo } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, fonts, useTheme } from '@/ui';
import { CodeCells } from './components/CodeCells';

export type CodeScreenProps = {
  /** Куда ушло письмо */
  email: string;
  /** Сценарий: подпись шага в шапке */
  mode?: 'register' | 'reset';
  /** Введённые цифры (0…length) */
  code: string;
  length?: number;
  /** Код не подошёл: цифры красные, ряд вздрагивает */
  error?: boolean;
  /** Текст ошибки сервера под кодом */
  errorText?: string | null;
  /** Секунд до повторной отправки; 0 — можно отправить */
  resendIn: number;
  /** Идёт проверка или отправка: ввод и кнопки неактивны */
  busy?: boolean;
  autoFocus?: boolean;
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  /** Цифры без лишних символов, не длиннее length. Полный код вызывающий проверяет сам */
  onChangeCode?: (digits: string) => void;
  onResend?: () => void;
  /** «Вернуться ко входу» */
  onLogin?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

/** 42 → «0:42» */
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export const CodeScreen = memo(function CodeScreen(props: CodeScreenProps) {
  const compact = useWindowDimensions().width <= 355;
  const {
    email,
    code,
    length = 6,
    mode = 'register',
    error = false,
    errorText,
    resendIn,
    busy = false,
    autoFocus = true,
    insets = NO_INSETS,
    onBack,
    onChangeCode,
    onResend,
    onLogin,
  } = props;
  const { c } = useTheme();
  const waiting = resendIn > 0;
  const canResend = !waiting && !busy && !!onResend;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}
    >
      <ScrollView
        style={styles.screen}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: compact ? 18 : 24, paddingBottom: insets.bottom + 18 }}
      >
        <View style={[styles.top, compact && styles.topCompact]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack} style={styles.back}>
            <Icon name="back" color={c.text} size={20} />
            <Text style={[styles.backText, { color: c.text }]}>Назад</Text>
          </Pressable>
          <View style={styles.step}>
            <Text style={[styles.stepText, { color: c.muted }]}>{mode === 'reset' ? 'Восстановление' : 'Регистрация'}</Text>
            <Text style={[styles.stepCount, { color: c.muted }]}>2 из 3</Text>
          </View>
        </View>

        <Text accessibilityRole="header" style={[styles.title, compact && styles.titleCompact, { color: c.text }]}>
          Код из письма
        </Text>
        <Text style={[styles.description, compact && styles.descriptionCompact, { color: c.muted }]}>
          {`Введите ${length} цифр из письма на адрес`}
        </Text>
        <Text style={[styles.email, { color: c.text }]}>{email}</Text>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.change}>
          <Text style={[styles.changeText, { color: c.accent }]}>Изменить почту</Text>
        </Pressable>

        <View style={styles.code}>
          <CodeCells value={code} onChange={onChangeCode} length={length} error={error} editable={!busy} autoFocus={autoFocus} />
        </View>

        {errorText ? (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: c.red }]}>
            {errorText}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={waiting ? `Отправить ещё раз через ${resendIn} с` : 'Отправить ещё раз'}
          accessibilityState={{ disabled: !canResend }}
          disabled={!canResend}
          onPress={onResend}
          style={styles.resend}
        >
          <Text style={[styles.resendText, { color: canResend ? c.accent : c.muted }]}>
            {waiting ? `Отправить ещё раз через ${clock(resendIn)}` : 'Отправить ещё раз'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          onPress={onLogin}
          disabled={busy}
          style={styles.login}
        >
          <Text style={[styles.loginText, { color: c.accent }]}>Вернуться ко входу</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
});

/** Варианты Compact — для ширины до 355 */
const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { marginTop: 6, minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  topCompact: { marginTop: 1, minHeight: 52 },
  back: { minHeight: 44, marginLeft: -6, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  step: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepText: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  stepCount: { fontFamily: fonts.mono500, fontSize: 12 },
  title: { marginTop: 12, fontFamily: fonts.sans600, fontSize: 32, lineHeight: 36, letterSpacing: -1.2 },
  titleCompact: { fontSize: 28, lineHeight: 31 },
  description: { marginTop: 10, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 22, letterSpacing: -0.19 },
  descriptionCompact: { fontSize: 14, lineHeight: 20 },
  email: { marginTop: 4, fontFamily: fonts.sans600, fontSize: 15, lineHeight: 21, letterSpacing: -0.19 },
  change: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  changeText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  code: { marginTop: 12 },
  error: { marginTop: 12, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  resend: { marginTop: 10, minHeight: 46, alignSelf: 'flex-start', justifyContent: 'center' },
  resendText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20, letterSpacing: -0.19, fontVariant: ['tabular-nums'] },
  login: { marginTop: 8, minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
  loginText: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 20, letterSpacing: -0.19 },
});
