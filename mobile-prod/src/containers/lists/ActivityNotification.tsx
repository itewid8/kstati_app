import { usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { activityProps } from '@/adapters/lists/activity';
import { isFreshEvent } from '@/lib/activity';
import { useStore } from '@/lib/store';
import { ActivityBanner } from '@/screens/lists/components/ActivityBanner';
import { personTile, useTheme } from '@/ui/useTheme';
import { useClock, usePersonColors, useSnapshot } from '../common';
import { useBottomSpace } from '../common/layout';
import { openEvent } from '../HomeContainer';
import { useQuick } from '../quick/quickStore';

const tabs = new Set(['/home', '/tasks', '/wishes', '/ideas', '/watch']);

/** Слушаем только поступления в открытой вкладке. Скрытие не меняет статус прочтения. */
export function ActivityNotification() {
  const path = usePathname();
  const [id, setId] = useState<string>();
  const busy = useStore((s) => !!(s.undo || s.card || s.groupSheet || s.menu));
  const quick = useQuick((s) => !!s.target);
  useEffect(() => {
    setId(undefined);
    if (!tabs.has(path)) return;
    return useStore.subscribe((s, before) => {
      if (s.activity === before.activity || !before.activitySynced || !s.me || s.me.id !== before.me?.id) return;
      const last = before.activity[0]?.id ?? '';
      const incoming = s.activity.find((e) => e.id > last && isFreshEvent(e, s.me?.id, s.activitySeen));
      if (incoming) setId(incoming.id);
    });
  }, [path]);
  useEffect(() => {
    if (!id || busy || quick) return;
    const timeout = setTimeout(() => setId(undefined), 7000);
    return () => clearTimeout(timeout);
  }, [id, busy, quick]);
  return id && !busy && !quick && tabs.has(path) ? <Notification key={id} id={id} hide={() => setId(undefined)} /> : null;
}

function Notification({ id, hide }: { id: string; hide: () => void }) {
  const s = useSnapshot();
  const colors = usePersonColors(s);
  const { today } = useClock();
  const theme = useTheme();
  const router = useRouter();
  const bottom = useBottomSpace();
  const source = s.activity.find(e => e.id === id);
  if (!source) return null;
  const e = activityProps({ ...s, activity: [source] }, colors, { today }, s.activitySeen).days[0]?.events[0];
  if (!e?.fresh || e.blocked) return null;
  const open = (edit: boolean) => {
    hide();
    openEvent(useStore.getState(), router, id, edit);
  };
  return <ActivityBanner bottom={bottom} onDismiss={hide} row={{
    ...personTile(e.person.color, theme), letter: e.person.letter, name: e.person.name, text: e.action ?? e.text,
    target: e.target, info: e.info, meta: 'сейчас', gone: e.gone, onPress: () => open(false), onLongPress: () => open(true),
  }} />;
}
