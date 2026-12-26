/**
 * Вход и регистрация (кроме кода из письма — это CodeScreen):
 *   login — почта и пароль; register / reset, шаг email — почта; шаг password — имя (регистрация), пароль и повтор.
 * Поля, оценка пароля и ошибка сервера — пропсами, отправка — у вызывающего; здесь только локальная проверка полей.
 */
import { memo, useCallback, useRef, useState, type ComponentPropsWithoutRef, type Ref } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { SectionBox, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { BrandTile } from './components/AccountIcons';
import { AccountPage, type PageInsets } from './components/AccountPage';
import { ErrorLine } from './components/ErrorLine';
import { Field } from './components/Field';
import { STRENGTH_LABEL, StrengthMeter, type Strength } from './components/StrengthMeter';
import { TextLink } from './components/TextLink';
import { WideButton } from './components/WideButton';
import { spacing } from '@/ui/tokens';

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
  if (mode === 'register') return step === 'email' ? 'Регистрация' : 'Имя и пароль';
  return step === 'email' ? 'Забыли пароль?' : 'Новый пароль';
}

function submitLabel(mode: AuthMode, step: AuthStep): string {
  if (mode === 'login') return 'Войти';
  if (step === 'email') return 'Получить код';
  return mode === 'register' ? 'Создать аккаунт' : 'Сохранить и войти';
}

/** «Восстановление · 1 из 3» */
const stepOf = (mode: AuthMode, step: AuthStep) => `${mode === 'register' ? 'Регистрация' : 'Восстановление'} · ${step === 'email' ? 1 : 3} из 3`;

type AuthFieldProps = ComponentPropsWithoutRef<typeof Field> & { title: string; error?: string; inputRef?: Ref<TextInput> };

/** Поле в секции и своя ошибка под ним */
function AuthField({ title, error, inputRef, ...field }: AuthFieldProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View>
      <Field {...field} ref={inputRef} auth framed={false} placeholder={title} accessibilityLabel={title} invalid={Boolean(error)} />
      {error ? (
        <View style={[styles.error, { backgroundColor: c.panel }]}><ErrorLine text={error} /></View>
      ) : null}
    </View>
  );
}

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  error: { paddingHorizontal: px(spacing[12]), paddingBottom: px(spacing[10]) },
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
    const wrong = FIELD_ORDER.find((field) => next[field]);
    if (wrong) {
      const refs = { email: emailRef, name: nameRef, password: passwordRef, repeat: repeatRef };
      // После submit с клавиатуры поле ещё теряет фокус — возвращаем его следующим кадром
      requestAnimationFrame(() => refs[wrong].current?.focus());
      return;
    }
    if (canSubmit) onSubmit?.();
  };

  const login = mode === 'login';
  const mismatch = repeat.length > 0 && !password.startsWith(repeat);
  const first = login || (mode === 'register' && step === 'email');

  return (
    <AccountPage
      caption={first ? undefined : stepOf(mode, step)}
      title={titleOf(mode, step)}
      insets={insets}
      back={!first}
      onBack={onBack}
      headerRight={<BrandTile />}
      footer={mode !== 'reset' || step === 'password' ? (
        <TextLink
          label={login ? 'Нет аккаунта → создать' : first ? 'Уже есть аккаунт → войти' : 'Вернуться ко входу'}
          name={login ? 'Создать аккаунт' : first ? 'Войти' : 'Вернуться ко входу'}
          disabled={busy}
          onPress={onSwitch}
        />
      ) : null}
    >
      {login || step === 'email' ? (
        <SectionBox title={login ? 'Аккаунт' : 'Почта'}>
          <AuthField
            // Новое поле на каждый режим, иначе autoFocus не сработает при переключении
            key={mode}
            title="Почта"
            inputRef={emailRef}
            error={errors.email}
            value={email}
            onChangeText={change('email', onChangeEmail)}
            onBlur={checkOnBlur('email')}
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
          {login ? (
            <AuthField
              title="Пароль"
              inputRef={passwordRef}
              error={errors.password}
              value={password}
              onChangeText={change('password', onChangePassword)}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              editable={!busy}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          ) : null}
        </SectionBox>
      ) : null}

      {!login && step === 'password' ? (
        <>
          {mode === 'register' ? (
            <SectionBox title="Имя">
              <AuthField
                title="Имя"
                inputRef={nameRef}
                error={errors.name}
                value={name}
                onChangeText={change('name', onChangeName)}
                onBlur={checkOnBlur('name')}
                autoComplete="name"
                textContentType="givenName"
                maxLength={40}
                autoFocus
                editable={!busy}
                returnKeyType="next"
                onSubmitEditing={toPassword}
              />
            </SectionBox>
          ) : null}
          <SectionBox title="Пароль" count={password ? STRENGTH_LABEL[strength] : undefined}>
            <AuthField
              title={mode === 'reset' ? 'Новый пароль' : 'Пароль'}
              inputRef={passwordRef}
              error={errors.password}
              value={password}
              onChangeText={change('password', onChangePassword)}
              onBlur={checkOnBlur('password')}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              autoFocus={mode === 'reset'}
              editable={!busy}
              returnKeyType="next"
              onSubmitEditing={toRepeat}
            />
            {password ? <StrengthMeter strength={strength} /> : null}
            <AuthField
              title="Повторите пароль"
              inputRef={repeatRef}
              error={mismatch ? MISMATCH : errors.repeat}
              value={repeat}
              onChangeText={change('repeat', onChangeRepeat)}
              onBlur={checkOnBlur('repeat')}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!busy}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </SectionBox>
        </>
      ) : null}

      <ErrorLine text={error} />
      <WideButton label={submitLabel(mode, step)} disabled={busy} onPress={submit} />
      {login && canReset ? <WideButton label="Забыли пароль?" variant="outline" disabled={busy} onPress={onForgot} /> : null}
      {login && vk ? <WideButton label="Войти через VK ID" variant="outline" disabled={busy} onPress={onVk} /> : null}
    </AccountPage>
  );
});
