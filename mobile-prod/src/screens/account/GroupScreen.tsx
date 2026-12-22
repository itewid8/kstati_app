/**
 * Группа (C-Group): название, категория, код приглашения, участники, мои дела в группе, общие списки, «Покинуть группу».
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { plural } from '@/lib/plans';
import { CATEGORY_LABEL, type GroupCategory, type ID, type PersonColor } from '@/lib/types';
import { feedAvatar } from '@/ui/useTheme';
import { fonts, useTheme } from '@/ui';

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

const LIST_LABEL: Record<SharedListKey, string> = { tasks: 'Дела', wishes: 'Хочу', watch: 'Смотреть', ideas: 'Заметки' };

const LIST_ICON = { tasks: 'calendar', wishes: 'heart', watch: 'film', ideas: 'note' } as const;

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

/* ---------- Тонкие контурные иконки, сетка 24 ---------- */

const GLYPHS = {
  check: 'm4 12 5 5 11-11',
  pencil: 'm4 16 12-12a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1 1-5Zm10-10 4 4',
  people: 'M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM16 4a3.6 3.6 0 0 1 0 7m1 4a5 5 0 0 1 5 5v1',
  userPlus: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM19 7v8m-4-4h8',
  calendar: 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18m-13 6 3 3 5-6',
  calendarCheck: 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18m-13 6 3 3 5-6',
  heart: 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z',
  film: 'M4 5h16q2 0 2 2v10q0 2-2 2h-16q-2 0-2-2V7q0-2 2-2ZM10 9v6l5-3z',
  note: 'M4 3h16v13l-5 5H4zM15 21v-5h5M8 8h8m-8 4h5',
  chevron: 'm9 5 7 7-7 7',
  back: 'm15 5-7 7 7 7',
} as const;

function Glyph({ name, size, color }: { name: keyof typeof GLYPHS; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={GLYPHS[name]} stroke={color} strokeWidth={name === 'check' ? 2.4 : name === 'people' ? 1.65 : name === 'back' ? 2.1 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/* ---------- Нижнее окно ---------- */

type SheetState =
  | { kind: 'invite'; feedback?: string }
  | { kind: 'leave' }
  | { kind: 'member'; id: ID }
  | { kind: 'admin'; id: ID; admin: boolean }
  | { kind: 'remove'; id: ID };

type SheetProps = {
  title: string;
  text: string;
  bottomInset: number;
  onClose: () => void;
  children: ReactNode;
};

function BottomSheet({ title, text, bottomInset, onClose, children }: SheetProps) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрыть окно"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.backdrop, dark && { backgroundColor: 'rgba(0,0,0,0.6)' }]}
        />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg }]}>
          <ScrollView
            key={title}
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheetContent, { paddingBottom: 20 + bottomInset }]}
            showsVerticalScrollIndicator={false}
          >
            <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.text }]}>{title}</Text>
            <Text style={[styles.sheetText, { color: c.muted }]}>{text}</Text>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

type SheetButtonProps = {
  label: string;
  tone?: 'main' | 'alt' | 'danger' | 'link';
  /** Половина ряда */
  half?: boolean;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress?: () => void;
};

