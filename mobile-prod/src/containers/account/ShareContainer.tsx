/**
 * Мои дела в группе: режим и отметки редактируются черновиком, store меняется только по подтверждению.
 * Старые ссылки с join ведут на этот же экран.
 */
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { GroupAccess, type AccessChoice } from '@/screens/account/GroupAccess';
import { nav, resetTo, signedInOnly, useInsets, type StoreState } from '../common';
import type { GroupFrom } from './routes';
import { useAccessRows } from './useAccessRows';

type Group = StoreState['groups'][number];
type Opened = { group: Group; choice: AccessChoice };

const SAVE_FAILED = 'Не удалось сохранить доступ. Попробуйте ещё раз.';

const findGroup = (s: StoreState, id: ID, me: ID) => s.groups.find((g) => g.id === id && g.memberIds.includes(me));

/** Исходные настройки на момент открытия; только явные отметки моих дел, кроме «Только я» */
function openAccess(id: ID, me: ID): Opened | null {
  const s = useStore.getState();
  const group = findGroup(s, id, me);
  if (!group) return null;
  const marks = s.tasks.flatMap((t): [string, boolean][] => {
    if (t.createdBy !== me || t.only) return [];
    const mark = t.share?.[group.id] ?? (t.groupId === group.id ? true : undefined);
    return mark === undefined ? [] : [[t.id, mark]];
  });
  return { group, choice: { selectOnly: (group.selectOnly ?? []).includes(me), marks: Object.fromEntries(marks) } };
}

type SessionProps = { id: ID; me: ID; join: boolean };

function AccessSession(props: SessionProps) {
  const [opened] = useState(() => openAccess(props.id, props.me));
  if (!opened) return <Redirect href="/tasks" />;
  return <AccessEditor {...props} opened={opened} />;
}

function AccessEditor({ id, me, join, opened }: SessionProps & { opened: Opened }) {
  const insets = useInsets();
  const rows = useAccessRows();
  const group = useStore((s) => findGroup(s, id, me));
  const member = !!group;
  const shown = group ?? opened.group;

  const [editing, setEditing] = useState(opened.choice);
  const [draft, setDraft] = useState(opened.choice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const left = useRef(false);
  const alive = useRef(false);
  const focused = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (member || left.current || useStore.getState().me?.id !== me) return;
      left.current = true;
      resetTo('/tasks');
    }, [member, me]),
  );

  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    // По старой ссылке вступления позади экран приглашения, поэтому сразу открываем карточку
    if (!join && router.canGoBack()) router.back();
    else router.replace(nav.group(id));
  }, [id, join]);

  const onChoice = useCallback((next: AccessChoice) => {
    if (saving.current || left.current) return;
    setDraft(next);
    setError(null);
  }, []);

  const onConfirm = useCallback(
    async (choice: AccessChoice) => {
      // ref, а не state: второй тап может прийти до перерисовки
      if (saving.current || left.current) return;
      const start = useStore.getState();
      if (start.me?.id !== me || !findGroup(start, id, me)) return;
      saving.current = true;
      setDraft(choice);
      setError(null);
      setBusy(true);

      let failure: string | null;
      try {
        failure = await start.saveGroupAccess(id, editing, choice);
      } catch {
        failure = SAVE_FAILED;
      }

      // Экран закрыт, либо сменились группа или session: результат уже не для этого экрана
      if (!alive.current || left.current) return;
      const now = useStore.getState();
      if (now.me?.id !== me || now.session !== start.session) return;
      // Членство утрачено: уводит эффект выше
      if (!findGroup(now, id, me)) return;

      if (failure !== null) {
        saving.current = false;
        setBusy(false);
        setError(failure || SAVE_FAILED);
        return;
      }
      setEditing(choice);
      now.notifyGroup(id, 'Доступ сохранён');
      if (focused.current) {
        leave();
        return;
      }
      // Поверх открыт другой экран: не трогаем навигацию, здесь остаётся сохранённый выбор
      saving.current = false;
      setBusy(false);
    },
    [editing, id, leave, me],
  );

  return (
    <GroupAccess
      insets={insets}
      creating={false}
      name={shown.name}
      category={shown.category}
      count={shown.memberIds.length}
      rows={rows}
      busy={busy || !member}
      error={error}
      editing={editing}
      initial={draft}
      onChoice={onChoice}
      onBack={leave}
      onCancel={leave}
      onConfirm={onConfirm}
    />
  );
}

export type ShareContainerProps = { id: ID; join?: GroupFrom | null };

export const ShareContainer = signedInOnly(function Share({ id, join }: ShareContainerProps) {
  const me = useStore((s) => s.me?.id);
  if (!me) return null;
  // key: новая группа или другой человек получают свой снимок и свой черновик
  return <AccessSession key={`${me}:${id}`} id={id} me={me} join={!!join} />;
});
