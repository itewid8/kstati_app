/**
 * Профиль (C-Profile): аватар-квадрат цвета человека, имя, разделы ПРОФИЛЬ / ГРУППЫ (с «Новая группа» и
 * «Вступить по коду») / ПРИЛОЖЕНИЕ И АККАУНТ.
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CATEGORY_LABEL, type Gender, type GroupCategory, type ID, type PaletteKey, type PersonColor } from '@/lib/types';
import { IconButton, Marquee, SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { EditIcon } from './components/AccountIcons';
import { AccountRow } from './components/AccountRow';
import { ColorSwatches } from './components/ColorSwatches';
import { accountText } from './components/accountTheme';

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
};

const NO_INSETS = { top: 0, bottom: 0 };

const GENDER_LABEL: Record<Gender, string> = { m: 'Мужской', f: 'Женский' };

export const ProfileScreen = memo(function ProfileScreen(props: ProfileScreenProps) {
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
  } = props;
  const { c, person, personInk } = useTheme();
  const nick = me.nick ? `@${me.nick}` : '';
  const subline = [nick, me.email].filter(Boolean).join(' · ');
  const symbol = me.avatar || me.name.slice(0, 1).toLocaleUpperCase('ru-RU');

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + S.topBarTop, paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      {/* «Назад», имя и иконка справа — одной строкой: отдельная строка ради одной кнопки не нужна */}
      <View style={styles.identity}>
        <IconButton icon="back" accessibilityLabel="Назад" onPress={onBack} iconSize={S.iconSmall} />
        <View style={styles.names}>
          <Text accessibilityRole="header" style={[styles.name, { color: c.text }]}>
            {me.name}
          </Text>
          <Marquee style={[accountText.rowValue, styles.subline, { color: c.muted }]}>
            {subline}
          </Marquee>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Цвет и символ"
          onPress={onEditAvatar}
          style={[styles.avatar, { borderColor: c.hair, backgroundColor: person(me.color) }]}
        >
          <Text style={[styles.avatarText, { color: personInk(me.color) }]}>{symbol}</Text>
          <View style={[styles.editBadge, { backgroundColor: c.text }]}>
            <EditIcon size={10} color={c.bg} />
          </View>
        </Pressable>
      </View>

      <View style={styles.sections}>
        <SectionBox title="Профиль">
          <AccountRow label="Имя" value={me.name} onPress={onEditName} />
          <AccountRow label="Никнейм" value={nick} onPress={onEditNick} />
          <AccountRow label="Пол" value={me.gender ? GENDER_LABEL[me.gender] : 'Не указан'} onPress={onEditGender} />
          <AccountRow
            label="Цвет"
            chevron={false}
            right={<ColorSwatches value={me.color} onPick={onPickColor} onPickCustom={onPickCustomColor} />}
          />
        </SectionBox>

        <SectionBox title="Группы">
          {groups.map((g) => (
            <AccountRow
              key={g.id}
              label={g.name}
              value={`${CATEGORY_LABEL[g.category]} · ${g.memberCount}`}
              onPress={onOpenGroup ? () => onOpenGroup(g.id) : undefined}
            />
          ))}
          <AccountRow label="Новая группа" value="+" onPress={onCreateGroup} />
          <AccountRow label="Вступить по коду" onPress={onJoinGroup} />
        </SectionBox>

        <SectionBox title="Приложение и аккаунт">
          <AccountRow label="Настройки приложения" onPress={onOpenAppSettings} />
          <AccountRow label="Сменить пароль" onPress={onChangePassword} />
          {syncIssues ? (
            <AccountRow label="Неотправленные изменения" value={String(syncIssues)} onPress={onOpenSyncIssues} />
          ) : null}
          <AccountRow label="Выйти" chevron={false} onPress={onLogout} />
          <AccountRow label="Удалить аккаунт" chevron={false} danger onPress={onDeleteAccount} />
        </SectionBox>
      </View>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.side },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 10,
    flexShrink: 0,
    borderWidth: S.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.sans600, fontSize: 24 },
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
  names: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontFamily: fonts.sans600, fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  subline: { fontFamily: fonts.sans500, fontSize: 13, letterSpacing: 0 },
  sections: { marginTop: 14, gap: 8 },
});
