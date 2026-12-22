/**
 * Вход и регистрация (кроме кода из письма — это CodeScreen):
 *   login — почта и пароль; register / reset, шаг email — почта; шаг password — имя (регистрация), пароль и повтор.
 * Поля, оценка пароля и ошибка сервера — пропсами, отправка — у вызывающего; здесь только локальная проверка полей.
 */
import { memo, useCallback, useRef, useState, type ComponentPropsWithoutRef, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { TextInput } from 'react-native';
import { Icon, fonts, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import type { PageInsets } from './components/AccountPage';
import { Field } from './components/Field';
import type { Strength } from './components/StrengthMeter';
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
  /** Можно отправить форму; кнопка нажимается и без этого, чтобы показать ошибки */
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

/** Порядок полей на экране: по нему ищем первое неверное */
const FIELD_ORDER = ['email', 'name', 'password', 'repeat'] as const;
type FieldName = (typeof FIELD_ORDER)[number];
type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MISMATCH = 'Пароли не совпадают';
const STRENGTH_TEXT = ['Слабый', 'Средний', 'Надёжный'] as const;

type FormValues = Pick<AuthScreenProps, 'mode' | 'step' | 'email' | 'name' | 'password' | 'repeat' | 'strength'>;

/** Ошибки только тех полей, которые видны в этом режиме и шаге */
function validate({ mode, step, email, name, password, repeat, strength }: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const login = mode === 'login';

  if (login || step === 'email') {
    const address = email.trim();
    if (!address) errors.email = 'Укажите почту.';
    else if (!EMAIL_RE.test(address)) errors.email = 'Проверьте адрес. Например, name@example.com.';
  }
  if (login) {
    if (!password) errors.password = 'Введите пароль.';
    return errors;
  }
  if (step === 'password') {
    if (mode === 'register' && !name.trim()) errors.name = 'Введите имя.';

    if (!password) errors.password = 'Придумайте пароль.';
    else if (password.length < MIN_PASSWORD) errors.password = 'Нужно хотя бы 8 символов.';
    else if (strength === 0) errors.password = 'Выберите более сложный пароль без имени и адреса почты.';

    if (!repeat) errors.repeat = 'Повторите пароль.';
    else if (repeat !== password) errors.repeat = MISMATCH;
  }
  return errors;
}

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

/** Подпись над полем; right — ссылка в той же строке */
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
function AuthLink({ label, disabled, onPress, inline }: { label: string; disabled?: boolean; onPress?: () => void; inline?: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.link, inline && { marginVertical: -9 }]}>
      <Text style={[styles.linkText, !inline && { fontFamily: fonts.sans600 }, { color: c.accent }]}>{label}</Text>
    </Pressable>
  );
}

type AuthFieldProps = ComponentPropsWithoutRef<typeof Field> & {
  title: string;
  top?: number;
  right?: ReactNode;
  error?: string;
  inputRef?: Ref<TextInput>;
  /** Содержимое между полем и ошибкой */
  children?: ReactNode;
};

/** Поле с подписью и своей ошибкой */
function AuthField({ title, top, right, error, inputRef, children, ...field }: AuthFieldProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <AuthSection title={title} top={top} right={right}>
      <Field {...field} ref={inputRef} auth accessibilityLabel={title} invalid={Boolean(error)} />
      {children}
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.fieldError, { color: c.red }]}>{error}</Text>
      ) : null}
    </AuthSection>
  );
}

