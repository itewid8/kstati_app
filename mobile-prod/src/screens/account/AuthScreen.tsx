/**
 * Вход и регистрация (кроме кода из письма — это CodeScreen):
 *   login — почта и пароль; register / reset, шаг email — почта; шаг password — имя (регистрация), пароль и повтор.
 * Презентационный экран: поля, оценка пароля и ошибка — пропсами, отправка — у вызывающего.
 */
import { memo, useCallback, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { TextInput } from 'react-native';
import { Icon, fonts, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import type { PageInsets } from './components/AccountPage';
import { Field } from './components/Field';
import { STRENGTH_LABEL, StrengthMeter, type Strength } from './components/StrengthMeter';
import { WelcomeBanner } from './components/WelcomeBanner';
import { WideButton } from './components/WideButton';

export type AuthMode = 'login' | 'register' | 'reset';
/** Шаги регистрации и сброса без кода */
export type AuthStep = 'email' | 'password';

export type AuthScreenProps = {
  mode: AuthMode;
  step: AuthStep;
  email: string;
  password: string;
  repeat: string;
  name: string;
  strength: Strength;
  /** Можно нажать главную кнопку */
  canSubmit: boolean;
  busy?: boolean;
  error?: string | null;
  /** «Забыли пароль» (без сервера — нет) */
  canReset?: boolean;
  /** Вход через VK ID */
  vk?: boolean;
  insets?: PageInsets;

  onBack?: () => void;
  onChangeEmail?: (text: string) => void;
  onChangePassword?: (text: string) => void;
  onChangeRepeat?: (text: string) => void;
  onChangeName?: (text: string) => void;
  onSubmit?: () => void;
  onForgot?: () => void;
  onVk?: () => void;
  /** Вход ↔ регистрация */
  onSwitch?: () => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

function titleOf(mode: AuthMode, step: AuthStep): string {
  if (mode === 'login') return 'Вход';
  if (mode === 'register') return step === 'email' ? 'Создать аккаунт' : 'Имя и пароль';
  return step === 'email' ? 'Забыли пароль?' : 'Новый пароль';
}

function introOf(mode: AuthMode, step: AuthStep): string | null {
  if (mode === 'login' || step !== 'email') return null;
  return mode === 'register'
    ? 'На эту почту придёт код для подтверждения адреса.'
    : 'Укажите почту аккаунта. Пришлём код, чтобы вы могли задать новый пароль.';
}

function submitLabel(mode: AuthMode, step: AuthStep): string {
  if (mode === 'login') return 'Войти';
  if (step === 'email') return 'Получить код';
  return mode === 'register' ? 'Создать аккаунт' : 'Сохранить и войти';
}

/** Подпись над полем; right — ссылка или оценка пароля в той же строке */
function AuthSection({ title, top = 12, right, children }: { title: string; top?: number; right?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={{ marginTop: top }}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: c.text }]}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Зона нажатия 44, в раскладке занимает 26 */
function AuthLink({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress?: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, { color: c.accent }]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  backText: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  progress: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  progressText: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  count: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 18 },
  title: { fontFamily: fonts.sans600, fontSize: 32, lineHeight: 36, letterSpacing: -1.2 },
  titleSmall: { fontSize: 28, lineHeight: 31 },
  intro: { marginTop: px(10), fontFamily: fonts.sans400, fontSize: 15, lineHeight: 22 },
  introSmall: { fontSize: 14, lineHeight: 20 },
  labelRow: { minHeight: 24, marginBottom: px(5), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, letterSpacing: -0.12 },
  link: { minHeight: 44, marginVertical: -9, justifyContent: 'center' },
  linkText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  meter: { marginTop: px(8) },
  error: { marginTop: px(16), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  button: { minHeight: hit(51), borderRadius: 9, paddingHorizontal: px(12), alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  vk: { marginTop: px(10) },
  footer: { marginTop: px(10), minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 5 },
  footerText: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 18 },
}));

