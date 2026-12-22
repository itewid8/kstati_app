import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Share, StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { groupProps, type GroupSnapshot } from '@/adapters/account/group';
import { useStore } from '@/lib/store';
import { canManageGroup, canRemoveMember, type GroupCategory, type ID } from '@/lib/types';
import { CreateGroupScreen } from '@/screens/account/CreateGroupScreen';
import { GroupScreen, type SharedListKey } from '@/screens/account/GroupScreen';
import { NO_ME, signedInOnly, useClock, useInsets, usePersonColors, type StoreState } from '../common';
import { backToProfile } from './back';
import { accountRoutes } from './routes';

export type GroupContainerProps = { id: ID };

const back = backToProfile;

/** Свежее состояние на момент действия: группа и я в ней, иначе null */
function currentGroup(groupId: ID) {
  const st = useStore.getState();
  const group = st.groups.find((x) => x.id === groupId);
  const meId = st.me?.id;
  if (!group || !meId || !group.memberIds.includes(meId)) return null;
  return { st, group, meId, manage: canManageGroup(group, meId) };
}

/** Назначает и снимает админов только создатель. Подтверждение уже показал GroupScreen */
function setMemberAdmin(groupId: ID, userId: ID, admin: boolean) {
  const now = currentGroup(groupId);
  if (!now || now.group.ownerId !== now.meId || userId === now.meId) return;
  if (!now.group.memberIds.includes(userId) || now.group.adminIds.includes(userId) === admin) return;
  now.st.setAdmin(groupId, userId, admin);
  now.st.notifyGroup(groupId, admin ? 'Права предоставлены' : 'Права сняты');
}

/** Исключают создатель и админы (canRemoveMember). Подтверждение уже показал GroupScreen */
function removeFromGroup(groupId: ID, userId: ID) {
  const now = currentGroup(groupId);
  if (!now || userId === now.meId || !now.group.memberIds.includes(userId)) return;
  if (!canRemoveMember(now.group, now.meId, userId)) return;
  now.st.removeMember(groupId, userId);
  now.st.notifyGroup(groupId, 'Участник исключён');
}

/** Группа пропадёт из хранилища — экран уйдёт сам (эффект в GroupContainer), второй back() увёл бы ещё на экран */
function leave(groupId: ID) {
  currentGroup(groupId)?.st.leaveGroup(groupId);
}

async function copyCode(groupId: ID) {
  const now = currentGroup(groupId);
  const code = now?.manage ? now.group.inviteCode : undefined;
  if (!code) return 'Код недоступен';
  const copied = await Clipboard.setStringAsync(code).catch(() => false);
  if (!copied) return 'Не удалось скопировать код';
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  return 'Код скопирован';
}

/** В браузере без navigator.share код копируется; отмена системного окна ничего не копирует */
async function shareCode(groupId: ID) {
  const now = currentGroup(groupId);
  const code = now?.manage ? now.group.inviteCode : undefined;
  if (!now || !code) return;
  if (Platform.OS === 'web') {
    const nav = (globalThis as unknown as { navigator?: { share?: unknown } }).navigator;
    if (typeof nav?.share !== 'function') {
      return copyCode(groupId);
    }
  }
  try {
    await Share.share({ message: `Код группы «${now.group.name}» в «Кстати»: ${code}` });
  } catch (error) {
    if ((error as Error)?.name !== 'AbortError') return 'Не удалось поделиться кодом';
  }
}

/** Черновик формы: только изменённые поля, остальные берутся из актуальной группы */
type GroupForm = { id: ID; name?: string; category?: GroupCategory };

/** Только то, что нужно C-Group: лента и напоминания экран не перерисовывают */
const pickGroup = (s: StoreState): GroupSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  tasks: s.tasks,
  wishes: s.wishes,
  watch: s.watch,
  topics: s.topics,
  ideas: s.ideas,
});

/**
 * C-Group: карточка группы id. Название и тип меняются в отдельной форме поверх карточки, прокрутка под ней сохраняется.
 * Подтверждения показывает GroupScreen. Группы не стало (исключили, удалили) — назад
 */
