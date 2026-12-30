// Предложение скачать TinyASR: до микрофона, только в вебе
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Sheet } from '@/components/Sheet';
import { API_URL } from '@/lib/config';
import { useStore } from '@/lib/store';
import {
  acceptTinyDownload,
  deferTinyDownload,
  prepareTinyConsent,
  useTinyDownload,
  useTinyProgress,
  useTinySpeech as tinyEnabled,
} from '@/lib/tinySpeech';
import { fonts, PushButton, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';

type Shown = 'ask' | 'loading' | 'error';

const TITLES: Record<Shown, string> = {
  ask: 'Скачать распознавание речи?',
  loading: 'Загрузка распознавания',
  error: 'Не удалось скачать',
};

const BODIES: Record<Shown, string> = {
  ask: 'Для диктовки в браузере нужно скачать около 36 МБ. Микрофон не включится.',
  loading: 'Окно можно свернуть, загрузка продолжится.',
  error: 'Проверьте интернет и попробуйте ещё раз.',
};

const buttonStyle = { flexGrow: 1, flexBasis: 110 } as const;

export function TinyDownloadSheet() {
  const { c } = useTheme();
  const lang = useStore((s) => s.voiceLang);
  const state = useTinyDownload();
  const progress = useTinyProgress();

  // Последнее содержимое остаётся на время анимации закрытия
  const last = useRef<Shown>('ask');
  if (state !== 'idle') last.current = state;
  const shown = last.current;

  useEffect(() => {
    if (API_URL) prepareTinyConsent(lang);
  }, [lang]);

  const visible = state !== 'idle' && !!API_URL && tinyEnabled(lang);
  const percent =
    shown === 'loading' && progress !== null
      ? Math.round(Math.min(100, Math.max(0, progress)))
      : null;

  return (
    <Sheet visible={visible} onClose={deferTinyDownload} inset>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }} accessibilityRole={shown === 'error' ? 'alert' : undefined}>
          <Text
            accessibilityRole="header"
            style={{ color: c.text, fontFamily: fonts.sans600, fontSize: 20, lineHeight: 26 }}
          >
            {TITLES[shown]}
          </Text>
          {percent !== null && (
            <Text style={{ color: c.text, fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 }}>
              {`${percent}%`}
            </Text>
          )}
          <Text style={{ color: c.muted, fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 }}>
            {BODIES[shown]}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <PushButton
            label={shown === 'loading' ? 'В фоне' : 'Позже'}
            kind="plain"
            onPress={deferTinyDownload}
            style={buttonStyle}
          />
          {shown !== 'loading' && (
            <PushButton
              label={shown === 'error' ? 'Повторить' : 'Скачать'}
              kind="primary"
              onPress={acceptTinyDownload}
              style={buttonStyle}
            />
          )}
        </View>
      </View>
    </Sheet>
  );
}
