import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { useEffect, useRef } from 'react';
import { useStore } from '@/lib/store';
import { startTinyPreview } from '@/lib/tinySpeech';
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
    let active = true;
    let endPreview: (() => void) | null = null;
    const stopPreview = () => {
      const end = endPreview;
      endPreview = null;
      try {
        end?.();
      } catch {
        /* превью не должно мешать записи */
      }
    };
    registerRecorder({
      start: async () => {
        try {
          const perm = await AudioModule.requestRecordingPermissionsAsync();
          if (!perm.granted) return 'denied';
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
          await rec.prepareToRecordAsync();
          rec.record();
          stopPreview();
          if (active) {
            try {
              endPreview = startTinyPreview(rec, useStore.getState().voiceLang);
            } catch {
              /* без живых слов запись идёт как обычно */
            }
          }
          spoke.current = false;
          lastLoud.current = Date.now();
          return 'ok';
        } catch {
          return 'error';
        }
      },
      stop: async () => {
        stopPreview();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          // Браузер может не ответить на остановку записи — ждём не дольше 5 с, окно «разбор» не висит
          const stopped = await Promise.race([
            rec.stop().then(() => true),
            new Promise<boolean>((r) => {
              timer = setTimeout(() => r(false), 5000);
            }),
          ]);
          // Не дождались — в rec.uri может быть предыдущая запись
          return stopped ? (rec.uri ?? null) : null;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
    });
    return () => {
      active = false;
      stopPreview();
      registerRecorder(null);
    };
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
