/**
 * Диктовка текста отзыва: первое нажатие — запись, второе — стоп и распознавание (POST /feedback/voice).
 * onText получает распознанный текст. cancel — остановить без распознавания.
 * Ушли с экрана посреди записи — микрофон останавливается.
 * У освобождённого рекордера свойства читать нельзя (из-за этого падало при уходе) — запись помечается своим флагом.
 */
import { AudioModule, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { RECORD_OPTIONS } from '@/components/VoiceRecorder';
import { transcribeFeedback } from '@/lib/api';
import type { DictateState } from '@/screens/account/FeedbackScreen';

export function useDictation(onText: (text: string) => void, onError: (problem: string | null) => void) {
  const rec = useAudioRecorder(RECORD_OPTIONS);
  const [state, setState] = useState<DictateState>('idle');
  /** locked — рекордер включается или останавливается, новые нажатия игнорируются */
  const phase = useRef<'idle' | 'locked' | 'recording' | 'transcribing'>('idle');
  /** Номер попытки: после отмены или ухода с экрана прежняя попытка недействительна */
  const run = useRef(0);
  const mounted = useRef(true);
  const cb = useRef({ onText, onError });
  cb.current = { onText, onError };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      run.current += 1;
      if (phase.current !== 'recording') return;
      phase.current = 'idle';
      try {
        rec.stop().catch(() => {});
      } catch {
        /* рекордер уже освобождён */
      }
    };
  }, [rec]);

  const stopQuietly = useCallback(async () => {
    try {
      await rec.stop();
    } catch {
      /* рекордер уже остановлен или освобождён */
    }
  }, [rec]);

  const toggle = useCallback(async () => {
    if (phase.current !== 'idle' && phase.current !== 'recording') return;
    const starting = phase.current === 'idle';
    phase.current = 'locked';
    const id = ++run.current;
    const alive = () => mounted.current && run.current === id;
    cb.current.onError(null);

    if (starting) {
      let started = false;
      try {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!alive()) return;
        if (!perm.granted) return cb.current.onError('Нет доступа к микрофону — разрешите его в настройках телефона');
        Keyboard.dismiss();
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        if (!alive()) return;
        await rec.prepareToRecordAsync();
        if (!alive()) return await stopQuietly();
        rec.record();
        started = true;
        setState('recording');
      } catch {
        if (alive()) cb.current.onError('Микрофон не включился');
      } finally {
        phase.current = started ? 'recording' : 'idle';
      }
      return;
    }

    setState('working');
    let uri: string | null = null;
    try {
      await rec.stop();
      if (alive()) uri = rec.uri ?? null;
    } catch {
      uri = null;
    }
    if (!alive()) {
      phase.current = 'idle';
      return;
    }
    if (!uri) {
      phase.current = 'idle';
      setState('idle');
      return cb.current.onError('Запись не получилась');
    }
    phase.current = 'transcribing';
    const r = await transcribeFeedback(uri);
    if (!alive()) return;
    phase.current = 'idle';
    setState('idle');
    if ('problem' in r) return cb.current.onError(r.problem);
    if (!r.text) return cb.current.onError('Не расслышал — попробуйте ещё раз');
    cb.current.onText(r.text);
  }, [rec, stopQuietly]);

  const cancel = useCallback(async () => {
    if (phase.current === 'idle') return;
    run.current += 1;
    setState('idle');
    if (phase.current === 'transcribing') {
      phase.current = 'idle';
    } else if (phase.current === 'recording') {
      phase.current = 'locked';
      await stopQuietly();
      phase.current = 'idle';
    }
    // locked: фазу освободит сам toggle, когда рекордер закончит
  }, [stopQuietly]);

  return { state, toggle, cancel };
}

/** Распознанное — в конец уже написанного */
export const appendText = (cur: string, add: string) => (cur.trim() ? `${cur.trimEnd()} ${add}` : add);
