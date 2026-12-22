import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { GroupReturn } from '@/ui/GroupReturn';
import { IdeasContainer } from '@/containers/lists/IdeasContainer';
import { WatchContainer } from '@/containers/lists/WatchContainer';
import { WishesContainer } from '@/containers/lists/WishesContainer';
import TasksTab from '../(tabs)/tasks';

const back = () => router.canGoBack() ? router.back() : router.replace('/settings');

export default function SharedList() {
  const { list } = useLocalSearchParams<{ list: string }>();
  const Content = list === 'tasks' ? TasksTab : list === 'watch' ? WatchContainer
    : list === 'wishes' ? WishesContainer : list === 'ideas' ? IdeasContainer : null;
  if (!Content) return <Redirect href="/settings" />;
  return <GroupReturn.Provider value={back}><Content /></GroupReturn.Provider>;
}
