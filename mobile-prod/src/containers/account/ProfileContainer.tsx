import { router } from 'expo-router';
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { colorOf } from '@/adapters/common/people';
import { openSync, useAccountQuota, accountStatus } from './SettingsContainer';
import { backToProfile } from './back';
import { roleOf } from '@/adapters/account/group';
import { profileProps } from '@/adapters/account/profile';
import type { Op } from '@/lib/ops';
import { supersedeKey } from '@/lib/quarantine';
import { flushStorage, storageFailed } from '@/lib/storage';
import { undoHoldLeft, useStore } from '@/lib/store';
import { syncNow } from '@/lib/sync';
import type { ID, PaletteKey } from '@/lib/types';
import { ProfileScreen } from '@/screens/account/ProfileScreen';
import { NO_ME, backOrTab, nav, resetTo, signedInOnly, useInsets, usePersonColors, type ProfileField, type StoreState } from '../common';
import { accountRoutes } from './routes';
import { openSyncIssues } from './syncIssues';


const back = () => backOrTab('tasks');
const editAvatar = () => router.push(accountRoutes.avatar());
const edit = (field: ProfileField) => () => router.push(nav.profileEdit(field));
const editName = edit('name');
const editNick = edit('nick');
const editGender = edit('gender');
const changePassword = edit('password');
const openGroup = (id: ID) => router.push(nav.group(id));
const createGroup = () => router.push(accountRoutes.createGroup());
const joinGroup = () => router.push(accountRoutes.joinGroup());
const openAppSettings = () => router.push(nav.appSettings());

/** Цвет в профиле не сохраняется сразу: открывается «Иконка» с ним в черновике (там ОТМЕНА / СОХРАНИТЬ) */
const pickColor = (color: PaletteKey) => router.push(accountRoutes.avatar(color));

/**
 * Выход стирает данные с телефона (они на сервере и вернутся при входе). Вход — с чистого стека: под ним не остаются вкладки.
 * Меню через setMenu, а не Alert: Alert.alert с кнопками не работает в мобильном вебе. Отмена — закрыть меню.
 * Есть неотправленное: «Отправить и выйти» выходит только после успешной отправки и записи на телефон;
 * «Выйти без отправки» — logout паркует очередь до следующего входа, сразу пишем её на телефон.
 */
/** Защита от двойного действия: пока идёт выход, удаление или проверка доступа, повторные нажатия игнорируются */
let leaving = false;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type MenuAction = { label: string; onPress: () => void; danger?: true };
/** Действие меню срабатывает только в той сессии, в которой меню открыли: устаревшее меню после смены входа ничего не делает */
const menu = (title: string, actions: MenuAction[], accountMessage?: string) => {
  const session = useStore.getState().session;
  const guarded = actions.map(
    (a): MenuAction => ({
      ...a,
      onPress: () => {
        if (useStore.getState().session === session) a.onPress();
      },
    }),
  );
  useStore.getState().setMenu({ title, actions: guarded, accountMessage });
};
const LOGOUT_NOT_SAVED = 'Выход не записался на телефон: после перезапуска приложения аккаунт может открыться снова';

function plainLogout() {
  if (leaving) return;
  const s = useStore.getState();
  if (s.outbox.length > 0 || s.quarantine.length > 0) return logout(); // пока меню было открыто, появились изменения
  // Выход должен записаться на телефон, иначе после перезапуска аккаунт откроется снова — не изображаем успех
  flushStorage();
  if (storageFailed()) {
    menu('Выход не сохранится. Проверьте свободное место и другие вкладки приложения.', [{ label: 'Повторить', onPress: plainLogout }]);
    return;
  }
  leaving = true;
  try {
    s.logout();
    flushStorage();
    resetTo('/login');
    if (storageFailed()) useStore.getState().notice(LOGOUT_NOT_SAVED);
  } finally {
    leaving = false;
  }
}

function offerRetry(reason: string) {
  menu(`Не вышли: ${reason}`, [
    { label: 'Повторить', onPress: () => void sendAndLogout() },
    { label: 'Выйти без отправки', onPress: logoutWithoutSend, danger: true },
  ]);
}

