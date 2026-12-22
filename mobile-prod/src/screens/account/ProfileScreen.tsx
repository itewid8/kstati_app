/**
 * Профиль (C-Profile): карточка человека, статистика и настройки, «Мои группы», «Аккаунт».
 * Вложенные разделы — через section: details (правка профиля), security (пароль и удаление) и groups («Мои группы»).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { previewSymbol, graphemes } from '@/adapters/account/avatar';
import { CATEGORY_LABEL, type Gender, type GroupCategory, type ID, type PaletteKey, type PersonColor } from '@/lib/types';
import { fonts, useTheme } from '@/ui';
import { SnowCap } from '@/ui/winter';
import { avatarTone, profileColor } from './components/avatarTone';
import { EditIcon } from './components/AccountIcons';
import { AccountPage, Mark, MenuCard, MenuRow, MenuSection, MenuSwitch, QuotaCard } from './components/AccountMenu';
import { ColorSwatches } from './components/ColorSwatches';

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
  /** Нажатие на аватар — цвет и символ */
  onEditAvatar?: () => void;
  onEditName?: () => void;
  onEditNick?: () => void;
  onEditGender?: () => void;
  onPickColor?: (color: PaletteKey) => void;
  onPickCustomColor?: () => void;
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
  section?: 'profile' | 'details' | 'security' | 'groups';
  onDetails?: () => void;
  onSecurity?: () => void;
  /** Состояние синхронизации в шапке */
  status?: string;
  onSync?: () => void;
  quota?: { used: number; limit: number } | null;
  onOpenSpend?: () => void;
  onOpenTrash?: () => void;
  trashCount?: number;
  compact?: boolean;
  onCompact?: (v: boolean) => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

const GENDER_LABEL: Record<Gender, string> = { m: 'Мужской', f: 'Женский' };

const MAX_STACK = 4;

/** До этой ширины окна включительно — узкие размеры макета */
const NARROW_WIDTH = 365;

/** Имя длиннее — мельче кегль */
const LONG_NAME = 18;

function useNarrow(): boolean {
  return useWindowDimensions().width <= NARROW_WIDTH;
}

function membersLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} участника`;
  return `${n} участников`;
}

/** Категория и число участников; категорию, совпавшую с названием группы, не повторяем */
function groupMeta(g: ProfileGroup): string {
  const category = CATEGORY_LABEL[g.category];
  const count = membersLabel(g.memberCount);
  const same = g.name.trim().toLocaleLowerCase('ru-RU') === category.toLocaleLowerCase('ru-RU');
  return same ? count : `${category} · ${count}`;
}

function AvatarSquare({ me }: { me: ProfileUser }) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  const tone = avatarTone(profileColor(me.color), c);
  const symbol = previewSymbol(me.avatar ?? '', me.name);
  const double = graphemes(symbol).length === 2;
  return (
    <View style={[styles.avatar, narrow && styles.avatarNarrow, { backgroundColor: tone.fill }]}>
      <Text
        allowFontScaling={false}
        style={[styles.avatarText, narrow && styles.avatarTextNarrow, double && styles.avatarTextDouble, { color: tone.ink }]}
      >
        {symbol}
      </Text>
      <SnowCap seed={4} width={narrow ? styles.avatarNarrow.width : styles.avatar.width} />
    </View>
  );
}

/** large — на узком экране аватары 24 вместо 23 (раздел «Мои группы») */
function MemberStack({ members, large = false }: { members: NonNullable<ProfileGroup['members']>; large?: boolean }) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  return (
    <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {members.slice(0, MAX_STACK).map((m, i) => {
        const tone = avatarTone(profileColor(m.color), c);
        const symbol = previewSymbol(m.avatar ?? '', m.name);
        return (
          <View key={`${i}-${m.name}`} style={[styles.member, narrow && (large ? styles.memberNarrowLarge : styles.memberNarrow), i > 0 && styles.memberOverlap]}>
            <View style={[styles.memberRing, { backgroundColor: c.bg }]} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: tone.fill, borderRadius: 5 }]} />
            <Text allowFontScaling={false} numberOfLines={1} style={[
              styles.memberText, narrow && styles.memberTextNarrow,
              graphemes(symbol).length === 2 ? { fontSize: 10 } : null,
              { color: tone.ink },
            ]}>
              {symbol}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const GROUP_ICON_PATH = {
  plus: 'M4 12h16M12 4v16',
  hash: 'M9 4 6 20M18 4l-3 16M4 9h17M3 15h17',
  addPerson: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-1a7 7 0 0 1 14 0v1M19 8v6M16 11h6',
};

function GroupButton({
  icon,
  label,
  wide = false,
  onPress,
}: {
  icon: keyof typeof GROUP_ICON_PATH;
  label: string;
  wide?: boolean;
  onPress?: () => void;
}) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c, dark } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.groupButton,
        wide && styles.groupButtonWide,
        narrow && styles.groupButtonNarrow,
        { backgroundColor: dark ? '#2c2e2e' : '#e7e7e0' },
        pressed && styles.pressed,
      ]}
    >
      <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
        <Path d={GROUP_ICON_PATH[icon]} stroke={c.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={[styles.groupButtonText, narrow && styles.groupButtonTextNarrow, { color: c.text }]}>{label}</Text>
    </Pressable>
  );
}

const ROLE_LABEL: Record<NonNullable<ProfileGroup['role']>, string> = {
  owner: 'Создатель',
  admin: 'Администратор',
  member: 'Участник',
};

function roleMeta(g: ProfileGroup): string {
  const count = membersLabel(g.memberCount);
  return g.role ? `${ROLE_LABEL[g.role]} · ${count}` : count;
}

function GroupListRow({ group, first, onPress }: { group: ProfileGroup; first: boolean; onPress?: () => void }) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  const meta = roleMeta(group);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={group.name}
      accessibilityValue={{ text: meta }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.groupRow,
        narrow && styles.groupRowNarrow,
        !first && { borderTopWidth: 1, borderTopColor: c.hair },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.groupRowTexts}>
        <Text style={[styles.groupRowName, narrow && styles.groupRowNameNarrow, { color: c.text }]}>{group.name}</Text>
        <Text style={[styles.groupRowMeta, { color: c.muted }]}>{meta}</Text>
      </View>
      {group.members?.length ? <MemberStack members={group.members} large /> : null}
      <Mark name="next" size={16} color={c.muted} />
    </Pressable>
  );
}

function GroupActionRow({ icon, label, onPress }: { icon: keyof typeof GROUP_ICON_PATH; label: string; onPress?: () => void }) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.groupAction,
        narrow && styles.groupActionNarrow,
        { borderTopColor: c.hair },
        pressed && styles.pressed,
      ]}
    >
      <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
        <Path d={GROUP_ICON_PATH[icon]} stroke={c.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={[styles.groupRowName, styles.groupActionText, narrow && styles.groupRowNameNarrow, { color: c.accent }]}>{label}</Text>
      <Mark name="next" size={16} color={c.muted} />
    </Pressable>
  );
}

function GroupsList({
  groups,
  onOpenGroup,
  onCreateGroup,
  onJoinGroup,
}: Pick<ProfileScreenProps, 'groups' | 'onOpenGroup' | 'onCreateGroup' | 'onJoinGroup'>) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  return (
    <View style={[styles.groupsList, !narrow && styles.groupsWide]}>
      {groups.length === 0 ? (
        <View style={styles.groupsEmpty}>
          <Mark name="people" size={28} color={c.muted} />
          <Text style={[styles.groupRowName, narrow && styles.groupRowNameNarrow, styles.groupsEmptyTitle, { color: c.text }]}>
            Групп пока нет
          </Text>
          <Text style={[styles.groupsEmptyText, { color: c.muted }]}>Создайте группу или введите код из приглашения.</Text>
        </View>
      ) : (
        groups.map((g, i) => (
          <GroupListRow key={g.id} group={g} first={i === 0} onPress={onOpenGroup ? () => onOpenGroup(g.id) : undefined} />
        ))
      )}
      <View style={styles.groupActions}>
        <GroupActionRow icon="addPerson" label="Создать группу" onPress={onCreateGroup} />
        <GroupActionRow icon="hash" label="Вступить по коду" onPress={onJoinGroup} />
      </View>
    </View>
  );
}

export const ProfileScreen = memo(function ProfileScreen(props: ProfileScreenProps) {
  const styles = useStyles();
  const {
    me,
    groups,
    insets = NO_INSETS,
    onBack,
    onEditAvatar,
    onEditName,
    onEditNick,
    onEditGender,
    onPickColor,
    onPickCustomColor,
    onOpenGroup,
    onCreateGroup,
    onJoinGroup,
    onOpenAppSettings,
    onChangePassword,
    hasPassword,
    onLogout,
    onDeleteAccount,
    syncIssues,
    onOpenSyncIssues,
    section = 'profile',
    onDetails,
    onSecurity,
    status,
    onSync,
    quota,
    onOpenSpend,
    onOpenTrash,
    trashCount,
    compact = false,
    onCompact,
  } = props;
  const { c } = useTheme();
  const narrow = useNarrow();
  const nick = me.nick ? `@${me.nick}` : '';
  const longName = Array.from(me.name.trim()).length > LONG_NAME;

  if (section === 'details') {
    return (
      <AccountPage title="Изменить профиль" insets={insets} onBack={onBack}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Цвет и символ"
          disabled={!onEditAvatar}
          onPress={onEditAvatar}
          style={({ pressed }) => [styles.avatarButton, pressed && styles.pressed]}
        >
          <AvatarSquare me={me} />
          <View style={[styles.editBadge, { backgroundColor: c.text }]}>
            <EditIcon size={10} color={c.bg} />
          </View>
        </Pressable>
        <View style={styles.block}>
          <MenuCard>
            <MenuRow first label="Имя" value={me.name} onPress={onEditName} />
            <MenuRow label="Никнейм" value={nick} onPress={onEditNick} />
            <MenuRow label="Пол" value={me.gender ? GENDER_LABEL[me.gender] : 'Не указан'} onPress={onEditGender} />
            <MenuRow
              label="Цвет"
              arrow={false}
              right={<ColorSwatches value={me.color} onPick={onPickColor} onPickCustom={onPickCustomColor} />}
            />
          </MenuCard>
        </View>
      </AccountPage>
    );
  }

  if (section === 'groups') {
    return (
      <AccountPage title="Мои группы" insets={insets} onBack={onBack}>
        <GroupsList groups={groups} onOpenGroup={onOpenGroup} onCreateGroup={onCreateGroup} onJoinGroup={onJoinGroup} />
      </AccountPage>
    );
  }

  if (section === 'security') {
    return (
      <AccountPage title="Аккаунт" insets={insets} onBack={onBack}>
        <View style={styles.signIn}>
          <Text accessibilityRole="header" style={[styles.signInTitle, narrow && styles.signInTitleNarrow, { color: c.text }]}>
            Вход
          </Text>
          {me.email ? <MenuRow first label="Почта" meta={me.email} arrow={false} /> : null}
          <MenuRow
            first={!me.email}
            label={hasPassword === false ? 'Задать пароль' : 'Сменить пароль'}
            icon="lock"
            onPress={onChangePassword}
          />
        </View>
        <MenuSection title="Удаление аккаунта">
          <Text style={[styles.deleteHint, { color: c.muted }]}>
            Пропадут ваши хотелки и записи, в том числе добавленные в группы. Действие необратимо.
          </Text>
          <MenuRow first label="Удалить аккаунт" icon="trash" danger onPress={onDeleteAccount} />
        </MenuSection>
      </AccountPage>
    );
  }

  return (
    <AccountPage title="Профиль" insets={insets} onBack={onBack} status={status} onSync={onSync}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Изменить профиль"
        accessibilityValue={{ text: [me.name, nick, me.email].filter(Boolean).join(', ') }}
        disabled={!onDetails}
        onPress={onDetails}
        style={({ pressed }) => [styles.identity, narrow && styles.identityNarrow, pressed && styles.pressed]}
      >
        <AvatarSquare me={me} />
        <View style={styles.names}>
          <Text style={[styles.name, narrow && styles.nameNarrow, longName && styles.nameLong, longName && narrow && styles.nameLongNarrow, { color: c.text }]}>{me.name}</Text>
          {nick ? <Text style={[styles.subline, narrow && styles.sublineNarrow, { color: c.muted }]}>{nick}</Text> : null}
          {me.email ? <Text style={[styles.subline, narrow && styles.sublineNarrow, { color: c.muted }]}>{me.email}</Text> : null}
          <View style={styles.editLink}>
            <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={c.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m4 15-1 6 6-1L21 8q1-1 0-2l-3-3q-1-1-2 0Zm10-10 5 5M3 21h7" />
            </Svg>
            <Text style={[styles.editLinkText, { color: c.accent }]}>Изменить профиль</Text>
          </View>
        </View>
      </Pressable>

      <MenuCard>
        <QuotaCard quota={quota} onPress={onOpenSpend} />
        <MenuRow
          kind="settings"
          label="Настройки приложения"
          icon="filter"
          meta="Тема, напоминания и голос"
          onPress={onOpenAppSettings}
        />
        <MenuRow
          label="Недавно удалённые"
          icon="trash"
          value={trashCount === undefined ? undefined : String(trashCount)}
          onPress={onOpenTrash}
        />
        <MenuSwitch label="Компактные списки" value={compact} onChange={onCompact} />
      </MenuCard>

      <MenuSection title="Мои группы" count={groups.length}>
        {groups.length === 0 ? (
          <Text style={[styles.empty, { color: c.muted }]}>Создайте группу или попросите у участников код приглашения.</Text>
        ) : (
          groups.map((g, i) => (
            <MenuRow
              key={g.id}
              kind="group"
              first={i === 0}
              label={g.name}
              meta={groupMeta(g)}
              right={g.members?.length ? <MemberStack members={g.members} /> : undefined}
              onPress={onOpenGroup ? () => onOpenGroup(g.id) : undefined}
            />
          ))
        )}
        <View style={styles.groupButtons}>
          <GroupButton icon="plus" label="Создать" onPress={onCreateGroup} />
          <GroupButton icon="hash" label="Вступить по коду" wide onPress={onJoinGroup} />
        </View>
      </MenuSection>

      <MenuSection title="Аккаунт">
        <MenuRow first label="Пароль и удаление аккаунта" icon="lock" onPress={onSecurity} />
        {syncIssues ? <MenuRow label="Неотправленные изменения" icon="info" value={String(syncIssues)} onPress={onOpenSyncIssues} /> : null}
        <MenuRow label="Выйти из аккаунта" icon="exit" arrow={false} onPress={onLogout} />
      </MenuSection>
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  identity: { marginTop: px(7), marginBottom: px(21), flexDirection: 'row', alignItems: 'center', gap: px(16) },
  identityNarrow: { marginTop: px(6), marginBottom: px(16), gap: px(13) },
  pressed: { opacity: 0.6 },
  block: { marginTop: px(18) },
  signIn: { marginTop: px(6) },
  signInTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 20.4, letterSpacing: -0.45, marginBottom: px(10) },
  signInTitleNarrow: { fontSize: 16, lineHeight: 19.2, marginBottom: px(6) },
  deleteHint: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: -0.09, marginBottom: px(8) },
  avatar: {
    width: px(76),
    height: px(76),
    borderRadius: 10,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarNarrow: { width: px(62), height: px(62) },
  avatarText: { fontFamily: fonts.sans600, fontSize: 36, letterSpacing: -0.8 },
  avatarTextNarrow: { fontSize: 31 },
  avatarTextDouble: { fontSize: 23 },
  avatarButton: { alignSelf: 'flex-start' },
  editBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  names: { flex: 1, minWidth: 0, gap: px(4) },
  name: { fontFamily: fonts.sans600, fontSize: 26, lineHeight: 30.2, letterSpacing: -0.6 },
  nameNarrow: { fontSize: 22, lineHeight: 25.5 },
  nameLong: { fontSize: 20, lineHeight: 23.2, letterSpacing: -0.5 },
  nameLongNarrow: { fontSize: 18, lineHeight: 21 },
  subline: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16.25, letterSpacing: 0 },
  sublineNarrow: { fontSize: 12, lineHeight: 15 },
  editLink: { flexDirection: 'row', alignItems: 'center', gap: px(5), marginTop: px(4) },
  editLinkText: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 13, lineHeight: 15.6, letterSpacing: 0 },
  stack: { flexDirection: 'row', flexShrink: 0 },
  member: {
    width: px(26),
    height: px(26),
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberNarrow: { width: px(23), height: px(23) },
  memberNarrowLarge: { width: px(24), height: px(24) },
  memberOverlap: { marginLeft: -6 },
  memberRing: { position: 'absolute', top: -2, right: -2, bottom: -2, left: -2, borderRadius: 7 },
  memberText: { fontFamily: fonts.sans600, fontSize: 12 },
  memberTextNarrow: { fontSize: 11 },
  empty: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 19, paddingVertical: px(14) },
  groupButtons: { flexDirection: 'row', gap: px(7), marginTop: px(10) },
  groupButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: hit(45),
    borderRadius: 6,
    paddingHorizontal: px(8),
    paddingVertical: px(6),
    flexDirection: 'row',
    gap: px(7),
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupButtonWide: { flexGrow: 1.4 },
  groupButtonNarrow: { gap: px(5) },
  groupButtonText: {
    flexShrink: 1,
    fontFamily: fonts.sans600,
    fontSize: 14,
    lineHeight: 17.2,
    letterSpacing: -0.15,
    textAlign: 'center',
  },
  groupButtonTextNarrow: { fontSize: 13, lineHeight: 16 },
  groupsList: { marginTop: px(-4) },
  groupsWide: { marginHorizontal: px(-1) },
  groupRow: { minHeight: hit(70), paddingVertical: px(10), flexDirection: 'row', alignItems: 'center', gap: px(9) },
  groupRowNarrow: { gap: px(6) },
  groupRowTexts: { flex: 1, minWidth: 0, gap: px(3) },
  groupRowName: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19.5, letterSpacing: -0.16 },
  groupRowNameNarrow: { fontSize: 14, lineHeight: 18.2 },
  groupRowMeta: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  groupActions: { marginTop: px(12) },
  groupAction: {
    minHeight: hit(53),
    paddingVertical: px(8),
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(12),
  },
  groupActionNarrow: { gap: px(10) },
  groupActionText: { flex: 1, minWidth: 0 },
  groupsEmpty: { alignItems: 'center', paddingVertical: px(28) },
  groupsEmptyTitle: { marginTop: px(10), textAlign: 'center' },
  groupsEmptyText: { marginTop: px(4), fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, textAlign: 'center' },
}));
