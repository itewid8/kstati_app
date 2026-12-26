// Домой: сводка на сегодня и завтра, поиск, лента, добавление
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { homeData } from '@/adapters/home';
import { eventNote, wishOwnerOf } from '@/adapters/common/people';
import { parseWishKey } from '@/adapters/lists/wishes';
import { emptyDraft } from '@/components/CardSheet';
import { addDays, fromISODate, toISODate } from '@/lib/dates';
import { occurrences } from '@/lib/recur';
import { supersedeKey } from '@/lib/quarantine';
import { useStore } from '@/lib/store';
import type { ID, Task } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';
import { HomeScreen } from '@/screens/home/HomeScreen';
import type { HomeHit, HomeKind } from '@/screens/home/types';
import { accountRoutes } from './account/routes';
import { openSyncIssues } from './account/syncIssues';
import {
  NEW_NOTE,
  nav,
  openTaskEditor,
  signedInOnly,
  type StoreState,
  toTopic,
  useChrome,
  useClock,
  useInsets,
  usePersonColors,
} from './common';
import { pickSnapshot, useFeedSnapshot, withCompletion } from './common/useSnapshot';
import { openItem } from './lists/WatchContainer';
import { openWish } from './lists/WishesContainer';
import { openQuickActions } from './quick/quickStore';

type Router = ReturnType<typeof useRouter>;

const GONE = 'Запись больше недоступна';
const TOPIC_PREFIX = 'topic:';

const gone = (st: StoreState): void => {
  st.notice(GONE);
};

/** Раз дела ещё есть: null — раз удалён или вне серии; у неповторяющегося дела раз не нужен */
function liveOcc(t: Task, occ: string | undefined): { occ: string | undefined } | null {
  if (!occ) return { occ: undefined };
  if (!t.repeat || !occurrences(t, occ, occ).length) return null;
  return { occ };
}

/** Удержание — окно дела (если можно править), тап — быстрые действия */
function openTask(st: StoreState, t: Task, occ: string | undefined, edit: boolean): void {
  if (edit && canEditTask(t, st.groups, st.me?.id)) openTaskEditor(t.id, occ);
  else openQuickActions(occ ? { kind: 'task', id: t.id, occ } : { kind: 'task', id: t.id });
}

/** Хотелка по владельцу и id: править — только свою, остальное — быстрые действия */
function openWishRef(st: StoreState, ownerId: ID, id: ID, edit: boolean): void {
  const w = st.wishes.find((x) => x.ownerId === ownerId && x.id === id);
  if (!w) {
    gone(st);
    return;
  }
  const key = `${w.ownerId}/${w.id}`;
  if (edit && !!st.me?.id && w.ownerId === st.me.id) {
    openWish(key);
    return;
  }
  const ref = parseWishKey(key);
  if (ref) openQuickActions({ kind: 'wish', ...ref });
  else gone(st);
}

/** Фильм — только из моих групп */
function openWatch(st: StoreState, id: ID, edit: boolean): void {
  const w = st.watch.find((x) => x.id === id);
  if (!w || !st.groups.some((g) => g.id === w.groupId)) {
    gone(st);
    return;
  }
  if (edit) openItem(w.id);
  else openQuickActions({ kind: 'watch', id: w.id });
}

/** Идея: удержание — заметка; тап — быстрые действия у своей, чужую только посмотреть */
function openIdea(st: StoreState, router: Router, id: ID, edit: boolean): void {
  const idea = st.ideas.find((x) => x.id === id);
  if (!idea) {
    gone(st);
    return;
  }
  const mine = !!st.me?.id && idea.ownerId === st.me.id;
  if (edit || !mine) router.push(nav.note(idea.id));
  else openQuickActions({ kind: 'idea', id: idea.id });
}

function openTopic(st: StoreState, id: ID): void {
  const topic = st.topics.find((x) => x.id === id);
  if (!topic) {
    gone(st);
    return;
  }
  toTopic(topic.id);
}

function openGroup(st: StoreState, router: Router, groupId: ID | undefined): void {
  const g = groupId ? st.groups.find((x) => x.id === groupId) : undefined;
  if (!g) {
    gone(st);
    return;
  }
  router.push(nav.group(g.id));
}

function openHit(st: StoreState, router: Router, hit: HomeHit, edit: boolean): void {
  if (!st.me) return;
  switch (hit.kind) {
    case 'task': {
      const t = st.tasks.find((x) => x.id === hit.id);
      const live = t ? liveOcc(t, hit.occ) : null;
      if (!t || !live) {
        gone(st);
        return;
      }
      openTask(st, t, live.occ, edit);
      return;
    }
    case 'wish': {
      const ref = parseWishKey(hit.key);
      if (!ref || ref.id !== hit.id) {
        gone(st);
        return;
      }
      openWishRef(st, ref.ownerId, ref.id, edit);
      return;
    }
    case 'watch':
      openWatch(st, hit.id, edit);
      return;
    case 'note':
      if (hit.key.startsWith(TOPIC_PREFIX)) openTopic(st, hit.id);
      else openIdea(st, router, hit.id, edit);
      return;
  }
}

