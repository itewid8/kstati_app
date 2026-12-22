import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { usageView } from '@/adapters/account/usage';
import { useAccountQuota } from '@/containers/account/SettingsContainer';
import { backToProfile } from '@/containers/account/back';
import { useClock, useInsets } from '@/containers/common';
import { fetchSpend, type SpendData } from '@/lib/api';
import { voiceDay } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { VoiceUsageScreen } from '@/screens/account/VoiceUsageScreen';

export default function UsageRoute() {
  const insets = useInsets();
  const today = voiceDay(Date.parse(useClock().nowIso));
  const [period, setPeriod] = useState<'7' | '30'>('7');
  const [attempt, retry] = useState(0);
  const quota = useAccountQuota(true, attempt);
  const session = useStore((s) => s.session);
  const [response, setResponse] = useState<{ session: typeof session; period: string; day: string; data: SpendData | null }>();
  useEffect(() => {
    let current = true;
    setResponse(undefined);
    void fetchSpend(Number(period)).then((data) => {
      if (current && session === useStore.getState().session) setResponse({ session, period, day: today, data });
    });
    return () => {
      current = false;
    };
  }, [period, session, today, attempt]);
  const result = response?.session === session && response?.period === period && response.day === today ? response.data : undefined;
  const view = useMemo(() => usageView(result ?? { days: [], recent: [] }, today, quota), [result, today, quota]);
  return (
    <VoiceUsageScreen
      {...view}
      insets={insets}
      onBack={backToProfile}
      quota={quota}
      period={period}
      onPeriod={setPeriod}
      retry={() => retry((n) => n + 1)}
      loading={result === undefined}
      error={result === null}
      onSpend={() => router.push('/settings/spend')}
    />
  );
}