export const GroupContainer = signedInOnly(function GroupSettings({ id }: GroupContainerProps) {
  const s = useStore(useShallow(pickGroup));
  const notice = useStore(state => state.undo?.groupNotice === id ? state.undo.label : undefined);
  const { today } = useClock();
  const insets = useInsets();
  const [form, setForm] = useState<GroupForm | null>(null);
  const colors = usePersonColors(s);
  const data = useMemo(() => groupProps(s, colors, id, { today }), [s, colors, id, today]);
  const group = s.groups.find((g) => g.id === id);
  const manage = !!group && canManageGroup(group, s.me.id);
  // Код приглашения видят только создатель и админы, даже если он остался в устаревшем состоянии
  const code = (manage && group?.inviteCode) || '';
  const groupName = group?.name ?? '';
  const groupCategory = group?.category ?? 'other';
  const meId = s.me.id;
  const owner = !!group && group.ownerId === meId;

  // Форма относится к одной группе и закрывается при потере прав
  const editing = manage && form?.id === id;
  useEffect(() => {
    if (form && !editing) setForm(null);
  }, [form, editing]);
  const saved = useMemo(() => ({ name: groupName, category: groupCategory }), [groupName, groupCategory]);
  const onRename = useCallback(() => {
    if (currentGroup(id)?.manage) setForm({ id });
  }, [id]);
  const onCloseForm = useCallback(() => setForm(null), []);
  const onChangeName = useCallback((name: string) => setForm((f) => f && { ...f, name }), []);
  const onChangeCategory = useCallback((category: GroupCategory) => setForm((f) => f && { ...f, category }), []);
  const onSave = useCallback(() => {
    if (!form || form.id !== id) return;
    const now = currentGroup(id);
    if (!now?.manage) {
      setForm(null);
      return;
    }
    const name = (form.name ?? now.group.name).trim();
    const category = form.category ?? now.group.category;
    const renamed = name !== now.group.name.trim();
    const recategorized = category !== now.group.category;
    if (!name || (!renamed && !recategorized)) return;
    setForm(null);
    if (renamed) useStore.getState().renameGroup(id, name);
    if (recategorized) useStore.getState().setGroupCategory(id, category);
    now.st.notifyGroup(id, 'Изменения сохранены');
  }, [form, id]);

  // Кому сервер передаст группу при выходе создателя: первый админ, иначе первый участник
  const successorId = owner
    ? (group.adminIds.find((x) => x !== meId) ?? group.memberIds.find((x) => x !== meId))
    : undefined;
  const successorName = successorId ? s.users.find((u) => u.id === successorId)?.name : undefined;

  const onCopyCode = useCallback(() => copyCode(id), [id]);
  const onShareCode = useCallback(() => shareCode(id), [id]);
  const onSetAdmin = useCallback((userId: ID, admin: boolean) => setMemberAdmin(id, userId, admin), [id]);
  const onRemove = useCallback((userId: ID) => removeFromGroup(id, userId), [id]);
  // Те же права, что в setMemberAdmin и removeFromGroup: без действий строка участника не нажимается
  const canOpenMember = useCallback(
    (userId: ID) => !!group && userId !== meId && (group.ownerId === meId || canRemoveMember(group, meId, userId)),
    [group, meId],
  );
  const onOpenList = useCallback(
    (key: SharedListKey) => {
      useStore.getState().selectGroup(id);
      router.push({ pathname: '/group/shared', params: { list: key, groupId: id } });
    },
    [id],
  );
  const onLeave = useCallback(() => leave(id), [id]);
  const onOpenShare = useCallback(() => router.push(accountRoutes.share(id)), [id]);

  // Как PlanContainer: экран без группы пуст и без шапки — уходим
  const missing = data === null;
  useEffect(() => {
    if (missing) back();
  }, [missing]);

  if (!data) return null;

  return (
    <View style={styles.screen}>
      <GroupScreen
        {...data}
        name={groupName}
        category={groupCategory}
        inviteCode={code}
        memberCount={group?.memberIds.length}
        notice={notice}
        successorName={successorName}
        insets={insets}
        onBack={back}
        onRename={manage ? onRename : undefined}
        // Пока сервер не прислал код, копировать нечего
        onCopyCode={code ? onCopyCode : undefined}
        onShareCode={code ? onShareCode : undefined}
        onSetAdmin={owner ? onSetAdmin : undefined}
        onRemove={manage ? onRemove : undefined}
        canOpenMember={canOpenMember}
        onOpenList={onOpenList}
        onOpenShare={onOpenShare}
        onLeave={onLeave}
      />
      <Modal visible={editing} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onCloseForm}>
        <CreateGroupScreen
          editing={saved}
          name={(editing ? form?.name : undefined) ?? groupName}
          category={(editing ? form?.category : undefined) ?? groupCategory}
          insets={insets}
          onBack={onCloseForm}
          onCancel={onCloseForm}
          onChangeName={onChangeName}
          onChangeCategory={onChangeCategory}
          onCreate={onSave}
        />
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({ screen: { flex: 1 } });
