import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { activityProps } from '@/adapters/lists/activity';
import { wishOwnerOf } from '@/adapters/common/people';
import { useStore } from '@/lib/store';
import { fetchActivity } from '@/lib/sync';
import type { ID } from '@/lib/types';
import { ActivityScreen } from '@/screens/lists/ActivityScreen';
import { backOrTab, nav, openTaskEditor, signedInOnly, toTab, toTopic, useClock, useInsets, usePersonColors, useSnapshot } from '../common';
import { holdWatch, holdWish } from '../quick/quickStore';

const back = () => backOrTab('tasks');

const GONE = 'Запись больше недоступна';

/**
 * Куда ведёт событие. Лента — корневой экран: во вкладки — toTab / toTopic (лента закрывается, второго (tabs) нет),
 * окна дела и группы — поверх ленты. Хотелки — быстрые действия, ищем у ВЛАДЕЛЬЦА (автор подарка — даритель, а не владелец);
 * дело — его окно (удалённое — день в календаре); «Смотреть» — быстрые действия, ищем в группе события; участники и название — группа
 */
function openEvent(id: ID) {
  const st = useStore.getState();
  const e = st.activity.find((x) => x.id === id);
  if (!e) return st.notice(GONE);
  const deleted = e.kind.endsWith('.delete');
  if (e.kind.startsWith('wish.')) {
    const owner = wishOwnerOf(e, st.wishes);
    const visible = owner === st.me?.id || st.groups.some((g) => g.memberIds.includes(owner));
    const w = !deleted && visible ? st.wishes.find((x) => x.id === e.itemId && x.ownerId === owner) : undefined;
    return w ? holdWish(`${w.ownerId}/${w.id}`) : st.notice(GONE);
  }
  if (e.kind === 'topic.share' && e.itemId) return toTopic(e.itemId);
  if (e.scope === 'self:' + st.me?.id && e.itemId) {
    if (e.kind !== 'idea.delete' && e.kind.startsWith('idea.') && st.ideas.some((i) => i.id === e.itemId && i.ownerId === st.me?.id)) {
      return router.push(nav.note(e.itemId));
    }
    if (e.kind !== 'task.delete' && e.kind.startsWith('task.') && st.tasks.some((t) => t.id === e.itemId && t.createdBy === st.me?.id)) {
      return openTaskEditor(e.itemId);
    }
    return st.notice(GONE);
  }
  if (!e.groupId || !st.groups.some((g) => g.id === e.groupId)) return st.notice(GONE);
  if (e.kind.startsWith('watch.')) {
    const w = deleted ? undefined : st.watch.find((x) => x.id === e.itemId && x.groupId === e.groupId);
    return w ? holdWatch(w.id) : st.notice(GONE);
  }
  st.selectGroup(e.groupId);
  if (e.kind.startsWith('task.')) {
    const task = e.kind !== 'task.delete' && e.itemId ? st.tasks.find((t) => t.id === e.itemId) : undefined;
    if (task) return openTaskEditor(task.id);
    if (e.date) st.setCalendarDate(e.date);
    return toTab('tasks');
  }
  router.push(nav.group(e.groupId));
}

/** C-Activity: лента всех групп; при открытии — свежие события с сервера, просмотрено — только по «Прочитать все» */
export const ActivityContainer = signedInOnly(function Activity() {
  const s = useSnapshot();
  const { today } = useClock();
  const insets = useInsets();
  // Что было непросмотренным при входе, подсвечено до «Прочитать все»
  const [seenBefore, setSeenBefore] = useState(() => useStore.getState().activitySeen);
  const colors = usePersonColors(s);
  // Первая загрузка ленты на этом телефоне: старое новым не считается (mergeActivity) — берём отметку после неё
  const seen = seenBefore || s.activitySeen;
  const data = useMemo(() => activityProps(s, colors, { today }, seen), [s, colors, today, seen]);

  useEffect(() => {
    void fetchActivity(true);
  }, []);

  const markAllSeen = useCallback(() => {
    useStore.getState().markActivitySeen();
    setSeenBefore(useStore.getState().activitySeen);
  }, []);

  return <ActivityScreen {...data} insets={insets} onBack={back} onOpenEvent={openEvent} onMarkAllSeen={markAllSeen} />;
});
