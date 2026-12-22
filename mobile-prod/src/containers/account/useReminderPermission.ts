import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import { reminderPermission, syncReminders } from '@/lib/notify';

type Permission = 'allow' | 'ask' | 'blocked' | 'loading' | 'web';

export function useReminderPermission(active = true) {
  const [permission, setPermission] = useState<Permission>(Platform.OS === 'web' ? 'web' : 'loading');
  const version = useRef(0);
  const refresh = useCallback(async (ask = false, reschedule = false) => {
    const id = ++version.current;
    if (ask) setPermission('loading');
    try {
      const status = await reminderPermission(ask);
      if (id !== version.current) return;
      setPermission(status);
      if (reschedule && status === 'allow') void syncReminders(false);
    } catch {
      if (id === version.current) setPermission('blocked');
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!active || Platform.OS === 'web') return;
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh(false, true);
    });
    return () => {
      version.current++;
      sub.remove();
    };
  }, [active, refresh]));

  const onPermission = useCallback(() => {
    if (permission === 'ask') void refresh(true, true);
    else if (permission === 'allow' || permission === 'blocked') {
      void Linking.openSettings().catch(() => Alert.alert('Не удалось открыть настройки телефона'));
    }
  }, [permission, refresh]);
  return { permission, onPermission };
}
