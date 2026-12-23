/**
 * Голосовые окна поверх всех экранов: состояние s.voice × s.card (source 'voice') × ожидание нажатия
 * по ссылке kstatiapp://record. Что рисует хост, а что старый CardSheet — voiceView (одна функция для обоих).
 * Запись и разбор — окно над нижней навигацией (REC не закрыта); как начата запись (пальцем / нажатием) — useVoiceUi.held.
 * Android «назад» закрывает окно (запись — отменяет).
 */
import { useEffect, useMemo, type ReactNode } from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';
import { voiceView } from '@/adapters/voice/view';
import { useStore } from '@/lib/store';
import { closeRateDown, sendRateDown, useVoiceRate, useVoiceUi } from '@/lib/voice';
import { InputSheet } from '@/ui/InputSheet';
import { useSignedIn } from '../common/signedIn';
import { useClock } from '../common/useClock';
import { useInsets } from '../common/useInsets';
import { useSnapshot } from '../common/useSnapshot';
import { closeVoice } from './actions';
import { useLevelHistory, useRecordedMs } from './useLevelHistory';
import { AgendaSheet, ArmSheet, CreateSheet, DeleteSheet, ErrorSheet, LiveSheet, MoveSheet } from './VoiceSheets';

/** Столбиков в волне шапки (VoiceSheet) */
const BARS = 54;

export function VoiceHost() {
  const phase = useStore((s) => s.voice);
  const card = useStore((s) => s.card);
  const signedIn = useSignedIn();
  const { armed, cancelling, held } = useVoiceUi(useShallow((u) => ({ armed: u.armed, cancelling: u.cancelling, held: u.held })));
  const s = useSnapshot();
  const clock = useClock();
  const insets = useInsets();
  const levels = useLevelHistory(BARS);
  const live = phase === 'recording';
  const ms = useRecordedMs(live);

  const view = useMemo(() => (card && signedIn ? voiceView(card, s, clock) : null), [card, signedIn, s, clock]);
  const asking = useVoiceRate((x) => x.asking);

  const busy = phase === 'recording' || (phase === 'processing' && !cancelling);
  const visible = busy || !!view || (armed && phase === 'idle');

  useEffect(() => {
    if (!visible) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useVoiceRate.getState().asking) return;
      e.preventDefault();
      closeVoice();
    };
    if (Platform.OS === 'web') document.addEventListener('keydown', escape);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeVoice();
      return true;
    });
    return () => {
      sub.remove();
      if (Platform.OS === 'web') document.removeEventListener('keydown', escape);
    };
  }, [visible]);

  if (!visible) return null;
  const base = { levels, ms, bottomInset: insets.bottom };
  let sheet: ReactNode = null;
  if (busy) sheet = <LiveSheet {...base} live={live} mode={held ? 'hold' : 'tap'} />;
  else if (view?.kind === 'create') sheet = <CreateSheet {...base} item={view.item} transcript={view.transcript} s={s} />;
  else if (view?.kind === 'delete')
    sheet = (
      <DeleteSheet
        key={`${view.transcript}|${view.change.key}|${view.change.chosen}|${view.change.occ ?? ''}`}
        {...base}
        change={view.change}
        transcript={view.transcript}
        s={s}
        clock={clock}
      />
    );
  else if (view?.kind === 'move') sheet = <MoveSheet {...base} change={view.change} transcript={view.transcript} s={s} clock={clock} />;
  else if (view?.kind === 'agenda')
    sheet = <AgendaSheet {...base} answer={view.answer} transcript={view.transcript} s={s} clock={clock} insets={insets} />;
  else if (view?.kind === 'problem') sheet = <ErrorSheet {...base} card={view.card} />;
  else sheet = <ArmSheet bottomInset={insets.bottom} />;

  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {sheet}
      <InputSheet
        visible={asking}
        value=""
        multiline
        maxLength={500}
        title="Что должно было получиться"
        submitLabel="Отправить"
        bottomInset={insets.bottom}
        onSubmit={sendRateDown}
        onClose={closeRateDown}
      />
    </Animated.View>
  );
}
