/**
 * Код из письма (C-Code): шаг регистрации и сброса пароля после ввода почты.
 * Шесть ячеек кода, повторная отправка с обратным отсчётом, переход ко входу.
 * Презентационный экран: код, отсчёт и ошибка — пропсами, проверка и отправка — у вызывающего.
 */
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, PushButton, useTheme } from '@/ui';
import { BrandTile } from './components/AccountIcons';
import { AccountPage } from './components/AccountPage';
import { CodeCells } from './components/CodeCells';
import { ErrorLine } from './components/ErrorLine';
import { TextLink } from './components/TextLink';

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
    <AccountPage
      caption={`${mode === 'reset' ? 'Восстановление' : 'Регистрация'} · 2 из 3`}
      title="Код из письма"
      insets={insets}
      onBack={onBack}
      headerRight={<BrandTile />}
      footer={<TextLink label="Вернуться ко входу" disabled={busy} onPress={onLogin} />}
    >
      <Text style={[styles.email, { color: c.text }]}>{email}</Text>
      <CodeCells value={code} onChange={onChangeCode} length={length} error={error} editable={!busy} autoFocus={autoFocus} />
      <ErrorLine text={errorText} />
      <PushButton
        label={waiting ? `Отправить ещё раз · ${clock(resendIn)}` : 'Отправить ещё раз'}
        name={waiting ? `Отправить ещё раз через ${resendIn} с` : 'Отправить ещё раз'}
        disabled={!canResend}
        onPress={onResend}
      />
      <PushButton label="Изменить почту" onPress={onBack} />
    </AccountPage>
  );
});

const styles = StyleSheet.create({
  email: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 17 },
});