function SheetButton({ label, tone = 'alt', half, accessibilityLabel, disabled, onPress }: SheetButtonProps) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const backgroundColor = tone === 'main' ? c.text : tone === 'danger' ? (dark ? '#ff8b80' : '#b32c22')
    : tone === 'link' ? 'transparent' : dark ? '#2c2e2e' : '#e7e7e0';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.sheetButton, half && styles.half, { backgroundColor }, pressed && styles.pressed]}
    >
      <Text style={[styles.sheetButtonText, half && styles.halfText, { color: tone === 'link' ? c.accent : tone === 'alt' ? c.text : c.bg }]}>{label}</Text>
    </Pressable>
  );
}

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
  const theme = useTheme();
  const { c } = theme;
  const { width } = useWindowDimensions();
  const narrow = width <= NARROW_WIDTH;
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
    const base = { bottomInset: insets.bottom, onClose: closeSheet };
    if (s.kind === 'invite') {
      const send = async (action: GroupScreenProps['onCopyCode']) => {
        const feedback = await action?.();
        if (feedback) setSheet(prev => prev === s ? { ...s, feedback } : prev);
      };
      if (!inviteCode) {
        return (
          <BottomSheet {...base} title="Нет связи" text="Проверьте подключение, чтобы получить код группы.">
            <View style={styles.sheetActions}>
              <SheetButton label="Закрыть" onPress={closeSheet} />
            </View>
          </BottomSheet>
        );
      }
      return (
        <BottomSheet
          {...base}
          title="Код приглашения"
          text={`Группа «${name}». С кодом можно посмотреть условия и вступить в группу.`}
        >
          <View
            accessible
            accessibilityLabel={`Код приглашения ${inviteCode.split('').join(' ')}`}
            style={[styles.code, { backgroundColor: c.panel, borderColor: c.hair }]}
          >
            <Text selectable numberOfLines={1} adjustsFontSizeToFit style={[styles.codeText, { color: c.text }]}>{inviteCode}</Text>
          </View>
          <Text accessibilityLiveRegion="polite" style={[styles.meta, styles.codeHint, { color: c.muted }]}>
            {s.feedback ?? 'Отправьте код тем, кого хотите пригласить.'}
          </Text>
          <View style={styles.inviteActions}>
            <View style={styles.sheetRow}>
              <SheetButton half label="Копировать" accessibilityLabel="Копировать код" disabled={!onCopyCode} onPress={() => void send(onCopyCode)} />
              <SheetButton half tone="main" label="Поделиться" accessibilityLabel="Поделиться кодом" disabled={!onShareCode} onPress={() => void send(onShareCode)} />
            </View>
            <SheetButton tone="link" label="Закрыть" onPress={closeSheet} />
          </View>
        </BottomSheet>
      );
    }

    if (s.kind === 'leave') {
      return (
        <BottomSheet {...base} title={`Выйти из «${name}»?`} text={leaveText()}>
          <View style={styles.sheetActions}>
            <SheetButton
              tone="danger"
              label="Выйти из группы"
              onPress={() => {
                closeSheet();
                onLeave?.();
              }}
            />
            <SheetButton label="Отмена" onPress={closeSheet} />
          </View>
        </BottomSheet>
      );
    }

    if (!target) return null;

    if (s.kind === 'member') {
      const isAdmin = target.role === 'admin';
      return (
        <BottomSheet
          {...base}
          title={target.name}
          text={
            isAdmin
              ? 'Администратор. Может приглашать людей, менять название и тип группы, исключать участников.'
              : 'Участник. Пользуется общими списками группы, но не управляет ею.'
          }
        >
          <View style={styles.sheetActions}>
            {canSetAdmin ? (
              <SheetButton
                tone="main"
                label={isAdmin ? 'Снять права администратора' : 'Назначить администратором'}
                onPress={() => setSheet({ kind: 'admin', id: target.id, admin: !isAdmin })}
              />
            ) : null}
            {onRemove ? (
              <SheetButton tone="danger" label="Исключить из группы" onPress={() => setSheet({ kind: 'remove', id: target.id })} />
            ) : null}
            <SheetButton label="Отмена" onPress={closeSheet} />
          </View>
        </BottomSheet>
      );
    }

    if (s.kind === 'admin') {
      return (
        <BottomSheet
          {...base}
          title={s.admin ? 'Назначить администратором?' : 'Снять права администратора?'}
          text={
            s.admin
              ? `${target.name} сможет приглашать людей, менять название и тип группы и исключать участников.`
              : `${target.name} больше не сможет управлять группой, но останется в ней участником.`
          }
        >
          <View style={styles.sheetActions}>
            <SheetButton
              tone={s.admin ? 'main' : 'danger'}
              label={s.admin ? 'Назначить' : 'Снять права'}
              onPress={() => {
                closeSheet();
                onSetAdmin?.(s.id, s.admin);
              }}
            />
            <SheetButton label="Отмена" onPress={closeSheet} />
          </View>
        </BottomSheet>
      );
    }

    return (
      <BottomSheet
        {...base}
        title="Исключить из группы?"
        text={`${target.name} потеряет доступ к группе. Фильмы, которые добавил этот участник, удалятся из группы. Его личные дела и желания останутся у него, но группа перестанет их видеть.`}
      >
        <View style={styles.sheetActions}>
          <SheetButton
            tone="danger"
            label="Исключить из группы"
            onPress={() => {
              closeSheet();
              onRemove?.(s.id);
            }}
          />
          <SheetButton label="Отмена" onPress={closeSheet} />
        </View>
      </BottomSheet>
    );
  };

  const shareTotal = share ? share.visible + share.hidden : 0;
  const shareTitle = share?.selectOnly ? 'Только выбранные' : 'Все, кроме скрытых';
  const shareMeta =
    share && shareTotal > 0
      ? `Видно группе — ${share.visible} из ${shareTotal} ${plural(shareTotal, 'дела', 'дел', 'дел')}`
      : 'Дел пока нет';

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: c.bg }}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад"
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Glyph name="back" size={23} color={c.text} />
          </Pressable>
          {props.notice ? (
            <View style={styles.noticeArea} pointerEvents="none">
              <View style={[styles.notice, { backgroundColor: theme.dark ? '#1d4030' : '#cdeedb' }]}>
                <Glyph name="check" size={17} color={c.success} />
                <Text accessibilityRole="alert" style={[styles.noticeText, { color: c.success }]}>{props.notice}</Text>
              </View>
            </View>
          ) : <Text accessibilityRole="header" numberOfLines={1} style={[styles.headerTitle, { color: c.text }]}>Группа</Text>}
          {canManage && onRename ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Название и тип группы"
              onPress={onRename}
              style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
            >
              <Glyph name="pencil" size={20} color={c.text} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={{ paddingBottom: 15 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={[styles.hero, { borderBottomColor: c.hair }]}>
            <View style={[styles.heroIcon, { backgroundColor: c.accentSoft }]}>
              <Glyph name="people" size={narrow ? 25 : 29} color={c.accent} />
            </View>
            <View style={styles.body}>
              <Text style={[styles.heroName, { color: c.text }]}>{name}</Text>
              <Text style={[styles.heroMeta, { color: c.muted }]}>{meta}</Text>
            </View>
          </View>
          {canManage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Пригласить по коду"
              onPress={() => setSheet({ kind: 'invite' })}
              style={({ pressed }) => [styles.invite, { backgroundColor: c.accentSoft }, pressed && styles.pressed]}
            >
              <Glyph name="userPlus" size={20} color={c.accent} />
              <Text style={[styles.inviteText, { color: c.accent }]}>Пригласить по коду</Text>
            </Pressable>
          ) : null}
          {share ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>Видимость моих дел</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Видимость моих дел: ${shareTitle}. ${shareMeta}`}
                accessibilityState={{ disabled: !onOpenShare }}
                disabled={!onOpenShare}
                onPress={onOpenShare}
                style={({ pressed }) => [
                  styles.share,
                  { backgroundColor: c.panel, borderColor: c.hair },
                  pressed && styles.pressed,
                ]}
              >
                <Glyph name="calendarCheck" size={21} color={c.accent} />
                <View style={styles.body}>
                  <Text style={[styles.shareTitle, { color: c.text }]}>{shareTitle}</Text>
                  <Text style={[styles.meta, styles.shareMeta, { color: c.muted }]}>{shareMeta}</Text>
                </View>
                {onOpenShare ? <Glyph name="chevron" size={16} color={c.accent} /> : null}
              </Pressable>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>Общие списки</Text>
            <View style={[styles.lists, { backgroundColor: c.alt }]}>
              {lists.map((l) => (
                <Pressable
                  key={l.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${LIST_LABEL[l.key]}, ${listSummary(l)}`}
                  accessibilityState={{ disabled: !onOpenList }}
                  disabled={!onOpenList}
                  onPress={onOpenList ? () => onOpenList(l.key) : undefined}
                  style={({ pressed }) => [styles.list, pressed && styles.pressed]}
                >
                  <Glyph name={LIST_ICON[l.key]} size={21} color={c.text} />
                  <Text numberOfLines={1} style={[styles.listLabel, { color: c.text }]}>{LIST_LABEL[l.key]}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>Участники</Text>
              <Text style={[styles.sectionCount, { color: c.muted }]}>{total}</Text>
            </View>
            <View style={styles.members}>
              {members.map((m, i) => {
                const open = canOpen(m);
                const { color: fill, ink } = m.color === 'pink'
                  ? (theme.dark ? { color: '#482935', ink: '#ff9bc5' } : { color: '#fbdce8', ink: '#a31f54' })
                  : m.color === 'green'
                    ? (theme.dark ? { color: '#1d4030', ink: '#7be1ae' } : { color: '#cdeedb', ink: '#00724a' })
                    : m.isMe && m.color === 'blue' && !theme.dark ? { color: '#cfdcf1', ink: '#24447b' } : feedAvatar(m.color, theme);
                const content = (
                  <>
                    <View style={[styles.avatar, { backgroundColor: fill }]}>
                      <Text numberOfLines={1} style={[styles.avatarText, { color: ink }]}>
                        {m.avatar || upper(Array.from(m.name.trim())[0] ?? '')}
                      </Text>
                    </View>
                    <View style={styles.body}>
                      <View style={styles.memberNameRow}>
                        <Text numberOfLines={1} style={[styles.memberName, styles.shrink, { color: c.text }]}>{m.name}</Text>
                        {m.isMe ? <Text style={[styles.memberName, { color: c.text }]}>{' · Вы'}</Text> : null}
                      </View>
                      <Text style={[styles.meta, styles.memberRole, { color: c.muted }]}>{ROLE_LABEL[m.role]}</Text>
                    </View>
                    {open ? <Glyph name="chevron" size={16} color={c.muted} /> : null}
                  </>
                );
                const label = `${m.name}${m.isMe ? ', вы' : ''}, ${ROLE_LABEL[m.role]}`;
                const rowStyle = [styles.member, i > 0 && styles.memberDivider, { borderTopColor: c.hair }];
                return open ? (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    onPress={() => setSheet({ kind: 'member', id: m.id })}
                    style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
                  >
                    {content}
                  </Pressable>
                ) : (
                  <View key={m.id} accessible accessibilityLabel={label} style={rowStyle}>
                    {content}
                  </View>
                );
              })}
            </View>
          </View>

          {onLeave ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Выйти из группы"
              onPress={() => setSheet({ kind: 'leave' })}
              style={({ pressed }) => [styles.leave, { backgroundColor: c.alt }, pressed && styles.pressed]}
            >
              <Text style={[styles.sheetButtonText, { color: theme.dark ? '#ff8b80' : '#b32c22' }]}>Выйти из группы</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {activeSheet ? renderSheet(activeSheet) : null}
    </View>
  );
});