async function sendAndLogout() {
  if (leaving) return;
  const session = useStore.getState().session;
  if (!session) return;
  leaving = true;
  let reason: string | null = null;
  try {
    // Пока отменяемое действие на удержании, его операция ещё не ушла — ждём окончания
    for (;;) {
      const s = useStore.getState();
      if (s.session !== session) return;
      const left = undoHoldLeft(s.undo);
      if (left <= 0 || s.outbox.length === 0) break;
      await sleep(Math.min(left, 500));
    }
    useStore.getState().notice('Отправляем изменения…');
    await syncNow();
    const s = useStore.getState();
    if (s.session !== session) return; // за время отправки сменилась сессия — ничего не трогаем
    flushStorage();
    if (s.net !== 'ok') reason = 'нет связи с сервером';
    else if (s.quarantine.length > 0) reason = `сервер отклонил изменения (${s.quarantine.length})`;
    else if (s.outbox.length > 0) reason = `отправлено не всё (осталось ${s.outbox.length})`;
    else if (storageFailed()) reason = 'не удалось записать данные на телефон';
    else {
      s.logout();
      flushStorage();
      resetTo('/login');
      if (storageFailed()) useStore.getState().notice(LOGOUT_NOT_SAVED);
    }
  } catch {
    reason = 'ошибка при отправке';
  } finally {
    leaving = false;
  }
  if (reason) offerRetry(reason);
}

function logoutWithoutSend() {
  if (leaving) return;
  leaving = true;
  try {
    // До выхода: если память недоступна, выход сотрёт то, что уже не записать, — не выходим
    flushStorage();
    if (storageFailed()) {
      menu('Не удаётся записать данные на телефон. Если выйти сейчас, неотправленные изменения могут пропасть', [
        { label: 'Повторить', onPress: logoutWithoutSend },
        { label: 'Отправить и выйти', onPress: () => void sendAndLogout() },
      ]);
      return;
    }
    useStore.getState().logout(); // паркует очередь до следующего входа
    flushStorage();
    resetTo('/login');
    if (storageFailed())
      useStore
        .getState()
        .notice('Неотправленные изменения не записались на телефон и могут пропасть при закрытии приложения. Войдите снова, чтобы отправить их');
  } finally {
    leaving = false;
  }
}

function logout() {
  if (leaving) return;
  const s = useStore.getState();
  const queued = new Set([...s.outbox.map(supersedeKey), ...s.quarantine.filter((q) => q.state !== 'done').map((q) => supersedeKey(q.op))]).size;
  const rejected = s.quarantine.filter((q) => q.state === 'done').length;
  if (!queued && !rejected) return menu(
    'Выйти из аккаунта?',
    [{ label: 'Выйти', onPress: plainLogout, danger: true }],
    'На этом устройстве локальные данные будут удалены. Записи, которые успели сохраниться на сервере, вернутся после входа.',
  );
  const parts = [queued ? `не отправлено изменений: ${queued}` : '', rejected ? `отклонено сервером: ${rejected}` : '']
    .filter(Boolean)
    .join('; ');
  menu(`Выйти из аккаунта? ${parts}`, [
    { label: 'Отправить и выйти', onPress: () => void sendAndLogout() },
    { label: 'Выйти без отправки', onPress: logoutWithoutSend, danger: true },
  ]);
}

/**
 * Удаление аккаунта — тоже через setMenu (в мобильном вебе Alert с кнопками не работает).
 * Запрос уходит сразу и только при связи: в очередь не ставится и сам не повторяется.
 * Есть неотправленное или отклонённое — отдельное второе подтверждение с кратким списком своих записей.
 * Если пока меню было открыто, очередь изменилась (новая правка) или сменилась сессия, спрашиваем заново.
 */
type Pending = Pick<StoreState, 'session' | 'outbox' | 'quarantine'>;
const snapshot = (s: StoreState): Pending => ({ session: s.session, outbox: s.outbox, quarantine: s.quarantine });
const changed = (p: Pending, s: StoreState) => p.session !== s.session || p.outbox !== s.outbox || p.quarantine !== s.quarantine;
const CHANGED = 'Появились новые изменения. ';

/** Сколько записей ждут отправки или разбора: правки одной записи считаются одной */
const countSyncIssues = (s: StoreState) =>
  s.outbox.length > 0 || s.quarantine.length > 0
    ? new Set([...s.outbox.map(supersedeKey), ...s.quarantine.map((q) => supersedeKey(q.op))]).size
    : 0;
