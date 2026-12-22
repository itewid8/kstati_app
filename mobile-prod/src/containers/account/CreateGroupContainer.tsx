import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { BackHandler } from 'react-native';
import { useStore } from '@/lib/store';
import type { GroupCategory } from '@/lib/types';
import { CreateGroupScreen } from '@/screens/account/CreateGroupScreen';
import { GroupAccess } from '@/screens/account/GroupAccess';
import { nav, signedInOnly, useInsets } from '../common';
import { backToProfile } from './back';
import type { GroupFrom } from './routes';
import { useAccessRows } from './useAccessRows';

type AccessChoice = ComponentProps<typeof GroupAccess>['initial'];
const INITIAL: AccessChoice = { selectOnly: true, marks: {} };

/**
 * Новая группа: название и категория, затем видимость моих дел. После подтверждения создаётся сразу на телефоне (код приглашения придёт с сервера) и становится
 * текущей. После подтверждения показываем группу вместо формы
 */
export const CreateGroupContainer = signedInOnly(function CreateGroup({ from }: { from: GroupFrom }) {
  const insets = useInsets();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GroupCategory>('other');

  const [choice, setChoice] = useState(INITIAL);
  const [review, setReview] = useState(false);
  const reviewing = useRef(false);
  const done = useRef(false);
  const rows = useAccessRows();

  const show = useCallback((on: boolean) => {
    if (done.current) return;
    reviewing.current = on;
    setReview(on);
  }, []);
  const toForm = useCallback(() => show(false), [show]);

  // Подписка до монтирования GroupAccess: его обработчик новее и вызывается первым
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!reviewing.current) return false;
      toForm();
      return true;
    });
    return () => sub.remove();
  }, [toForm]);

  const onCreate = useCallback(() => {
    if (name.trim()) show(true);
  }, [name, show]);
  const onCancelReview = useCallback(() => {
    if (done.current) return;
    done.current = true;
    backToProfile();
  }, []);
  const onConfirm = useCallback(
    (choice: AccessChoice) => {
      const v = name.trim();
      if (done.current || !v) return;
      done.current = true;
      const st = useStore.getState();
      st.createGroup(v, category, choice);
      const id = useStore.getState().currentGroupId;
      if (id) router.replace(nav.group(id));
      else backToProfile();
      if (id) st.notifyGroup(id, 'Группа создана');
    },
    [name, category],
  );

  if (review) {
    return (
      <GroupAccess
        insets={insets}
        creating
        name={name.trim()}
        category={category}
        count={1}
        initial={choice}
        onChoice={setChoice}
        rows={rows}
        busy={false}
        error={null}
        onBack={toForm}
        onCancel={onCancelReview}
        onConfirm={onConfirm}
      />
    );
  }

  return (
    <CreateGroupScreen
      name={name}
      category={category}
      caption={from === 'onboarding' ? 'Первая группа' : 'Группы'}
      insets={insets}
      onBack={backToProfile}
      onChangeName={setName}
      onChangeCategory={setCategory}
      onCancel={backToProfile}
      onCreate={onCreate}
    />
  );
});
