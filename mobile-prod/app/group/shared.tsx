import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text } from '@/ui/ScaledText';
import { fonts } from '@/ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupBack, GroupReturn } from '@/ui/GroupReturn';
import { useTheme } from '@/ui/useTheme';
import { useStore } from '@/lib/store';
import { nav } from '@/containers/common/nav';
import { IdeasContainer } from '@/containers/lists/IdeasContainer';
import { WatchContainer } from '@/containers/lists/WatchContainer';
import { WishesContainer } from '@/containers/lists/WishesContainer';
import TasksTab from '../(tabs)/tasks';

export default function SharedList() {
  const { c } = useTheme();
  const { list, groupId } = useLocalSearchParams<{ list: string; groupId?: string }>();
  const meId = useStore((s) => s.me?.id);
  const group = useStore((s) => {
    const id = s.me?.id;
    return groupId && id ? s.groups.find((g) => g.id === groupId && g.memberIds.includes(id)) : undefined;
  });
  const isCurrent = useStore((s) => s.currentGroupId === groupId);
  // Группа из ссылки применяется один раз: дальше фильтром управляет пользователь
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const availableId = group?.id;
  const groupName = group?.name;
  const Content = list === 'tasks' ? TasksTab : list === 'watch' ? WatchContainer
    : list === 'wishes' ? WishesContainer : list === 'ideas' ? IdeasContainer : null;
  const valid = !!Content;

  useEffect(() => {
    if (!valid || !availableId || appliedId === availableId) return;
    const s = useStore.getState();
    if (s.currentGroupId !== availableId) s.selectGroup(availableId);
    setAppliedId(availableId);
  }, [valid, availableId, appliedId]);

  const groupReturn = useMemo(() => ({
    label: groupName ? `Назад в группу «${groupName}»` : 'Назад',
    back: () => {
      if (router.canGoBack()) router.back();
      else if (availableId) router.replace(nav.group(availableId));
      else router.replace('/settings');
    },
  }), [availableId, groupName]);

  if (!Content) return <Redirect href="/settings" />;
  // Без groupId — прежняя ссылка. Иначе ждём доступную группу, чтобы не показать чужой список
  const ready = !groupId || (!!availableId && (isCurrent || appliedId === availableId));
  return (
    <GroupReturn.Provider value={groupReturn}>
      {ready ? <Content /> : (
        <SafeAreaView style={{ flex: 1, paddingHorizontal: 16, backgroundColor: c.bg }}>
          <GroupBack />
          {meId && !availableId ? <Text style={{ color: c.text, fontFamily: fonts.sans400, fontSize: 16, marginTop: 12 }}>Группа недоступна</Text> : null}
        </SafeAreaView>
      )}
    </GroupReturn.Provider>
  );
}
