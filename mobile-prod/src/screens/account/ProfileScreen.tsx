/**
 * Профиль: имя и аватар в шапке, голосовые команды, группы, приложение, аккаунт.
 * section="groups" — отдельная страница «Мои группы» (из выбора группы).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { graphemes, previewSymbol } from '@/adapters/account/avatar';
import type { Gender, GroupCategory, ID, PersonColor } from '@/lib/types';
import { fonts, IconButton, size as S, space, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { EditIcon } from './components/AccountIcons';
import { AccountPage, Mark, MenuRow, MenuSection, QuotaCard } from './components/AccountMenu';
import { WideButton } from './components/WideButton';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type ProfileUser = {
  name: string;
  /** Без «@» */
  nick?: string | null;
  email: string;
  gender?: Gender | null;
  color: PersonColor;
  /** Символ на аватаре; нет — первая буква имени */
  avatar?: string | null;
};

export type ProfileGroup = {
  id: ID;
  name: string;
  category: GroupCategory;
  memberCount: number;
  /** Моя роль в группе; нет — в разделе «Мои группы» показываем только число участников */
  role?: 'owner' | 'admin' | 'member';
  /** Для стопки инициалов; показываем не больше четырёх */
  members?: { name: string; color: PersonColor; avatar?: string | null }[];
};

export type ProfileScreenProps = {
  me: ProfileUser;
  groups: ProfileGroup[];
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onOpenGroup?: (id: ID) => void;
  onCreateGroup?: () => void;
  onJoinGroup?: () => void;
  onOpenAppSettings?: () => void;
  onChangePassword?: () => void;
  /** false — пароля ещё нет (вход через VK): предлагаем задать */
  hasPassword?: boolean;
  onLogout?: () => void;
  onDeleteAccount?: () => void;
  /** Записей в очереди отправки и среди отклонённых (правки одной записи — одна); 0 или нет — строки нет */
  syncIssues?: number;
  onOpenSyncIssues?: () => void;

  /** Какой раздел показать; по умолчанию — profile */
  section?: 'profile' | 'groups';
  /** Имя, никнейм, цвет и символ */
  onDetails?: () => void;
  /** «За 1 ч» — сводка правил */
  reminders?: string;
  onOpenReminders?: () => void;
  /** Состояние синхронизации в шапке */
  status?: string;
  onSync?: () => void;
  quota?: { used: number; limit: number } | null;
  onOpenSpend?: () => void;
  onOpenTrash?: () => void;
  trashCount?: number;
};

const NO_INSETS = { top: 0, bottom: 0 };

/** Имя длиннее — мельче кегль */
const LONG_NAME = 12;

function membersLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} участника`;
  return `${n} участников`;
}

const ROLE_LABEL: Record<NonNullable<ProfileGroup['role']>, string> = {
  owner: 'Создатель',
  admin: 'Администратор',
  member: 'Участник',
};

/** Аватар 64 с карандашом в углу */
function AvatarButton({ me, onPress }: { me: ProfileUser; onPress?: () => void }) {
  const styles = useStyles();
  const { c, person, personInk } = useTheme();
  const symbol = previewSymbol(me.avatar ?? '', me.name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Изменить профиль"
      accessibilityValue={{ text: [me.name, me.nick ? `@${me.nick}` : '', me.email].filter(Boolean).join(', ') }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.avatar, { backgroundColor: person(me.color), borderColor: c.border }, pressed && styles.pressed]}
    >
      <Text allowFontScaling={false} style={[styles.avatarText, graphemes(symbol).length === 2 && styles.avatarTextDouble, { color: personInk(me.color) }]}>
        {symbol}
      </Text>
      <View style={[styles.edit, { backgroundColor: c.text }]}>
        <EditIcon size={13} color={c.bg} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

function GroupsSection({ title, groups, withRole = false, onOpenGroup, onCreateGroup, onJoinGroup }: {
  title: string;
  withRole?: boolean;
} & Pick<ProfileScreenProps, 'groups' | 'onOpenGroup' | 'onCreateGroup' | 'onJoinGroup'>) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <MenuSection title={title} count={groups.length}>
      {groups.length === 0 ? <MenuRow first label="Групп пока нет" /> : groups.map((g, i) => {
        const members = membersLabel(g.memberCount);
        return (
          <MenuRow
            key={g.id}
            first={i === 0}
            label={g.name}
            meta={withRole && g.role ? `${ROLE_LABEL[g.role]} · ${members}` : undefined}
            value={withRole && g.role ? undefined : members}
            onPress={onOpenGroup ? () => onOpenGroup(g.id) : undefined}
          />
        );
      })}
      <View style={[styles.groupButtons, { borderTopColor: c.hair }]}>
        <WideButton label={withRole ? 'Создать группу' : 'Создать'} variant="outline" onPress={onCreateGroup} style={styles.groupButton} />
        <WideButton label="Вступить по коду" variant="outline" onPress={onJoinGroup} style={[styles.groupButton, styles.groupButtonWide]} />
      </View>
    </MenuSection>
  );
}

export const ProfileScreen = memo(function ProfileScreen(props: ProfileScreenProps) {
  const styles = useStyles();
  const { me, groups, insets = NO_INSETS, onBack, onOpenGroup, onCreateGroup, onJoinGroup, onDetails, syncIssues, status } = props;
  const { c } = useTheme();
  const groupActions = { groups, onOpenGroup, onCreateGroup, onJoinGroup };

  if (props.section === 'groups') {
    return (
      <AccountPage title="Мои группы" insets={insets} onBack={onBack}>
        <GroupsSection title="Группы" withRole {...groupActions} />
      </AccountPage>
    );
  }

  const subline = [me.nick ? `@${me.nick}` : '', me.email].filter(Boolean).join(', ');
  const busy: ReactNode = status && status !== 'На связи' && props.onSync ? (
    <Pressable accessibilityRole="button" accessibilityLabel={'Синхронизация · ' + status} hitSlop={8} onPress={props.onSync} style={styles.sync}>
      <Mark name={status === 'Нет сети' ? 'offline' : 'queued'} color={c.text} size={12} />
      <Text numberOfLines={1} style={[styles.subline, { color: c.text }]}>{status}</Text>
    </Pressable>
  ) : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + S.innerTop, paddingBottom: insets.bottom + 20 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <IconButton icon="back" accessibilityLabel="Назад" onPress={onBack} iconSize={S.iconSmall} />
        <View style={styles.names}>
          <Text accessibilityRole="header" numberOfLines={2} style={[styles.name, Array.from(me.name.trim()).length > LONG_NAME && styles.nameLong, { color: c.text }]}>{me.name}</Text>
          {subline ? <Text numberOfLines={2} style={[styles.subline, { color: c.muted }]}>{subline}</Text> : null}
          {busy}
        </View>
        <AvatarButton me={me} onPress={onDetails} />
      </View>

      <QuotaCard quota={props.quota} onPress={props.onOpenSpend} />
      <GroupsSection title="Группы" {...groupActions} />

      <MenuSection title="Приложение">
        <MenuRow first label="Настройки" name="Настройки приложения" value="тема, масштаб, голос" onPress={props.onOpenAppSettings} />
        <MenuRow label="Напоминания" value={props.reminders} onPress={props.onOpenReminders} />
        <MenuRow label="Недавно удалённые" value={props.trashCount === undefined ? undefined : String(props.trashCount)} onPress={props.onOpenTrash} />
      </MenuSection>

      <MenuSection title="Аккаунт">
        <MenuRow first label="Имя, никнейм, цвет" onPress={onDetails} />
        <MenuRow label={props.hasPassword === false ? 'Задать пароль' : 'Сменить пароль'} onPress={props.onChangePassword} />
        {syncIssues ? <MenuRow label="Неотправленные изменения" value={String(syncIssues)} onPress={props.onOpenSyncIssues} /> : null}
        <MenuRow label="Выйти" name="Выйти из аккаунта" arrow={false} onPress={props.onLogout} />
        <MenuRow label="Удалить аккаунт" danger arrow={false} onPress={props.onDeleteAccount} />
      </MenuSection>
    </ScrollView>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  page: { paddingHorizontal: space.side, gap: px(spacing[14]) },
  head: { minHeight: controlSize[64], marginBottom: px(spacing[2]), flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  names: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.sans700, fontSize: 34, lineHeight: 38, letterSpacing: -1.7 },
  nameLong: { fontSize: 22, lineHeight: 26, letterSpacing: -0.9 },
  subline: { flexShrink: 1, fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], marginTop: spacing[3] },
  pressed: { opacity: 0.6 },
  avatar: { width: controlSize[64], height: controlSize[64], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.mono600, fontSize: 24, lineHeight: 30 },
  avatarTextDouble: { fontSize: 20 },
  edit: { position: 'absolute', right: -S.border, bottom: -S.border, width: controlSize[24], height: controlSize[24], alignItems: 'center', justifyContent: 'center' },
  groupButtons: { flexDirection: 'row', gap: px(spacing[7]), padding: px(spacing[7]), borderTopWidth: S.hairline },
  groupButton: { flex: 1, minWidth: 0 },
  groupButtonWide: { flexGrow: 1.45 },
}));
