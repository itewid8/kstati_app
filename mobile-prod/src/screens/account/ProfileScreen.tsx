/**
 * Профиль (C-Profile): карточка человека, статистика и настройки, «Мои группы», «Аккаунт».
 * Вложенные разделы — через section: details (правка профиля) и security (пароль и удаление).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { CATEGORY_LABEL, type Gender, type GroupCategory, type ID, type PaletteKey, type PersonColor } from '@/lib/types';
import { fonts, size as S, useTheme } from '@/ui';
import { SnowCap } from '@/ui/winter';
import { EditIcon } from './components/AccountIcons';
import { AccountPage, MenuCard, MenuRow, MenuSection, MenuSwitch, QuotaCard } from './components/AccountMenu';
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
  onLogout?: () => void;
  onDeleteAccount?: () => void;
  /** Записей в очереди отправки и среди отклонённых (правки одной записи — одна); 0 или нет — строки нет */
  syncIssues?: number;
  onOpenSyncIssues?: () => void;

  /** Какой раздел показать; по умолчанию — profile */
  section?: 'profile' | 'details' | 'security';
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

/** Символ аватара или первая буква имени (по кодовым точкам, чтобы не разрезать эмодзи) */
function symbolOf(name: string, avatar?: string | null): string {
  return avatar || (Array.from(name.trim())[0] ?? '').toLocaleUpperCase('ru-RU');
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
  const { c, person } = useTheme();
  return (
    <View style={[styles.avatar, { borderColor: c.hair }]}>
      {/* Прозрачность — отдельным слоем, чтобы буква оставалась контрастной */}
      <View style={[StyleSheet.absoluteFill, styles.avatarFill, { backgroundColor: person(me.color) }]} />
      <Text allowFontScaling={false} style={[styles.avatarText, { color: c.text }]}>
        {symbolOf(me.name, me.avatar)}
      </Text>
      <SnowCap seed={4} width={styles.avatar.width} />
    </View>
  );
}

function MemberStack({ members }: { members: NonNullable<ProfileGroup['members']> }) {
  const styles = useStyles();
  const { c, person } = useTheme();
  return (
    <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {members.slice(0, MAX_STACK).map((m, i) => (
        <View key={`${i}-${m.name}`} style={[styles.member, i > 0 && styles.memberOverlap, { backgroundColor: c.bg, borderColor: c.bg }]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: person(m.color), opacity: 0.24, borderRadius: 5 }]} />
          <Text allowFontScaling={false} style={[styles.memberText, { color: c.text }]}>
            {symbolOf(m.name, m.avatar)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function GroupButton({ sign, label, onPress }: { sign: string; label: string; onPress?: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.groupButton, { backgroundColor: c.alt }, pressed && styles.pressed]}
    >
      <Text style={[styles.groupButtonText, { color: c.text }]}>{`${sign} ${label}`}</Text>
    </Pressable>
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
  const nick = me.nick ? `@${me.nick}` : '';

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

  if (section === 'security') {
    return (
      <AccountPage title="Аккаунт" insets={insets} onBack={onBack}>
        <MenuCard>
          <MenuRow first label="Сменить пароль" icon="lock" onPress={onChangePassword} />
          <MenuRow label="Удалить аккаунт" icon="trash" arrow={false} danger onPress={onDeleteAccount} />
        </MenuCard>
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
        style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
      >
        <AvatarSquare me={me} />
        <View style={styles.names}>
          <Text style={[styles.name, { color: c.text }]}>{me.name}</Text>
          {nick ? <Text style={[styles.subline, { color: c.muted }]}>{nick}</Text> : null}
          {me.email ? <Text style={[styles.subline, { color: c.muted }]}>{me.email}</Text> : null}
          <View style={styles.editLink}>
            <EditIcon size={13} color={c.accent} />
            <Text style={[styles.subline, styles.editLinkText, { color: c.accent }]}>Изменить профиль</Text>
          </View>
        </View>
      </Pressable>

      <View style={styles.block}>
        <MenuCard>
          <QuotaCard quota={quota} onPress={onOpenSpend} />
          <MenuRow label="Настройки приложения" icon="filter" meta="Тема, масштаб, голос и напоминания" onPress={onOpenAppSettings} />
          <MenuRow
            label="Недавно удалённые"
            icon="trash"
            value={trashCount === undefined ? undefined : String(trashCount)}
            onPress={onOpenTrash}
          />
          <MenuSwitch label="Компактные списки" value={compact} onChange={onCompact} />
        </MenuCard>
      </View>

      <MenuSection title="Мои группы" count={groups.length}>
        {groups.length === 0 ? (
          <Text style={[styles.empty, { color: c.muted }]}>Групп пока нет. Создайте свою или вступите по коду.</Text>
        ) : (
          groups.map((g, i) => (
            <MenuRow
              key={g.id}
              first={i === 0}
              label={g.name}
              meta={groupMeta(g)}
              right={g.members?.length ? <MemberStack members={g.members} /> : undefined}
              onPress={onOpenGroup ? () => onOpenGroup(g.id) : undefined}
            />
          ))
        )}
        <View style={styles.groupButtons}>
          <GroupButton sign="+" label="Создать" onPress={onCreateGroup} />
          <GroupButton sign="#" label="Вступить по коду" onPress={onJoinGroup} />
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
  identity: { paddingTop: px(4), flexDirection: 'row', alignItems: 'center', gap: px(16) },
  pressed: { opacity: 0.6 },
  block: { marginTop: px(18) },
  avatar: {
    width: px(76),
    height: px(76),
    borderRadius: 10,
    flexShrink: 0,
    borderWidth: S.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFill: { borderRadius: 10, opacity: 0.28 },
  avatarText: { fontFamily: fonts.sans600, fontSize: 36 },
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
  names: { flex: 1, minWidth: 0, gap: px(3) },
  name: { fontFamily: fonts.sans500, fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  subline: { fontFamily: fonts.sans400, fontSize: 13, letterSpacing: 0 },
  editLink: { flexDirection: 'row', alignItems: 'center', gap: px(5), marginTop: px(3) },
  editLinkText: { flexShrink: 1, fontFamily: fonts.sans500 },
  stack: { flexDirection: 'row', flexShrink: 0 },
  member: {
    width: px(26),
    height: px(26),
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberOverlap: { marginLeft: -6 },
  memberText: { fontFamily: fonts.sans600, fontSize: 11 },
  empty: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 19, paddingVertical: px(14) },
  groupButtons: { flexDirection: 'row', gap: px(8), marginTop: px(8) },
  groupButton: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: hit(44),
    borderRadius: 6,
    paddingHorizontal: px(8),
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupButtonText: { fontFamily: fonts.sans500, fontSize: 13, textAlign: 'center' },
}));
