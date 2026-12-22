import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { BackHandler } from 'react-native';
import type { GroupPreview } from '@/lib/ops';
import { useStore } from '@/lib/store';
import { GroupAccess } from '@/screens/account/GroupAccess';
import { JoinGroupScreen } from '@/screens/account/JoinGroupScreen';
import { nav, signedInOnly, useInsets } from '../common';
import { backToProfile } from './back';
import type { GroupFrom } from './routes';
import { useAccessRows } from './useAccessRows';

type AccessChoice = ComponentProps<typeof GroupAccess>['initial'];

/**
 * Вступить по коду: код проверяет сервер (нужна связь), затем видимость моих дел и само вступление. Не подошёл или нет связи — код остаётся, под ним причина.
 * После подтверждения показываем группу вместо формы
 */
export const JoinGroupContainer = signedInOnly(function JoinGroup({ from }: { from: GroupFrom }) {
  const insets = useInsets();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [draft, setDraft] = useState<{ id: string; choice: AccessChoice } | null>(null);
  const reviewing = useRef(false);
  const lock = useRef(false);
  const seq = useRef(0);
  const rows = useAccessRows();
  const initial = useMemo<AccessChoice | null>(
    () => preview && { selectOnly: preview.selectOnly, marks: preview.marks },
    [preview],
  );

  // Снять блокировку; ответ на незавершённый запрос больше не нужен
  const release = useCallback(() => {
    seq.current++;
    lock.current = false;
    setBusy(false);
  }, []);
  const begin = useCallback(() => {
    lock.current = true;
    setBusy(true);
    setError(null);
    return ++seq.current;
  }, []);
  const show = useCallback((p: GroupPreview | null) => {
    reviewing.current = !!p;
    setPreview(p);
    setError(null);
  }, []);
  const toForm = useCallback(() => {
    if (!lock.current) show(null);
  }, [show]);

  // Подписка до монтирования GroupAccess: его обработчик новее и вызывается первым
  useEffect(() => {
    const invalidate = () => { seq.current++; };
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!reviewing.current) {
        release();
        return false;
      }
      toForm();
      return true;
    });
    return () => {
      sub.remove();
      invalidate();
    };
  }, [release, toForm]);

  const onLeaveForm = useCallback(() => {
    release();
    backToProfile();
  }, [release]);
  const onCancelReview = useCallback(() => {
    if (lock.current) return;
    lock.current = true;
    backToProfile();
  }, []);
  const onChangeCode = useCallback(
    (t: string) => {
      release();
      setDraft(null);
      setCode(t);
      setError(null);
    },
    [release],
  );
  const onJoin = useCallback(async () => {
    if (lock.current || !code) return;
    const req = begin();
    const st = useStore.getState();
    const res = await st.previewGroup(code);
    if (req !== seq.current || st.session !== useStore.getState().session) return;
    if (typeof res !== 'string' && res.member) {
      st.selectGroup(res.id);
      router.replace(nav.group(res.id));
      st.notifyGroup(res.id, 'Вы уже в этой группе');
      return;
    }
    release();
    if (typeof res === 'string') setError(res);
    else show(res);
  }, [code, begin, release, show]);
  const onConfirm = useCallback(
    async (choice: AccessChoice) => {
      if (lock.current || !preview) return;
      const req = begin();
      const st = useStore.getState();
      const err = await st.joinGroup(code, preview.id, choice);
      if (req !== seq.current || st.session !== useStore.getState().session) return;
      if (err !== null) {
        release();
        setError(err);
        return;
      }
      // Блокировку не снимаем: экран закрывается
      router.replace(nav.group(preview.id));
      st.notifyGroup(preview.id, 'Вы в группе');
    },
    [code, preview, begin, release],
  );

  if (preview && initial) {
    return (
      <GroupAccess
        insets={insets}
        creating={false}
        name={preview.name}
        category={preview.category}
        count={preview.count}
        initial={draft?.id === preview.id ? draft.choice : initial}
        onChoice={choice => setDraft({ id: preview.id, choice })}
        rows={rows}
        busy={busy}
        error={error}
        onBack={toForm}
        onCancel={onCancelReview}
        onConfirm={onConfirm}
      />
    );
  }

  return (
    <JoinGroupScreen
      code={code}
      error={!!error}
      errorText={error}
      busy={busy}
      caption={from === 'onboarding' ? 'Первая группа' : 'Группы'}
      insets={insets}
      onBack={onLeaveForm}
      onChangeCode={onChangeCode}
      onCancel={onLeaveForm}
      onJoin={onJoin}
    />
  );
});
