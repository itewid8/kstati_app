/**
 * Обратная связь: ошибка или предложение — тип, текст (печатать или надиктовать), снизу отправка.
 * Презентационный экран: черновик, отправка и ошибка — у вызывающего.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import type { FeedbackKind } from '@/lib/api';
import { Icon, ModalSheet, PushButton, fonts, size as S, space, type as T, useInputColors, useTheme } from '@/ui';
import { AccountPage, MenuCard, MenuRow } from './components/AccountMenu';
import type { PageInsets } from './components/AccountPage';
import { ErrorLine } from './components/ErrorLine';
import { OptionGrid, type Option } from './components/OptionGrid';
import { radius, spacing, controlSize } from '@/ui/tokens';

/** Диктовка: idle — можно начать, recording — идёт запись, working — распознаём */
export type DictateState = 'idle' | 'recording' | 'working';

export type FeedbackScreenProps = {
  kind: FeedbackKind;
  text: string;
  error?: string | null;
  busy?: boolean;
  dictate?: DictateState;
  /** Начать / остановить диктовку; нет — кнопки нет */
  onDictate?: () => void;
  insets?: PageInsets;
  onBack?: () => void;
  onChangeKind?: (kind: FeedbackKind) => void;
  onChangeText?: (text: string) => void;
  onCancel?: () => void;
  onSend?: () => void;
  /** Описание устройства для окна сведений */
  device?: string;
  offline?: boolean;
  onDiscardDraft?: () => void;
  /** Остановить запись без распознавания */
  onCancelDictation?: () => void;
  /** Сюда экран кладёт свой обработчик «Назад» для onRequestClose родителя */
  modalBack?: { current: (() => void) | null };
};

export const FEEDBACK_MAX = 4000;

const KINDS: Option<FeedbackKind>[] = [
  { key: 'bug', label: 'Ошибка' },
  { key: 'idea', label: 'Предложение' },
];

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };
const PLATFORM = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Мобильный веб';
/** Фокус показывает рамка панели, браузерная обводка не нужна */
const NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

