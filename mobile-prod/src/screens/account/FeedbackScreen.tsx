/**
 * Обратная связь: ошибка или предложение — тип, текст (печатать или надиктовать), снизу отправка.
 * Презентационный экран: черновик, отправка и ошибка — у вызывающего.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type TextStyle } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import type { FeedbackKind } from '@/lib/api';
import { Icon, fonts, useInputColors, useTheme } from '@/ui';
import { AccountPage, MenuRow } from './components/AccountMenu';
import type { PageInsets } from './components/AccountPage';
import { ErrorLine } from './components/ErrorLine';
import { OptionGrid, type Option } from './components/OptionGrid';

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

function Sheet({ title, insets, onClose, children }: { title: string; insets: PageInsets; onClose: () => void; children: ReactNode }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрыть окно"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#00000099' : '#12141159' }]}
        />
        <ScrollView
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: c.bg }]}
          contentContainerStyle={[styles.sheetContent, { paddingBottom: 18 + insets.bottom }]}
        >
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.text }]}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
              <Icon name="close" size={20} color={c.text} />
            </Pressable>
          </View>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

function ActionButton({ label, color, backgroundColor, disabled = false, onPress }: { label: string; color: string; backgroundColor?: string; disabled?: boolean; onPress?: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, { backgroundColor, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={[styles.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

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
    <View style={[styles.footer, { backgroundColor: c.panel, borderTopColor: c.hair, paddingBottom: 13 + insets.bottom }]}>
      <ErrorLine text={error} />
      {offline ? <Text style={[styles.note, { color: c.muted }]}>Нет сети. Черновик сохранится до закрытия приложения.</Text> : null}
      <ActionButton
        label={sendLabel}
        color={c.bg}
        backgroundColor={c.text}
        disabled={!hasText || busy || dictate !== 'idle'}
        onPress={offline ? leave : send}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <AccountPage title="Обратная связь" insets={insets} onBack={handleBack} footer={footer}>
        <View style={styles.kinds}>
          <OptionGrid options={KINDS} value={kind} onChange={busy ? undefined : onChangeKind} />
        </View>
        <View style={[styles.panel, { backgroundColor: c.panel, borderColor: focused ? c.accent : c.hair }]}>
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
                    <Text style={[styles.toolText, { color: c.muted }]}>Отменить</Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Остановить и распознать" disabled={busy} onPress={onDictate} style={styles.textButton}>
                  <Text style={[styles.toolText, { color: c.red }]}>Остановить</Text>
                </Pressable>
              </View>
            ) : dictate === 'working' ? (
              <View accessible accessibilityLabel="Распознаём речь" style={styles.mic}>
                <ActivityIndicator size="small" color={c.accent} />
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
                <Icon name="mic" size={21} color={c.accent} />
              </Pressable>
            )}
          </View>
        </View>
        <View style={styles.info}>
          <MenuRow first icon="info" label="Что получит поддержка" meta={`Профиль · ${PLATFORM}`} onPress={() => openSheet('info')} />
        </View>
      </AccountPage>

      {sheet === 'info' ? (
        <Sheet title="Что получит поддержка" insets={insets} onClose={closeSheet}>
          <View>
            <MenuRow first icon="feedback" label="Отзыв" meta={hasText ? `${kindLabel} · Текст` : kindLabel} />
            <MenuRow first icon="people" label="Профиль" meta="Идентификатор, имя и почта, если она указана." />
            <MenuRow first icon="phone" label="Устройство" meta={props.device ?? PLATFORM} />
          </View>
          <Text style={[styles.note, { color: c.muted }]}>Снимок, журнал и состояние приложения не передаются.</Text>
          <ActionButton label="Закрыть сведения" color={c.bg} backgroundColor={c.text} onPress={closeSheet} />
        </Sheet>
      ) : null}

      {sheet === 'leave' ? (
        <Sheet title={hasText ? 'Сохранить черновик?' : 'Удалить черновик?'} insets={insets} onClose={closeSheet}>
          <Text style={[styles.draftNote, { color: c.muted }]}>
            {hasText ? 'Вернуться к нему можно через «Обратную связь» до закрытия приложения.' : 'Текст отзыва очищен.'}
          </Text>
          {hasText ? <ActionButton label="Сохранить черновик" color={c.bg} backgroundColor={c.text} onPress={leave} /> : null}
          <ActionButton
            label="Удалить черновик"
            color={c.red}
            backgroundColor={c.alt}
            onPress={() => {
              onDiscardDraft?.();
              leave();
            }}
          />
          <ActionButton label="Продолжить редактирование" color={c.text} onPress={closeSheet} />
        </Sheet>
      ) : null}
    </KeyboardAvoidingView>
  );
});

function useStyles() {
  const regular = useRegularStyles();
  const compact = useCompactStyles();
  return useWindowDimensions().width <= 365 ? compact : regular;
}

const makeStyles = (narrow: boolean) => createDensityStyles(({ hit }) => {
  const size = (regular: number, compact: number) => (narrow ? compact : regular);
  return StyleSheet.create({
    root: { flex: 1 },
    kinds: { marginTop: 5 },
    panel: { marginTop: size(16, 12), borderWidth: 1, borderRadius: 9, overflow: 'hidden' },
    input: { height: size(178, 118), padding: 13, fontFamily: fonts.sans500, fontSize: 16, lineHeight: 22.72 },
    tools: { marginHorizontal: size(13, 10), borderTopWidth: 1, minHeight: hit(47), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    counter: { fontFamily: fonts.mono500, fontSize: size(12, 11) },
    mic: { width: hit(44), height: hit(44), marginRight: -10, alignItems:  'center', justifyContent: 'center' },
    recording: { flexDirection: 'row', gap: size(16, 10) },
    textButton: { minHeight: hit(44), justifyContent: 'center' },
    toolText: { fontFamily: fonts.sans600, fontSize: 13 },
    info: { marginTop: size(14, 8) },
    footer: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: size(18, 13), gap: 8 },
    draftNote: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19.6, marginBottom: 8 },
    note: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
    button: { minHeight: hit(45), borderRadius: 6, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    buttonText: { fontFamily: fonts.sans600, fontSize: size(14, 13), textAlign: 'center' },
    sheetRoot: { flex: 1, justifyContent: 'flex-end' },
    sheet: { flexGrow: 0, maxHeight: '94%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
    sheetContent: { paddingTop: 18, paddingHorizontal: size(18, 13), gap: 8 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheetTitle: { flex: 1, fontFamily: fonts.sans600, fontSize: 21, lineHeight: 24, letterSpacing: -0.55 },
    close: { width: hit(44), height: hit(44), marginVertical: -6, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  });
});

const useRegularStyles = makeStyles(false);
const useCompactStyles = makeStyles(true);
