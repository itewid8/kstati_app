import { Redirect, router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text } from '@/ui/ScaledText';
import { fonts } from '@/ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupBack, GroupReturn } from '@/ui/GroupReturn';
import { useTheme } from '@/ui/useTheme';
import { useStore } from '@/lib/store';
import { PERSONAL } from '@/lib/visibility';
import { toTab } from '@/containers/common/go';
import { nav } from '@/containers/common/nav';
import { IdeasContainer } from '@/containers/lists/IdeasContainer';
import { WatchContainer } from '@/containers/lists/WatchContainer';
import { WishesContainer } from '@/containers/lists/WishesContainer';
import TasksTab from '../(tabs)/tasks';
import { spacing } from '@/ui/tokens';

type ListTab = 'wishes' | 'tasks' | 'ideas' | 'watch';

// Только то, что нужно от навигатора: состояние стека и отправка действия
type StackNavigation = {
  getState: () => { index: number; routes: { key: string; name: string; params?: object }[] } | undefined;
  dispatch: (action: { type: string; source?: string; payload?: object }) => void;
};

// Карточка указанной группы, лежащая в стеке прямо под общим списком
function previousCard(navigation: StackNavigation, id: string) {
  const state = navigation.getState();
  const route = state ? state.routes[state.index - 1] : undefined;
  if (!route || route.name !== 'group/[id]') return undefined;
  return (route.params as { id?: string } | undefined)?.id === id ? route : undefined;
}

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
  const tab: ListTab | null = list === 'tasks' || list === 'watch' || list === 'wishes' || list === 'ideas' ? list : null;
  const navigation = useNavigation<StackNavigation>();
  // Человек сам сменил группу в фильтре этого экрана
  const groupChanged = useRef(false);

  useEffect(() => {
    if (!valid || !availableId || appliedId === availableId) return;
    const s = useStore.getState();
    if (s.currentGroupId !== availableId) s.selectGroup(availableId);
    setAppliedId(availableId);
  }, [valid, availableId, appliedId]);

  const groupReturn = useMemo(() => ({
    label: groupName ? `Назад в группу «${groupName}»` : 'Назад',
    back: () => {
      // После смены фильтра без подходящей карточки в стеке заменяем список карточкой новой группы
      if (groupChanged.current && availableId && !previousCard(navigation, availableId)) {
        router.replace(nav.group(availableId));
        return;
      }
      if (router.canGoBack()) router.back();
      else if (availableId) router.replace(nav.group(availableId));
      else router.replace('/settings');
    },
  }), [availableId, groupName, navigation]);

  // Только явный выбор в открытом фильтре, пока этот экран в фокусе
  useFocusEffect(useCallback(() => {
    if (!tab || !groupId || !availableId) return;
    return useStore.subscribe((next, prev) => {
      const nextId = next.currentGroupId;
      if (!prev.groupSheet || nextId === prev.currentGroupId || next.groups !== prev.groups) return;
      if (nextId === PERSONAL) {
        toTab(tab);
        return;
      }
      if (nextId === groupId) return;
      const userId = next.me?.id;
      const target = userId ? next.groups.find((g) => g.id === nextId && g.memberIds.includes(userId)) : undefined;
      if (!target) return;
      groupChanged.current = true;
      const card = previousCard(navigation, groupId);
      if (card) navigation.dispatch({ type: 'SET_PARAMS', source: card.key, payload: { params: { id: target.id } } });
      router.setParams({ groupId: target.id });
    });
  }, [tab, groupId, availableId, navigation]));

  if (!Content) return <Redirect href="/settings" />;
  // Без groupId — прежняя ссылка. Иначе ждём доступную группу, чтобы не показать чужой список
  const ready = !groupId || (!!availableId && (isCurrent || appliedId === availableId));
  return (
    <GroupReturn.Provider value={groupReturn}>
      {ready ? <Content /> : (
        <SafeAreaView style={{ flex: 1, paddingHorizontal: spacing[16], backgroundColor: c.bg }}>
          <GroupBack />
          {meId && !availableId ? <Text style={{ color: c.text, fontFamily: fonts.sans400, fontSize: 16, marginTop: spacing[12] }}>Группа недоступна</Text> : null}
        </SafeAreaView>
      )}
    </GroupReturn.Provider>
  );
}
