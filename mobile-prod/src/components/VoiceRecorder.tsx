import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { useEffect, useRef } from 'react';
import { useStore } from '@/lib/store';
import { registerRecorder, stopRecording, useVoiceLevel } from '@/lib/voice';

/** AAC/m4a, моно, 16 кГц — речь, небольшой файл (7 с ≈ 30 КБ) */
export const RECORD_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
};

const SPEECH_DB = -40; // громче — считаем речью
const SILENCE_STOP_MS = 2000; // после речи 2 с тишины — автостоп
const METER_MS = 100; // период опроса громкости

/** Невидимый компонент: держит микрофон и отдаёт управление в lib/voice.ts */
export function VoiceRecorder() {
  const rec = useAudioRecorder(RECORD_OPTIONS);
  const phase = useStore((s) => s.voice);
  const spoke = useRef(false);
  const lastLoud = useRef(0);

  useEffect(() => {
    registerRecorder({
      start: async () => {
        try {
          const perm = await AudioModule.requestRecordingPermissionsAsync();
          if (!perm.granted) return 'denied';
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
          await rec.prepareToRecordAsync();
          rec.record();
          spoke.current = false;
          lastLoud.current = Date.now();
          return 'ok';
        } catch {
          return 'error';
        }
      },
      stop: async () => {
        try {
          // Браузер может не ответить на остановку записи — ждём не дольше 5 с, окно «разбор» не висит
          await Promise.race([rec.stop(), new Promise((r) => setTimeout(r, 5000))]);
          return rec.uri ?? null;
        } catch {
          return null;
        }
      },
    });
    return () => registerRecorder(null);
  }, [rec]);

  // Уровень звука и автостоп по тишине: опрос по таймеру, чтобы ровная тишина не останавливала отсчёт
  useEffect(() => {
    if (phase !== 'recording') return;
    spoke.current = false;
    lastLoud.current = Date.now();
    const timer = setInterval(() => {
      // Фаза могла смениться до очистки эффекта (отмена, ручная остановка)
      if (useStore.getState().voice !== 'recording') return;
      const { isRecording, metering: db } = rec.getStatus();
      if (!isRecording || typeof db !== 'number') return;
      useVoiceLevel.setState({ level: Math.max(0, Math.min(1, (db + 60) / 60)) });
      const now = Date.now();
      if (db > SPEECH_DB) {
        spoke.current = true;
        lastLoud.current = now;
      } else if (spoke.current && now - lastLoud.current > SILENCE_STOP_MS) {
        clearInterval(timer);
        stopRecording();
      }
    }, METER_MS);
    return () => clearInterval(timer);
  }, [rec, phase]);

  return null;
}