export const AuthScreen = memo(function AuthScreen(props: AuthScreenProps) {
  const {
    mode,
    step,
    email,
    password,
    repeat,
    name,
    strength,
    canSubmit,
    busy = false,
    error,
    canReset = true,
    vk = false,
    insets = NO_INSETS,
    onBack,
    onChangeEmail,
    onChangePassword,
    onChangeRepeat,
    onChangeName,
    onSubmit,
    onForgot,
    onVk,
    onSwitch,
  } = props;
  const passwordRef = useRef<TextInput>(null);
  const repeatRef = useRef<TextInput>(null);
  const toPassword = useCallback(() => passwordRef.current?.focus(), []);
  const toRepeat = useCallback(() => repeatRef.current?.focus(), []);
  const submit = canSubmit && !busy ? onSubmit : undefined;
  const login = mode === 'login';
  const mismatch = repeat.length > 0 && !password.startsWith(repeat);
  const styles = useStyles();
  const { c } = useTheme();
  const small = useWindowDimensions().width <= 355;
  const welcome = login || (mode === 'register' && step === 'email');
  const firstTop = small ? 14 : 18;
  const intro = introOf(mode, step);
  const errorText = mismatch ? 'Пароли не совпадают' : error;

  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}
    >
      {welcome ? <WelcomeBanner /> : null}
      <View style={{ paddingHorizontal: small ? 18 : 24, paddingTop: welcome ? (small ? 16 : 20) : small ? 1 : 6 }}>
      {!welcome ? (
        <View style={[styles.top, { minHeight: small ? 52 : 64, marginBottom: 12 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack} style={styles.back}>
            <Icon name="back" size={20} color={c.text} />
            <Text style={[styles.backText, { color: c.text }]}>Назад</Text>
          </Pressable>
          <View style={styles.progress}>
            <Text style={[styles.progressText, { color: c.muted }]}>{mode === 'register' ? 'Регистрация' : 'Восстановление'}</Text>
            <Text style={[styles.count, { color: c.muted }]}>{step === 'email' ? '1 из 3' : '3 из 3'}</Text>
          </View>
        </View>
      ) : null}
      <Text accessibilityRole="header" style={[styles.title, small && styles.titleSmall, { color: c.text }]}>{titleOf(mode, step)}</Text>
      {intro ? <Text style={[styles.intro, small && styles.introSmall, { color: c.muted }]}>{intro}</Text> : null}

      {login ? (
        <>
        <AuthSection title="Почта" top={firstTop}>
          <Field
            auth
            accessibilityLabel="Почта"
            value={email}
            onChangeText={onChangeEmail}
            placeholder="name@example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            editable={!busy}
            returnKeyType="next"
            onSubmitEditing={toPassword}
          />
        </AuthSection>
        <AuthSection
          title="Пароль"
          top={canReset ? 17 : 12}
          right={canReset ? <AuthLink label="Забыли пароль?" disabled={busy} onPress={onForgot} /> : null}
        >
          <Field
            ref={passwordRef}
            auth
            accessibilityLabel="Пароль"
            value={password}
            onChangeText={onChangePassword}
            placeholder="Введите пароль"
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
        </AuthSection>
        </>
      ) : null}

      {!login && step === 'email' ? (
        <AuthSection title="Почта" top={firstTop}>
          <Field
            auth
            accessibilityLabel="Почта"
            value={email}
            onChangeText={onChangeEmail}
            placeholder="name@example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            autoFocus
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
        </AuthSection>
      ) : null}

      {!login && step === 'password' ? (
        <>
          {mode === 'register' ? (
            <AuthSection title="Имя" top={firstTop}>
              <Field
                auth
                accessibilityLabel="Имя"
                value={name}
                onChangeText={onChangeName}
                placeholder="Как вас называть?"
                autoComplete="name"
                textContentType="givenName"
                maxLength={40}
                autoFocus
                editable={!busy}
                returnKeyType="next"
                onSubmitEditing={toPassword}
              />
            </AuthSection>
          ) : null}
          <AuthSection
            title={mode === 'reset' ? 'Новый пароль' : 'Пароль'}
            top={mode === 'reset' ? firstTop : 12}
            right={password ? <Text style={[styles.progressText, { color: c.muted }]}>{STRENGTH_LABEL[strength]}</Text> : null}
          >
            <Field
              ref={passwordRef}
              auth
              accessibilityLabel={mode === 'reset' ? 'Новый пароль' : 'Пароль'}
              value={password}
              onChangeText={onChangePassword}
              placeholder="Придумайте пароль"
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              autoFocus={mode === 'reset'}
              editable={!busy}
              returnKeyType="next"
              onSubmitEditing={toRepeat}
            />
            {password ? <View style={styles.meter}><StrengthMeter strength={strength} /></View> : null}
          </AuthSection>
          <AuthSection title="Повторите пароль">
            <Field
              ref={repeatRef}
              auth
              accessibilityLabel="Повторите пароль"
              value={repeat}
              onChangeText={onChangeRepeat}
              placeholder="Ещё раз"
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!busy}
              invalid={mismatch}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </AuthSection>
        </>
      ) : null}

      {errorText ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: c.red }]}>{errorText}</Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSubmit || busy, busy }}
        disabled={!canSubmit || busy}
        onPress={onSubmit}
        style={[styles.button, { marginTop: small ? 19 : 23, backgroundColor: c.text, opacity: busy ? 0.76 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: c.bg }]}>{submitLabel(mode, step)}</Text>
      </Pressable>
      {login && vk ? (
        <View style={styles.vk}>
          <WideButton label="Войти через VK ID" variant="outline" disabled={busy} onPress={onVk} />
        </View>
      ) : null}
      {mode !== 'reset' || step === 'password' ? <View style={styles.footer}>
        {welcome ? <Text style={[styles.footerText, { color: c.muted }]}>{login ? 'Нет аккаунта?' : 'Уже есть аккаунт?'}</Text> : null}
        <AuthLink label={login ? 'Создать аккаунт' : welcome ? 'Войти' : 'Вернуться ко входу'} disabled={busy} onPress={onSwitch} />
      </View> : null}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
});
