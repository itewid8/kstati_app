import { isFreshEvent } from '@/lib/activity';
import { ALL_GROUPS_NAME, PERSONAL } from '@/lib/visibility';
import { router } from 'expo-router';
import { GroupReturn } from '@/ui/GroupReturn';
import { toTab } from './go';
import { useCallback, useContext, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { meBadge, wishOwnerOf } from '@/adapters/common/people';
import { useStore } from '@/lib/store';
import type { PersonColor } from '@/lib/types';
import { toggleRecording } from '@/lib/voice';
import type { NavTab } from '@/ui';
import { nav } from './nav';
import { usePersonColors } from './usePersonColors';
import { NO_ME } from './useSnapshot';

/** Общее для экранов с верхней панелью и нижней навигацией. Контейнер берёт только нужные экрану ключи */
export type Chrome = {
  /** Кнопка профиля: буква и цвет */
  me: { letter: string; color: PersonColor };
  /** Точка на колокольчике: в ленте есть непросмотренное */
  hasNews: boolean;
  /** Для календаря оставляем исходный регистр названия группы */
  groupLabel: string;
  onNavigate: (tab: NavTab) => void;
  onRec: () => void;
  onOpenFeed: () => void;
  onOpenSettings: () => void;
  /** Выбор группы (списки) и группа в шапке календаря — одно окно GroupSheet */
  onPickGroup: () => void;
  onOpenGroup: () => void;
};

const openFeed = () => router.push({ pathname: '/activity', params: { news: '1' } });
const openSettings = () => router.push(nav.profile());
const openGroupSheet = () => useStore.getState().setGroupSheet(true);
const rec = () => toggleRecording();

/** active — вкладка экрана: её кнопка возвращает к началу вкладки (из плана — к календарю) */
export function useChrome(active: NavTab): Chrome {
  const fromGroup = useContext(GroupReturn) !== null;
  const people = useStore(useShallow((s) => ({ me: s.me ?? NO_ME, users: s.users, groups: s.groups })));
  // Колокольчик — только чужое: свои события и скрытый подарок моей хотелки (сюрприз) не в счёт
  const hasNews = useStore((s) => {
    const meId = s.me?.id;
    return s.activity.some(
      (e) => isFreshEvent(e, meId, s.activitySeen) && !(e.kind === 'wish.done' && (e.scope === `u:${meId}` || wishOwnerOf(e, s.wishes) === meId)),
    );
  });
  const groupName = useStore((s) => (s.currentGroupId === PERSONAL ? (s.groups.length ? ALL_GROUPS_NAME : 'Личное') : (s.groups.find((g) => g.id === s.currentGroupId)?.name ?? '')));
  const colors = usePersonColors(people);
  const badge = useMemo(() => meBadge(people, colors), [people, colors]);
  // Синхронизация заменяет me и users новыми объектами — кнопка профиля меняется, только если поменялись буква или цвет
  const me = useMemo(() => ({ letter: badge.letter, color: badge.color }), [badge.letter, badge.color]);

  // Чужая вкладка — переключение (стек той вкладки сохраняется), своя — к её началу
  // Из группы — меняем список на месте: история не растёт, «Назад» ведёт в исходную карточку
  const onNavigate = useCallback(
    (tab: NavTab) => {
      if (fromGroup) {
        if (tab === 'home') toTab(tab);
        else if (tab !== active) router.setParams({ list: tab });
        return;
      }
      if (tab === 'tasks') useStore.getState().openToday('week');
      if (tab === active) router.dismissTo(nav.tab(tab));
      else router.navigate(nav.tab(tab));
    },
    [active, fromGroup],
  );

  return useMemo(
    () => ({
      me,
      hasNews,
      groupLabel: groupName,
      onNavigate,
      onRec: rec,
      onOpenFeed: openFeed,
      onOpenSettings: openSettings,
      onPickGroup: openGroupSheet,
      onOpenGroup: openGroupSheet,
    }),
    [me, hasNews, groupName, onNavigate],
  );
}