const showSyncIssues = () => openSyncIssues();

const NAME_MAX = 32;
const NAMES_SHOWN = 4;
const invisible = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return (
    c < 0x20 ||
    (c >= 0x7f && c < 0xa0) ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x2028 && c <= 0x202e) ||
    (c >= 0x2060 && c <= 0x206f) ||
    c === 0xfeff
  );
};
/** Название для текста меню: без управляющих и невидимых символов (в т.ч. смены направления текста), коротко */
function safeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = Array.from(raw, (ch) => (invisible(ch) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(clean);
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX - 1).join('').trimEnd()}…` : clean;
}

/** Название своей записи; чужие (дело другого владельца, подарок чужой хотелки) и безымянные — пустая строка */
function ownName(o: Op, me: ID | undefined): string {
  switch (o.op) {
    case 'task.put':
      return o.task.ownerId && o.task.ownerId !== me ? '' : safeName(o.task.title);
    case 'wish.put':
      return safeName(o.wish.title);
    case 'topic.put':
      return safeName(o.topic.title);
    case 'idea.put':
      return safeName(o.idea.text);
    default:
      return '';
  }
}

/** Что пропадёт: названия только своих записей из очереди; чужие и отклонённые сервером — только числом */
function pendingText(s: StoreState): string {
  const latest = new Map<string, Op>();
  for (const o of s.outbox) latest.set(supersedeKey(o), o);
  const me = s.me?.id;
  const names = Array.from(latest.values())
    .map((o) => ownName(o, me))
    .filter(Boolean);
  const parts: string[] = [];
  if (latest.size > 0) {
    const shown = names.slice(0, NAMES_SHOWN).map((n) => `«${n}»`);
    const more = latest.size - shown.length;
    parts.push(
      shown.length > 0
        ? `не отправлено: ${shown.join(', ')}${more > 0 ? ` и ещё ${more}` : ''}`
        : `не отправлено изменений: ${latest.size}`,
    );
  }
  const rejected = new Set(s.quarantine.map((q) => supersedeKey(q.op))).size;
  if (rejected > 0) parts.push(`отклонено сервером: ${rejected}`);
  return parts.join('; ');
}

const deleteAccount = () => askDelete();

function askDelete(prefix = '') {
  if (leaving) {
    useStore.getState().notice('Подождите: предыдущее действие ещё выполняется');
    return;
  }
  const s = useStore.getState();
  if (!s.session) return;
  const snap = snapshot(s);
  menu(
    `${prefix}Удалить аккаунт навсегда?`,
    [
      {
        label: 'Удалить навсегда',
        danger: true,
        onPress: () => {
          const now = useStore.getState();
          if (changed(snap, now)) return askDelete(CHANGED);
          if (now.outbox.length > 0 || now.quarantine.length > 0) return askDeletePending();
          void runDelete(snap);
        },
      },
    ],
    'Ваши записи исчезнут и у других участников групп. Восстановить их через корзину нельзя.',
  );
}

/** Второе подтверждение: неотправленное и отклонённое пропадут вместе с аккаунтом */
function askDeletePending() {
  const s = useStore.getState();
  const snap = snapshot(s);
  menu(`Неотправленное пропадёт вместе с аккаунтом — ${pendingText(s)}. Удалить всё равно?`, [
    { label: 'Показать изменения', onPress: showSyncIssues },
    { label: 'Удалить без отправки', danger: true, onPress: () => void runDelete(snap) },
  ]);
}

async function runDelete(snap: Pending) {
  if (leaving) return;
  const s = useStore.getState();
  if (changed(snap, s)) return askDelete(CHANGED);
  if (!snap.session) return;
  if (s.net !== 'ok') {
    menu('Нет связи с сервером. Удаление выполняется только при связи и в очередь не ставится', [
      { label: 'Проверить связь', onPress: () => void checkAccess() },
    ]);
    return;
  }
  leaving = true;
  let err: string | null = null;
  try {
    s.notice('Удаляем аккаунт…');
    err = await s.deleteAccount();
  } catch {
    err = 'нет ответа от сервера';
  } finally {
    leaving = false;
  }
  const now = useStore.getState();
  if (err) {
    if (now.session === snap.session) offerDeleteCheck(err);
    return;
  }
  // Успех: store сбросил сессию. Если за время запроса вошли заново — чужую сессию не трогаем
  if (!now.session) resetTo('/login');
}

/** Ошибка могла быть потерей связи уже после удаления на сервере: не повторяем сами, предлагаем проверить */
function offerDeleteCheck(err: string) {
  menu(
    `Не удалось удалить аккаунт: ${err}. Если связь прерывалась, он мог успеть удалиться — проверьте доступ. Сами удаление не повторяем`,
    [
      { label: 'Проверить доступ', onPress: () => void checkAccess() },
      { label: 'Удалить снова…', danger: true, onPress: () => askDelete() },
    ],
  );
}

/** Проверка доступа через синхронизацию. Пропавшая сессия (например, 401) не доказывает удаление */
async function checkAccess() {
  if (leaving) return;
  const session = useStore.getState().session;
  if (!session) return;
  leaving = true;
  try {
    await syncNow();
  } catch {
    // итог — по состоянию связи ниже
  } finally {
    leaving = false;
  }
  const s = useStore.getState();
  if (s.session !== session) {
    if (!s.session) {
      s.notice('Сервер закрыл вход. Это не значит, что аккаунт удалён: войдите снова, чтобы проверить');
      resetTo('/login');
    }
    return;
  }
  if (s.net === 'ok')
    menu('Связь есть, аккаунт доступен — он не удалён', [
      { label: 'Удалить аккаунт…', danger: true, onPress: () => askDelete() },
    ]);
  else menu('Нет связи с сервером: проверить не удалось', [{ label: 'Проверить снова', onPress: () => void checkAccess() }]);
}

/** C-Profile: имя, ник, пол и пароль — страницы settings/edit.tsx?field=, цвет и символ — settings/avatar.tsx, группы — group/* */
const pickProfile = (s: StoreState) => ({ me: s.me ?? NO_ME, users: s.users, groups: s.groups });

export const ProfileContainer = signedInOnly(function Profile({ section = 'profile' }: { section?: 'profile' | 'details' | 'security' | 'groups' }) {
  const s = useStore(useShallow(pickProfile));
  const insets = useInsets();
  const colors = usePersonColors(s);
  const data = useMemo(() => {
    const base = profileProps(s, colors);
    const users = new Map(s.users.map((u) => [u.id, u]));
    users.set(s.me.id, s.me);
    const groups = new Map(s.groups.map((g) => [g.id, g]));
    return { ...base, groups: base.groups.map((g) => ({
      ...g,
      role: roleOf(groups.get(g.id)!, s.me.id),
      members: [...(groups.get(g.id)?.memberIds ?? [])].sort((a, b) => Number(b === s.me.id) - Number(a === s.me.id)).flatMap((id) => {
        const u = users.get(id);
        return u ? [{name:u.name, avatar:u.avatar, color:colorOf(colors,id)}] : [];
      }).slice(0,4),
    })) };
  }, [s, colors]);
  const compact = useStore((state) => state.compactLists);
  const onCompact = useStore((state) => state.setCompactLists);
  const trashCount = useStore((state) => state.trash.length);
  const online = useStore((state) => state.net === 'ok');
  const quota = useAccountQuota(section === 'profile');
  const syncIssues = useStore(countSyncIssues);

  return (
    <ProfileScreen
      {...data}
      hasPassword={s.me.hasPassword}
      insets={insets}
      section={section}
      onBack={section === 'profile' ? back : backToProfile}
      onDetails={() => router.push('/settings/details')}
      onSecurity={() => router.push('/settings/security')}
      onOpenTrash={() => router.push('/settings/trash')}
      trashCount={trashCount}
      compact={compact}
      onCompact={onCompact}
      status={accountStatus(online, syncIssues)}
      onSync={openSync}
      quota={quota}
      onOpenSpend={() => router.push('/settings/usage')}
      onEditAvatar={editAvatar}
      onEditName={editName}
      onEditNick={editNick}
      onEditGender={editGender}
      onPickColor={pickColor}
      onPickCustomColor={editAvatar}
      onOpenGroup={openGroup}
      onCreateGroup={createGroup}
      onJoinGroup={joinGroup}
      onOpenAppSettings={openAppSettings}
      onChangePassword={changePassword}
      onLogout={logout}
      onDeleteAccount={deleteAccount}
      syncIssues={syncIssues}
      onOpenSyncIssues={showSyncIssues}
    />
  );
});
