/**
 * Группа (C-Group): название, категория, код приглашения, участники, мои дела в группе, общие списки, «Покинуть группу».
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { plural } from '@/lib/plans';
import { CATEGORY_LABEL, type GroupCategory, type ID, type PersonColor } from '@/lib/types';
import { fonts, Icon, IconButton, ModalSheet, PushButton, SectionBox, pad2, size as S, space, type as T, useTheme } from '@/ui';
import { AccountHeader } from './components/AccountHeader';
import { AccountRow } from './components/AccountRow';
import { MemberRow } from './components/MemberRow';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type GroupRole = 'owner' | 'admin' | 'member';

export type GroupMember = {
  id: ID;
  name: string;
  /** Без «@» */
  nick?: string | null;
  color: PersonColor;
  /** Символ на квадрате; нет — первая буква имени */
  avatar?: string | null;
  role: GroupRole;
  /** Это вы — к имени добавляется « · Вы» */
  isMe?: boolean;
};

export type SharedListKey = 'tasks' | 'wishes' | 'watch' | 'ideas';

export type SharedListSummary = {
  key: SharedListKey;
  /** Открытые дела, желания, фильмы в очереди, идеи */
  count: number;
};

export type GroupScreenProps = {
  name: string;
  category: GroupCategory;
  inviteCode: string;
  /** Ваша роль — определяет доступные действия */
  myRole: GroupRole;
  members: GroupMember[];
  /** Полное число участников; нет — длина members */
  memberCount?: number;
  notice?: string;
  /** Кто станет создателем, если нынешний выйдет */
  successorName?: string;
  lists: SharedListSummary[];
  /** «МОИ ДЕЛА В ГРУППЕ»: мой режим, сколько моих дел видно группе и сколько скрыто */
  share?: { selectOnly: boolean; visible: number; hidden: number };
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  /** Открывает отдельную форму названия и типа; нет колбэка — нет карандаша */
  onRename?: () => void;
  onCopyCode?: () => Promise<string | undefined>;
  onShareCode?: () => Promise<string | undefined>;
  /** Вызывается после подтверждения */
  onSetAdmin?: (id: ID, admin: boolean) => void;
  /** Вызывается после подтверждения */
  onRemove?: (id: ID) => void;
  /** Есть ли действия с участником; false — строка не нажимается */
  canOpenMember?: (id: ID) => boolean;
  onOpenList?: (key: SharedListKey) => void;
  onOpenShare?: () => void;
  /** Вызывается после подтверждения */
  onLeave?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

const ROLE_LABEL: Record<GroupRole, string> = { owner: 'Создатель', admin: 'Администратор', member: 'Участник' };

/** На плашке участника */
const ROLE_SHORT: Record<GroupRole, string> = { owner: 'Создатель', admin: 'Админ', member: 'Участник' };

const LIST_LABEL: Record<SharedListKey, string> = { tasks: 'Дела', wishes: 'Хочу', watch: 'Смотреть', ideas: 'Заметки' };

/** «12 ОТКРЫТЫХ», «04 ЖЕЛАНИЯ», «07 В ОЧЕРЕДИ», «09 ЗАМЕТОК» */
function listSummary({ key, count }: SharedListSummary): string {
  const n = String(count);
  switch (key) {
    case 'tasks':
      return `${n} ${plural(count, 'открытое', 'открытых', 'открытых')}`;
    case 'wishes':
      return `${n} ${plural(count, 'желание', 'желания', 'желаний')}`;
    case 'watch':
      return `${n} в очереди`;
    case 'ideas':
      return `${n} ${plural(count, 'заметка', 'заметки', 'заметок')}`;
  }
}

const upper = (s: string) => s.toLocaleUpperCase('ru-RU');

/* ---------- Нижнее окно ---------- */

type SheetState =
  | { kind: 'invite'; feedback?: string }
  | { kind: 'leave' }
  | { kind: 'member'; id: ID }
  | { kind: 'admin'; id: ID; admin: boolean }
  | { kind: 'remove'; id: ID };

/* ---------- Экран ---------- */

export const GroupScreen = memo(function GroupScreen(props: GroupScreenProps) {
  const styles = useStyles();
  const {
    name,
    category,
    inviteCode,
    myRole,
    members,
    lists,
    share,
    insets = NO_INSETS,
    onBack,
    onRename,
    onCopyCode,
    onShareCode,
    canOpenMember,
    onSetAdmin,
    onRemove,
    successorName,
    memberCount,
    onOpenList,
    onOpenShare,
    onLeave,
  } = props;
  const { c } = useTheme();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const closeSheet = () => setSheet(null);

  const canManage = myRole !== 'member';
  const total = memberCount ?? members.length;
  const categoryLabel: string = CATEGORY_LABEL[category];
  const showCategory =
    !!categoryLabel &&
    categoryLabel !== 'Другое' &&
    categoryLabel.toLocaleLowerCase('ru-RU') !== name.trim().toLocaleLowerCase('ru-RU');
  const meta = [
    ...(showCategory ? [categoryLabel] : []),
    `${total} ${plural(total, 'участник', 'участника', 'участников')}`,
  ].join(' · ');

  const canSetAdmin = myRole === 'owner' && !!onSetAdmin;
  const canOpen = (m: GroupMember) =>
    canManage && !m.isMe && m.role !== 'owner' && (canSetAdmin || !!onRemove) && (canOpenMember?.(m.id) ?? true);

  // Права и состав могли измениться, пока окно открыто: проверяем его при каждом рендере
  const target = sheet && 'id' in sheet ? members.find((m) => m.id === sheet.id) : undefined;
  const isAvailable = (s: SheetState): boolean => {
    switch (s.kind) {
      case 'invite':
        return canManage;
      case 'leave':
        return !!onLeave;
      case 'member':
        return !!target && canOpen(target);
      case 'admin':
        return !!target && canOpen(target) && canSetAdmin && (target.role === 'admin') !== s.admin;
      case 'remove':
        return !!target && canOpen(target) && !!onRemove;
    }
  };
  const activeSheet = sheet && isAvailable(sheet) ? sheet : null;

  // Недоступное окно забываем, чтобы оно не вернулось вместе с правами
  useEffect(() => {
    if (sheet && !activeSheet) setSheet(null);
  }, [sheet, activeSheet]);

  const leaveText = () => {
    if (total <= 1) {
      return 'Вы последний участник. Группа и её список «Смотреть» будут удалены. Ваши личные дела и желания сохранятся.';
    }
    const kept = 'Ваши личные дела и желания сохранятся.';
    if (myRole === 'owner') {
      return successorName
        ? `Следующий создатель группы — ${successorName}. ${kept}`
        : `Права создателя перейдут другому участнику. ${kept}`;
    }
    return `Вы потеряете доступ к общим спискам группы. ${kept}`;
  };

  const renderSheet = (s: SheetState): ReactNode => {
    const base = { bottom: insets.bottom, onClose: closeSheet };
    if (s.kind === 'invite') {
      const send = async (action: GroupScreenProps['onCopyCode']) => {
        const feedback = await action?.();
        if (feedback) setSheet(prev => prev === s ? { ...s, feedback } : prev);
      };
      if (!inviteCode) {
        return (
          <ModalSheet {...base} title="Нет связи" text="Проверьте подключение, чтобы получить код группы.">
              <PushButton label="Закрыть" onPress={closeSheet} />
          </ModalSheet>
        );
      }
      return (
        <ModalSheet
          {...base}
          title="Код приглашения"
        >
          <View
            accessible
            accessibilityLabel={`Код приглашения ${inviteCode.split('').join(' ')}`}
            style={[styles.code, { backgroundColor: c.panel, borderColor: c.border }]}
          >
            <Text selectable style={styles.codeWhole}>{inviteCode}</Text>
            {inviteCode.split('').map((ch, i) => (
              <View key={i} pointerEvents="none" aria-hidden style={[styles.codeCell, i > 0 && { borderLeftWidth: S.hairline, borderLeftColor: c.hair }]}>
                <Text style={[styles.codeText, { color: c.text }]}>{ch}</Text>
              </View>
            ))}
          </View>
          {s.feedback ? <Text accessibilityLiveRegion="polite" style={[T.caption, { color: c.muted }]}>{s.feedback}</Text> : null}
          <View style={styles.sheetRow}>
            <PushButton label="Копировать" name="Копировать код" icon="copy" disabled={!onCopyCode} onPress={() => void send(onCopyCode)} style={styles.half} />
            <PushButton kind="primary" label="Поделиться" name="Поделиться кодом" icon="share" disabled={!onShareCode} onPress={() => void send(onShareCode)} style={styles.half} />
          </View>
        </ModalSheet>
      );
    }

    if (s.kind === 'leave') {
      return (
        <ModalSheet {...base} title={`Выйти из «${name}»?`} text={leaveText()}>
            <PushButton
              kind="danger"
              label="Выйти из группы"
              onPress={() => {
                closeSheet();
                onLeave?.();
              }}
            />
            <PushButton label="Отмена" onPress={closeSheet} />
        </ModalSheet>
      );
    }

    if (!target) return null;

    if (s.kind === 'member') {
      const isAdmin = target.role === 'admin';
      return (
        <ModalSheet
          {...base}
          title={target.name}
          text={
            isAdmin
              ? 'Администратор. Может приглашать людей, менять название и тип группы, исключать участников.'
              : 'Участник. Пользуется общими списками группы, но не управляет ею.'
          }
        >
            {canSetAdmin ? (
              <PushButton
                kind="primary"
                label={isAdmin ? 'Снять права администратора' : 'Назначить администратором'}
                onPress={() => setSheet({ kind: 'admin', id: target.id, admin: !isAdmin })}
              />
            ) : null}
            {onRemove ? (
              <PushButton kind="danger" label="Исключить из группы" onPress={() => setSheet({ kind: 'remove', id: target.id })} />
            ) : null}
            <PushButton label="Отмена" onPress={closeSheet} />
        </ModalSheet>
      );
    }

    if (s.kind === 'admin') {
      return (
        <ModalSheet
          {...base}
          title={s.admin ? 'Назначить администратором?' : 'Снять права администратора?'}
          text={
            s.admin
              ? `${target.name} сможет приглашать людей, менять название и тип группы и исключать участников.`
              : `${target.name} больше не сможет управлять группой, но останется в ней участником.`
          }
        >
            <PushButton
              kind={s.admin ? 'primary' : 'danger'}
              label={s.admin ? 'Назначить' : 'Снять права'}
              onPress={() => {
                closeSheet();
                onSetAdmin?.(s.id, s.admin);
              }}
            />
            <PushButton label="Отмена" onPress={closeSheet} />
        </ModalSheet>
      );
    }

    return (
      <ModalSheet
        {...base}
        title="Исключить из группы?"
        text={`${target.name} потеряет доступ к группе. Фильмы, которые добавил этот участник, удалятся из группы. Его личные дела и желания останутся у него, но группа перестанет их видеть.`}
      >
          <PushButton
            kind="danger"
            label="Исключить из группы"
            onPress={() => {
              closeSheet();
              onRemove?.(s.id);
            }}
          />
          <PushButton label="Отмена" onPress={closeSheet} />
      </ModalSheet>
    );
  };

  const shareTotal = share ? share.visible + share.hidden : 0;
  const shareTitle = share?.selectOnly ? 'Только выбранные' : 'Все, кроме скрытых';
  const shareMeta =
    share && shareTotal > 0
      ? `видно ${share.visible} из ${shareTotal}`
      : 'дел нет';

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + S.innerTop }]}>
        <AccountHeader
          caption={`Группа · ${meta}`}
          title={name}
          onBack={onBack}
          right={canManage && onRename ? <IconButton icon="edit" accessibilityLabel="Название и тип группы" onPress={onRename} /> : null}
        />
      {props.notice ? (
        <View pointerEvents="none" style={[styles.notice, { top: insets.top + S.innerTop },
          { borderColor: c.border, backgroundColor: c.panel }]}>
          <Icon name="check" size={14} color={c.success} />
          <Text accessibilityRole="alert" style={[T.rowTitle, styles.shrink, { color: c.text }]}>{props.notice}</Text>
        </View>
      ) : null}
      </View>
      <ScrollView
        // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingBottom: 18 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {canManage ? <PushButton label="Пригласить по коду" onPress={() => setSheet({ kind: 'invite' })} /> : null}
        <SectionBox title="Участники" count={pad2(total)} style={styles.fit}>
          {members.map((m) => (
            <MemberRow
              key={m.id}
              name={m.isMe ? `${m.name} (вы)` : m.name}
              label={`${m.name}${m.isMe ? ', вы' : ''}, ${ROLE_LABEL[m.role]}`}
              nick={m.nick ? `@${m.nick}` : undefined}
              color={m.color}
              symbol={m.avatar || upper(Array.from(m.name.trim())[0] ?? '')}
              role={m.role === 'member' ? undefined : ROLE_SHORT[m.role]}
              onPress={canOpen(m) ? () => setSheet({ kind: 'member', id: m.id }) : undefined}
            />
          ))}
        </SectionBox>
        {share ? (
          <SectionBox title="Видимость моих дел" style={styles.fit}>
            <AccountRow
              label={shareTitle}
              value={shareMeta}
              accessibilityLabel={`Видимость моих дел: ${shareTitle}. ${shareMeta}`}
              chevron={!!onOpenShare}
              onPress={onOpenShare}
            />
          </SectionBox>
        ) : null}
        <SectionBox title="Общие списки" count={pad2(lists.length)} style={styles.fit}>
          {lists.map((l) => (
            <AccountRow
              key={l.key}
              label={LIST_LABEL[l.key]}
              value={listSummary(l)}
              accessibilityLabel={`${LIST_LABEL[l.key]}, ${listSummary(l)}`}
              chevron={!!onOpenList}
              onPress={onOpenList ? () => onOpenList(l.key) : undefined}
            />
          ))}
        </SectionBox>
        {onLeave ? <PushButton label="Выйти из группы" kind="danger" onPress={() => setSheet({ kind: 'leave' })} /> : null}
      </ScrollView>

      {activeSheet ? renderSheet(activeSheet) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  fit: { flexShrink: 0 },
  shrink: { flexShrink: 1 },
  header: { paddingHorizontal: space.side },
  content: { paddingTop: px(spacing[14]), paddingHorizontal: space.side, gap: px(spacing[10]) },
  /** Поверх названия: экран не сдвигается */
  notice: { position: 'absolute', left: space.side + S.iconButton + px(10), right: space.side, minHeight: S.iconButton, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[8]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  sheetRow: { flexDirection: 'row', gap: px(spacing[8]) },
  half: { flex: 1, minWidth: 0 },
  code: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  codeCell: { flex: 1, height: px(controlSize[56]), alignItems: 'center', justifyContent: 'center' },
  codeText: { fontFamily: fonts.mono600, fontSize: 26 },
  /** Целый код — для выделения и чтения с экрана, поверх ячеек */
  codeWhole: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 1, opacity: 0.011, textAlign: 'center' },
}));
