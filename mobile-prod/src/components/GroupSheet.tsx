/**
 * Окно выбора группы (группа в верхней панели списков и календаря, s.groupSheet): мои группы и управление ими,
 * без групп — создание и вступление по коду. Отдельное окно (Modal): поверх экранов стека и «назад» Android закрывает его
 */
import { BugButton } from './BugButton';
import { ModalShot } from './ModalShot';
import { router } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { groupPickerRows } from '@/adapters/account/groupPicker';
import { accountRoutes } from '@/containers/account/routes';
import { useInsets } from '@/containers/common';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { GroupPickerSheet } from '@/screens/account/GroupPickerSheet';

/** Открыть выбор групп; create / join — сразу страница создания или вступления (как раньше «Новая группа» в профиле) */
export function openGroupSheet(mode: 'list' | 'create' | 'join' = 'list') {
  if (mode === 'create') return router.push(accountRoutes.createGroup());
  if (mode === 'join') return router.push(accountRoutes.joinGroup());
  useStore.getState().setGroupSheet(true);
}

const close = () => useStore.getState().setGroupSheet(false);

export function GroupSheet() {
  const s = useStore(useShallow((st) => ({ visible: st.groupSheet, groups: st.groups, currentGroupId: st.currentGroupId })));
  const insets = useInsets();
  const groups = useMemo(() => groupPickerRows(s), [s]);

  const onPick = useCallback((id: ID) => {
    useStore.getState().selectGroup(id);
    close();
  }, []);
  const onManage = useCallback(() => {
    close();
    router.push('/settings/groups');
  }, []);
  const onCreate = useCallback(() => {
    close();
    router.push(accountRoutes.createGroup());
  }, []);
  const onJoin = useCallback(() => {
    close();
    router.push(accountRoutes.joinGroup());
  }, []);

  return (
    <Modal transparent visible={s.visible} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={close}>
      <ModalShot>
      <View style={styles.fill}>
        <GroupPickerSheet
          visible
          groups={groups}
          bottomInset={insets.bottom}
          onClose={close}
          onPick={onPick}
          onManage={onManage}
          onCreate={onCreate}
          onJoin={onJoin}
        />
      </View>
      <BugButton />
      </ModalShot>
    </Modal>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