export const FeedbackScreen = memo(function FeedbackScreen(props: FeedbackScreenProps) {
  const styles = useStyles();
  const { kind, text, error, busy = false, dictate = 'idle', insets = NO_INSETS, offline = false, modalBack } = props;
  const { onBack, onChangeKind, onChangeText, onSend, onDictate, onCancelDictation, onDiscardDraft } = props;
  const { c } = useTheme();
  const ic = useInputColors();
  const initialText = useRef(text);
  const [focused, setFocused] = useState(false);
  const [sheet, setSheet] = useState<'info' | 'leave' | null>(null);
  /** Последним действием была отправка: error относится к ней, а не к диктовке */
  const [attempted, setAttempted] = useState(false);
  const hasText = !!text.trim();
  const closeSheet = () => setSheet(null);

  const openSheet = (next: 'info' | 'leave') => {
    Keyboard.dismiss();
    setSheet(next);
  };

  const leave = () => {
    setSheet(null);
    onBack?.();
  };

  const handleBack = () => {
    if (sheet) return closeSheet();
    if (busy) return;
    if (dictate !== 'idle' && onCancelDictation) return onCancelDictation();
    if (text !== initialText.current && (hasText || initialText.current.trim())) return openSheet('leave');
    onBack?.();
  };

  useEffect(() => {
    if (!modalBack) return;
    modalBack.current = handleBack;
    return () => {
      modalBack.current = null;
    };
  });

  const send = () => {
    setAttempted(true);
    onSend?.();
  };

  const startDictation = () => {
    setAttempted(false);
    onDictate?.();
  };

  const sendLabel = busy ? 'Отправляем…' : offline ? 'Сохранить черновик' : error && attempted ? 'Повторить отправку' : 'Отправить отзыв';
  const kindLabel = kind === 'bug' ? 'Ошибка' : 'Предложение';

  const footer = (
    <View style={[styles.footer, { backgroundColor: c.bg, borderTopColor: c.hair, paddingBottom: 13 + insets.bottom }]}>
      <ErrorLine text={error} />
      {offline ? <Text style={[styles.note, { color: c.muted }]}>Нет сети. Черновик сохранится до закрытия приложения.</Text> : null}
      <PushButton
        label={sendLabel}
        kind="primary"
        disabled={!hasText || busy || dictate !== 'idle'}
        onPress={offline ? leave : send}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <AccountPage title="Обратная связь" insets={insets} onBack={handleBack} footer={footer}>
        <OptionGrid options={KINDS} value={kind} onChange={busy ? undefined : onChangeKind} />
        <View style={[styles.panel, { backgroundColor: c.panel, borderColor: focused ? c.hairStrong : c.border }]}>
          <TextInput
            value={text}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            multiline
            editable={!busy && dictate === 'idle'}
            maxLength={FEEDBACK_MAX}
            placeholder={kind === 'bug' ? 'Что произошло и как это повторить?' : 'Что можно улучшить?'}
            placeholderTextColor={c.muted}
            textAlignVertical="top"
            underlineColorAndroid="transparent"
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            accessibilityLabel="Текст отзыва"
            style={[styles.input, NO_OUTLINE, { color: c.text }]}
          />
          <View style={[styles.tools, { borderTopColor: c.hair }]}>
            <Text style={[styles.counter, { color: c.muted }]}>{`${text.length} / ${FEEDBACK_MAX}`}</Text>
            {!onDictate ? null : dictate === 'recording' ? (
              <View style={styles.recording}>
                {onCancelDictation ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Отменить запись" disabled={busy} onPress={onCancelDictation} style={styles.textButton}>
                    <Text style={[T.small, { color: c.muted }]}>Отменить</Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Остановить и распознать" disabled={busy} onPress={onDictate} style={styles.textButton}>
                  <Text style={[T.small, { color: c.red }]}>Остановить</Text>
                </Pressable>
              </View>
            ) : dictate === 'working' ? (
              <View accessible accessibilityLabel="Распознаём речь" style={styles.mic}>
                <ActivityIndicator size="small" color={c.text} />
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Надиктовать"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={startDictation}
                style={[styles.mic, { opacity: busy ? 0.5 : 1 }]}
              >
                <Icon name="mic" size={21} color={c.text} />
              </Pressable>
            )}
          </View>
        </View>
        <MenuCard>
          <MenuRow first label="Что получит поддержка" meta={`Профиль · ${PLATFORM}`} onPress={() => openSheet('info')} />
        </MenuCard>
      </AccountPage>

      {sheet === 'info' ? (
        <ModalSheet title="Что получит поддержка" bottom={insets.bottom} onClose={closeSheet}>
          <MenuCard>
            <MenuRow first label="Отзыв" meta={hasText ? `${kindLabel} · Текст` : kindLabel} />
            <MenuRow label="Профиль" meta="Идентификатор, имя и почта, если она указана." />
            <MenuRow label="Устройство" meta={props.device ?? PLATFORM} />
          </MenuCard>
          <Text style={[styles.note, { color: c.muted }]}>Снимок, журнал и состояние приложения не передаются.</Text>
          <PushButton label="Закрыть сведения" kind="primary" onPress={closeSheet} />
        </ModalSheet>
      ) : null}

      {sheet === 'leave' ? (
        <ModalSheet title={hasText ? 'Сохранить черновик?' : 'Удалить черновик?'} bottom={insets.bottom} onClose={closeSheet}>
          <Text style={[styles.note, { color: c.muted }]}>
            {hasText ? 'Вернуться к нему можно через «Обратную связь» до закрытия приложения.' : 'Текст отзыва очищен.'}
          </Text>
          {hasText ? <PushButton label="Сохранить черновик" kind="primary" onPress={leave} /> : null}
          <PushButton
            label="Удалить черновик"
            kind="danger"
            onPress={() => {
              onDiscardDraft?.();
              leave();
            }}
          />
          <PushButton label="Продолжить редактирование" onPress={closeSheet} />
        </ModalSheet>
      ) : null}
    </KeyboardAvoidingView>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  root: { flex: 1 },
  panel: { borderRadius: radius.section, borderWidth: S.border },
  input: { height: px(178), padding: px(spacing[12]), fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  tools: { marginHorizontal: px(spacing[12]), borderTopWidth: S.hairline, minHeight: hit(47), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counter: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 },
  mic: { width: hit(controlSize[44]), height: hit(controlSize[44]), marginRight: -spacing[10], alignItems: 'center', justifyContent: 'center' },
  recording: { flexDirection: 'row', gap: px(spacing[14]) },
  textButton: { minHeight: hit(controlSize[44]), justifyContent: 'center' },
  footer: { borderTopWidth: S.hairline, paddingTop: px(spacing[14]), paddingHorizontal: space.side, gap: px(spacing[8]) },
  note: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
}));