/* ---------- Стили: обычная ширина и узкий экран ---------- */

const NARROW_WIDTH = 365;

const makeStyles = (narrow: boolean) => {
  /** Значение для 390 и для узкого экрана */
  const v = (wide: number, small: number) => (narrow ? small : wide);
  return createDensityStyles(({ px, hit }) => StyleSheet.create({
    screen: { flex: 1 },
    content: { paddingHorizontal: px(v(17, 13)) },
    body: { flex: 1, minWidth: 0 },
    shrink: { flexShrink: 1 },
    pressed: { opacity: 0.65 },

    header: { minHeight: hit(v(62, 54)), paddingTop: v(6, 3), paddingBottom: px(v(12, 7)), paddingHorizontal: px(v(17, 13)), flexDirection: 'row', alignItems: 'center', gap: px(6) },
    back: { width: 44, height: 44, marginLeft: v(6, 1) - px(v(17, 13)), marginRight: v(-2, -1), alignItems: 'center', justifyContent: 'center' },
    noticeArea: { flex: 1, alignItems: 'center' },
    notice: { flexDirection: 'row', alignItems: 'center', gap: px(6), paddingVertical: px(8), paddingHorizontal: px(10), borderRadius: 7 },
    noticeText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
    headerTitle: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: v(24, 22), lineHeight: v(28, 25), letterSpacing: -0.84 },
    edit: { width: hit(44), height: hit(44), marginRight: -9, alignItems: 'center', justifyContent: 'center' },

    hero: { paddingTop: px(v(9, 4)), paddingBottom: px(v(18, 11)), borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: px(v(14, 11)) },
    heroIcon: { width: v(54, 46), height: v(54, 46), borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    heroName: { fontFamily: fonts.sans600, fontSize: v(22, 19), lineHeight: v(24.86, 21.47), letterSpacing: v(-0.65, -0.5) },
    heroMeta: { marginTop: px(v(5, 3)), fontFamily: fonts.sans500, fontSize: v(14, 13), lineHeight: v(17.5, 16) },
    invite: {
      marginTop: px(13),
      minHeight: hit(45),
      paddingHorizontal: px(12),
      borderRadius: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(8),
    },
    inviteText: { flexShrink: 1, letterSpacing: -0.2, fontFamily: fonts.sans600, fontSize: v(15, 14) },

    section: { marginTop: px(v(20, 14)) },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: px(8) },
    sectionTitle: { fontFamily: fonts.sans600, fontSize: v(17, 16), lineHeight: v(21.25, 20), letterSpacing: -0.38 },
    sectionCount: { fontFamily: fonts.mono500, fontSize: 13, lineHeight: 18 },
    meta: { fontFamily: fonts.sans500, fontSize: v(13, 12.5), lineHeight: v(17.4, 16.75) },

    share: {
      marginTop: px(10),
      minHeight: hit(v(62, 56)),
      paddingVertical: px(v(10, 8)),
      paddingHorizontal: px(v(12, 10)),
      borderRadius: 7,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: px(v(11, 7)),
    },
    shareTitle: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19.5, letterSpacing: -0.16 },
    shareMeta: { marginTop: px(3) },

    lists: { marginTop: px(9), flexDirection: 'row', borderRadius: 8 },
    list: { flex: 1, minWidth: 0, minHeight: hit(v(66, 61)), paddingHorizontal: px(2), alignItems: 'center', justifyContent: 'center', gap: px(5) },
    listLabel: { fontFamily: fonts.sans500, fontSize: v(12, 11.5), lineHeight: 16 },

    members: { marginTop: px(5) },
    member: { minHeight: hit(v(57, 54)), paddingVertical: px(v(9, 8)), flexDirection: 'row', alignItems: 'center', gap: px(10) },
    memberDivider: { borderTopWidth: 1 },
    avatar: { width: 35, height: 35, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    avatarText: { fontFamily: fonts.sans600, fontSize: 15 },
    memberNameRow: { flexDirection: 'row', alignItems: 'center' },
    memberName: { fontFamily: fonts.sans500, fontSize: v(15, 14), lineHeight: v(19.5, 18) },
    memberRole: { marginTop: px(2) },

    leave: {
      marginTop: px(14),
      minHeight: hit(v(47, 45)),
      paddingHorizontal: px(12),
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },

    overlay: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { backgroundColor: 'rgba(18,20,24,0.33)' },
    sheet: { maxHeight: '92%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
    sheetScroll: { flexGrow: 0, flexShrink: 1 },
    sheetContent: { paddingTop: px(20), paddingHorizontal: px(v(17, 13)) },
    sheetTitle: { letterSpacing: -0.6, fontFamily: fonts.sans600, fontSize: 21, lineHeight: 26 },
    sheetText: { marginTop: px(10), fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
    sheetActions: { marginTop: px(18), gap: px(8) },
    inviteActions: { marginTop: px(18) },
    sheetRow: { flexDirection: 'row', gap: px(8) },
    sheetButton: {
      minHeight: hit(v(47, 45)),
      paddingVertical: px(8),
      paddingHorizontal: px(12),
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    halfText: { fontSize: v(14, 13) },
    half: { flex: 1, minWidth: 0 },
    sheetButtonText: { letterSpacing: -0.2, textAlign: 'center', fontFamily: fonts.sans600, fontSize: v(15, 14) },

    codeHint: { marginTop: px(10) },
    code: { marginTop: px(18), paddingVertical: px(11), paddingHorizontal: px(12), borderRadius: 7, borderWidth: 1, alignItems: 'center' },
    // Отступ слева уравновешивает трекинг после последнего знака
    codeText: { paddingLeft: 6, textAlign: 'center', fontFamily: fonts.mono600, fontSize: 24, lineHeight: 31.2, letterSpacing: 6 },
  }));
};

const useWideStyles = makeStyles(false);
const useNarrowStyles = makeStyles(true);

function useStyles() {
  const { width } = useWindowDimensions();
  const wide = useWideStyles();
  const narrow = useNarrowStyles();
  return width <= NARROW_WIDTH ? narrow : wide;
}