/** Шкала и подпись под новым паролем: место занято всегда, поэтому форма не прыгает при наборе */
function PasswordStrength({ strength, filled }: { strength: Strength; filled: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  const color = [c.red, c.warn, c.success][strength];
  return (
    <>
      <View style={[styles.meter, { backgroundColor: c.alt }]}>
        <View style={[styles.meterFill, { width: filled ? `${((strength + 1) / 3) * 100}%` : 0, backgroundColor: color }]} />
      </View>
      <View style={styles.meterRow}>
        <Text style={[styles.progressText, { color: c.muted }]}>От 8 символов</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.strengthText, { color }]}>{filled ? STRENGTH_TEXT[strength] : ''}</Text>
      </View>
    </>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { minHeight: 44, marginLeft: -6, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  progress: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  progressText: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  count: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 18 },
  title: { fontFamily: fonts.sans600, fontSize: 32, lineHeight: 36, letterSpacing: -1.2 },
  titleSmall: { fontSize: 28, lineHeight: 31 },
  intro: { marginTop: px(10), fontFamily: fonts.sans400, fontSize: 15, lineHeight: 22 },
  introSmall: { fontSize: 14, lineHeight: 20 },
  labelRow: { minHeight: 24, marginBottom: px(5), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18, letterSpacing: -0.12 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, letterSpacing: -0.19 },
  // Отступы без px(): от поля до низа ряда ровно 36
  meter: { marginTop: 8, height: 4, borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: 4, borderRadius: 3 },
  meterRow: { marginTop: 6, minHeight: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  strengthText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  fieldError: { marginTop: 7, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  error: { marginTop: px(16), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  button: { minHeight: hit(51), borderRadius: 9, paddingHorizontal: px(12), alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  vk: { marginTop: px(10) },
  footer: { marginTop: px(10), minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  footerText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, letterSpacing: -0.19 },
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
  const emailRef = useRef<TextInput>(null);
  const nameRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const repeatRef = useRef<TextInput>(null);
  const toPassword = useCallback(() => passwordRef.current?.focus(), []);
  const toRepeat = useCallback(() => repeatRef.current?.focus(), []);

  const [errors, setErrors] = useState<FieldErrors>({});
  // Другой режим или шаг — другая форма: сбрасываем ошибки до отрисовки, чтобы старые не мелькнули
  const formKey = `${mode}:${step}`;
  const [errorsKey, setErrorsKey] = useState(formKey);
  if (errorsKey !== formKey) {
    setErrorsKey(formKey);
    setErrors({});
  }

  const change = (field: FieldName, handler?: (text: string) => void) => (text: string) => {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      // Несовпадение зависит и от первого пароля
      if (field === 'password' && prev.repeat === MISMATCH) delete next.repeat;
      return next;
    });
    handler?.(text);
  };

  const checkOnBlur = (field: FieldName) => () => {
    if (busy || !props[field]) return;
    const message = validate(props)[field];
    if (message) setErrors((prev) => ({ ...prev, [field]: message }));
  };

  const submit = () => {
    if (busy) return;
    const next = validate({ mode, step, email, name, password, repeat, strength });
    setErrors(next);
    const first = FIELD_ORDER.find((field) => next[field]);
    if (first) {
      const refs = { email: emailRef, name: nameRef, password: passwordRef, repeat: repeatRef };
      // После submit с клавиатуры поле ещё теряет фокус — возвращаем его следующим кадром
      requestAnimationFrame(() => refs[first].current?.focus());
      return;
    }
    if (canSubmit) onSubmit?.();
  };

  const login = mode === 'login';
  const mismatch = repeat.length > 0 && !password.startsWith(repeat);
  const styles = useStyles();
  const { c } = useTheme();
  const small = useWindowDimensions().width <= 355;
  const welcome = login || (mode === 'register' && step === 'email');
  const firstTop = small ? 14 : welcome ? 17 : 18;
  const intro = introOf(mode, step);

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

          {login || step === 'email' ? (
            <AuthField
              // Новое поле на каждый режим, иначе autoFocus не сработает при переключении
              key={mode}
              title="Почта"
              top={firstTop}
              inputRef={emailRef}
              error={errors.email}
              value={email}
              onChangeText={change('email', onChangeEmail)}
              onBlur={checkOnBlur('email')}
              placeholder="name@example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              autoFocus={!login}
              editable={!busy}
              returnKeyType={login ? 'next' : 'go'}
              onSubmitEditing={login ? toPassword : submit}
            />
          ) : null}

          {login ? (
            <AuthField
              title="Пароль"
              top={canReset ? 17 : 12}
              right={canReset ? <AuthLink inline label="Забыли пароль?" disabled={busy} onPress={onForgot} /> : null}
              inputRef={passwordRef}
              error={errors.password}
              value={password}
              onChangeText={change('password', onChangePassword)}
              placeholder="Введите пароль"
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              editable={!busy}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          ) : null}

          {!login && step === 'password' ? (
            <>
              {mode === 'register' ? (
                <AuthField
                  title="Имя"
                  top={firstTop}
                  inputRef={nameRef}
                  error={errors.name}
                  value={name}
                  onChangeText={change('name', onChangeName)}
                  onBlur={checkOnBlur('name')}
                  placeholder="Как вас называть?"
                  autoComplete="name"
                  textContentType="givenName"
                  maxLength={40}
                  autoFocus
                  editable={!busy}
                  returnKeyType="next"
                  onSubmitEditing={toPassword}
                />
              ) : null}
              <AuthField
                title={mode === 'reset' ? 'Новый пароль' : 'Пароль'}
                top={mode === 'reset' ? firstTop : 12}
                inputRef={passwordRef}
                error={errors.password}
                value={password}
                onChangeText={change('password', onChangePassword)}
                onBlur={checkOnBlur('password')}
                placeholder="Придумайте пароль"
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                autoFocus={mode === 'reset'}
                editable={!busy}
                returnKeyType="next"
                onSubmitEditing={toRepeat}
              >
                <PasswordStrength strength={strength} filled={password.length > 0} />
              </AuthField>
              <AuthField
                title="Повторите пароль"
                inputRef={repeatRef}
                error={mismatch ? MISMATCH : errors.repeat}
                value={repeat}
                onChangeText={change('repeat', onChangeRepeat)}
                onBlur={checkOnBlur('repeat')}
                placeholder="Ещё раз"
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!busy}
                returnKeyType="go"
                onSubmitEditing={submit}
              />
            </>
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: c.red }]}>{error}</Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={submit}
            style={[styles.button, { marginTop: small ? 19 : 23, backgroundColor: c.text, opacity: busy ? 0.76 : 1 }]}
          >
            <Text style={[styles.buttonText, { color: c.bg }]}>{submitLabel(mode, step)}</Text>
          </Pressable>
          {login && vk ? (
            <View style={styles.vk}>
              <WideButton label="Войти через VK ID" variant="outline" disabled={busy} onPress={onVk} />
            </View>
          ) : null}
          {mode !== 'reset' || step === 'password' ? (
            <View style={[styles.footer, !welcome && { marginTop: 8 }]}>
              {welcome ? <Text style={[styles.footerText, { color: c.muted }]}>{login ? 'Нет аккаунта?' : 'Уже есть аккаунт?'}</Text> : null}
              <AuthLink label={login ? 'Создать аккаунт' : welcome ? 'Войти' : 'Вернуться ко входу'} disabled={busy} onPress={onSwitch} />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
});