/** Событие ленты: текущая запись по типу, участники и название — группа, удалённое не раскрываем */
export function openEvent(st: StoreState, router: Router, id: string, edit: boolean): void {
  if (!st.me) return;
  const a = withCompletion(pickSnapshot(st), st.undo).activity.find((x) => x.id === id);
  if (!a) {
    gone(st);
    return;
  }
  st.markActivitySeen([id]);
  const kind: string = a.kind;
  const dot = kind.indexOf('.');
  const type = dot < 0 ? kind : kind.slice(0, dot);
  const action = dot < 0 ? '' : kind.slice(dot + 1);
  if (type === 'member' || type === 'group') {
    openGroup(st, router, a.groupId);
    return;
  }
  if (action === 'delete') return st.notice('Запись удалена');
  if (!a.itemId || (a.groupId && !st.groups.some((g) => g.id === a.groupId))) {
    gone(st);
    return;
  }
  const itemId = a.itemId;
  switch (type) {
    case 'task': {
      const t = st.tasks.find((x) => x.id === itemId);
      if (!t) {
        gone(st);
        return;
      }
      const live = t.repeat && a.date ? liveOcc(t, a.date) : null;
      openTask(st, t, live?.occ, edit);
      return;
    }
    case 'watch':
      if (!st.watch.some((w) => w.id === itemId && w.groupId === a.groupId)) return gone(st);
      openWatch(st, itemId, edit);
      return;
    case 'wish': {
      const owner = wishOwnerOf(a, st.wishes);
      const w = st.wishes.find((x) => x.id === itemId && x.ownerId === owner);
      if (!w) {
        gone(st);
        return;
      }
      openWishRef(st, w.ownerId, w.id, edit);
      return;
    }
    case 'idea':
      if (!eventNote(a, st, st.me.id)) return gone(st);
      openIdea(st, router, itemId, edit);
      return;
    case 'topic':
      openTopic(st, itemId);
      return;
    default:
      openGroup(st, router, a.groupId);
  }
}

const pickStatus = (st: StoreState) => ({ offline: st.net === 'offline', outbox: st.outbox, quarantine: st.quarantine });

export const HomeContainer = signedInOnly(function HomeContainer() {
  const router = useRouter();
  const s = useFeedSnapshot();
  const colors = usePersonColors(s);
  const { today } = useClock();
  const insets = useInsets();
  const { me, hasNews, groupLabel, onNavigate, onRec, onOpenFeed, onOpenSettings, onPickGroup } = useChrome('home');
  const data = useMemo(() => homeData(s, colors, today), [s, colors, today]);

  const { offline, outbox, quarantine } = useStore(useShallow(pickStatus));
  // Те же счётчики, что в меню разбора ошибок. Окончательный отказ тоже требует внимания.
  const pending = useMemo(() => new Set(outbox.map(supersedeKey)).size, [outbox]);

  const onCreateGroup = useCallback(() => {
    router.push(accountRoutes.createGroup('onboarding'));
  }, [router]);
  const onJoinGroup = useCallback(() => {
    router.push(accountRoutes.joinGroup('onboarding'));
  }, [router]);

  const offerGroup = useCallback(
    (title: string) => {
      useStore.getState().setMenu({
        title,
        actions: [
          { label: 'Создать группу', onPress: onCreateGroup },
          { label: 'Войти по коду', onPress: onJoinGroup },
        ],
      });
    },
    [onCreateGroup, onJoinGroup],
  );

  const onCreate = useCallback(
    (kind: HomeKind) => {
      const st = useStore.getState();
      const hasGroup = st.groups.length > 0;
      switch (kind) {
        case 'task':
          if (!hasGroup) offerGroup('Дела планируют вместе — создайте группу или войдите по коду');
          else router.push(nav.taskEditor({ date: today }));
          return;
        case 'watch':
          if (!hasGroup) offerGroup('Фильмы собирают вместе — создайте группу или войдите по коду');
          else st.setCard({ source: 'manual', items: [emptyDraft('watch')], editing: true });
          return;
        case 'wish':
          st.setCard({ source: 'manual', items: [emptyDraft('wish')], editing: true });
          return;
        case 'note':
          router.push(nav.note(NEW_NOTE));
          return;
      }
    },
    [offerGroup, router, today],
  );

  const onAllTasks = useCallback((tomorrow = false) => {
    useStore.getState().setCalendarDate(tomorrow ? toISODate(addDays(fromISODate(today), 1)) : today);
    router.navigate(nav.tab('tasks'));
  }, [today, router]);

  const onOpen = useCallback((hit: HomeHit, edit: boolean) => openHit(useStore.getState(), router, hit, edit), [router]);

  const onToggle = useCallback((hit: HomeHit) => {
    const st = useStore.getState();
    if (hit.kind === 'wish') st.setReceived(hit.id, !hit.done);
    if (hit.kind !== 'task') return;
    const t = st.tasks.find((x) => x.id === hit.id);
    const live = t ? liveOcc(t, hit.occ) : null;
    if (!t || !live) {
      gone(st);
      return;
    }
    st.toggleTask(t.id, live.occ);
  }, []);

  const onEvent = useCallback((id: string, edit: boolean) => openEvent(useStore.getState(), router, id, edit), [router]);

  const onSync = useCallback(() => {
    openSyncIssues();
  }, []);

  return (
    <HomeScreen
      insets={insets}
      tomorrowLabel={data.tomorrowLabel}
      today={data.today}
      tomorrow={data.tomorrow}
      activity={data.activity}
      search={data.search}
      scopes={data.scopes}
      recall={data.recall}
      groupLabel={groupLabel || 'Группы'}
      hasGroups={s.groups.length > 0}
      me={me}
      hasNews={hasNews}
      offline={offline}
      pending={pending}
      rejected={quarantine.length}
      onNavigate={onNavigate}
      onPickGroup={onPickGroup}
      onOpenNews={onOpenFeed}
      onOpenFeed={() => router.push(nav.activity())}
      onOpenSettings={onOpenSettings}
      onRec={onRec}
      onCreate={onCreate}
      onAllTasks={onAllTasks}
      onOpen={onOpen}
      onToggle={onToggle}
      onEvent={onEvent}
      onCreateGroup={onCreateGroup}
      onJoinGroup={onJoinGroup}
      onSync={onSync}
    />
  );
});
