import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { activityProps } from '@/adapters/lists/activity';
import { useStore } from '@/lib/store';
import { fetchActivity } from '@/lib/sync';
import { ActivityScreen } from '@/screens/lists/ActivityScreen';
import { fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { openEvent } from '../HomeContainer';
import { backOrTab, signedInOnly, useClock, useInsets, usePersonColors } from '../common';
import { useFeedSnapshot } from '../common/useSnapshot';
import { spacing, controlSize } from '@/ui/tokens';

const back = () => backOrTab('home');

export const ActivityContainer = signedInOnly(function Activity() {
  const s = useFeedSnapshot();
  const { today } = useClock();
  const insets = useInsets();
  const colors = usePersonColors(s);
  const { c } = useTheme();
  const router = useRouter();
  const { news } = useLocalSearchParams<{ news?: string }>();
  const offline = useStore((st) => st.net === 'offline');
  const data = useMemo(() => activityProps(s, colors, { today }, s.activitySeen), [s, colors, today]);
  const [undo, setUndo] = useState<{ ids: string[]; stamp: number; user: string }>();

  useEffect(() => { void fetchActivity(true); }, []);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), 2500);
    return () => clearTimeout(timer);
  }, [undo]);

  return (
    <View style={{ flex: 1 }}>
      <ActivityScreen {...data} insets={insets} groups={s.groups} initialNew={news === '1'} offline={offline}
        onBack={back} onOpenEvent={(id, edit) => {
          const event = data.days.flatMap(d => d.events).find(e => e.id === id);
          const st = useStore.getState();
          if (event?.blocked || event?.gone) st.markActivitySeen([id]);
          else openEvent(st, router, id, edit);
        }}
        onMarkAllSeen={(ids) => setUndo({ ids, stamp: useStore.getState().markActivitySeen(ids), user: s.me.id })} />
      {undo && undo.user === s.me.id ? (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 11,
          paddingHorizontal: spacing[12], minHeight: controlSize[52], backgroundColor: c.text,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: c.bg, fontFamily: fonts.sans500, fontSize: 14 }}>Прочитано · {undo.ids.length}</Text>
          <Pressable accessibilityRole="button" style={{ minHeight: controlSize[44], justifyContent: 'center' }} onPress={() => {
            useStore.getState().undoActivityRead(undo.ids, undo.stamp);
            setUndo(undefined);
          }}>
            <Text style={{ color: c.bg, fontFamily: fonts.sans600, fontSize: 14 }}>Отменить</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});
