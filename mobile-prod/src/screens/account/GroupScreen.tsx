/**
 * Группа (C-Group): название, категория, код приглашения, участники, мои дела в группе, общие списки, «Покинуть группу».
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { plural } from '@/lib/plans';
import { CATEGORIES, type GroupCategory, type ID, type PersonColor } from '@/lib/types';
import { Icon, SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { AccountHeader } from './components/AccountHeader';
import { CopyIcon, EditIcon, ShareIcon } from './components/AccountIcons';
import { AccountRow } from './components/AccountRow';
import { MemberRow } from './components/MemberRow';
import { SaveBar } from './components/SaveBar';
import { accountText, gridColumn, useAccountPalette } from './components/accountTheme';
import { CATEGORY_SHORT } from './components/categories';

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
  /** Это вы — к имени добавляется «(вы)» */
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
  /** Ваша роль — в подписи под названием: «3 человека · Создатель» */
  myRole: GroupRole;
  members: GroupMember[];
  lists: SharedListSummary[];
  /** «МОИ ДЕЛА В ГРУППЕ»: мой режим, сколько моих дел видно группе и сколько скрыто */
  share?: { selectOnly: boolean; visible: number; hidden: number };
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  /** Нет колбэка — название и категория не меняются (нет прав) */
  onRename?: () => void;
  onChangeCategory?: (category: GroupCategory) => void;
  onCopyCode?: () => void;
  onShareCode?: () => void;
  onOpenMember?: (id: ID) => void;
  /** Есть ли действия с участником; false — строка не нажимается */
  canOpenMember?: (id: ID) => boolean;
  onOpenList?: (key: SharedListKey) => void;
  onOpenShare?: () => void;
  onLeave?: () => void;
  /**
   * Название или категория изменены и не сохранены: снизу появляется ОТМЕНА / СОХРАНИТЬ.
   * Без изменений плашки нет (копирование кода, участники, списки и выход действуют сразу)
   */
  dirty?: boolean;
  onCancel?: () => void;
  onSave?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

const ROLE_LABEL: Record<GroupRole, string> = { owner: 'Создатель', admin: 'Админ', member: 'Участник' };

const LIST_LABEL: Record<SharedListKey, string> = { tasks: 'Дела', wishes: 'Хочу', watch: 'Смотреть', ideas: 'Заметки' };

const LIST_ICON = { tasks: 'calendar', wishes: 'gift', watch: 'play', ideas: 'note' } as const;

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

/* ---------- Категория: пять кнопок 32px, соседние рамки накладываются ---------- */

type CategoryProps = { value: GroupCategory; onChange?: (category: GroupCategory) => void };

const CategoryPicker = memo(function CategoryPicker({ value, onChange }: CategoryProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={styles.categories}>
      {CATEGORIES.map((key, i) => {
        const on = key === value;
        return (
          <View key={key} style={styles.categoryCell}>
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={CATEGORY_SHORT[key]}
              accessibilityState={{ selected: on, disabled: !onChange }}
              disabled={!onChange}
              onPress={onChange ? () => onChange(key) : undefined}
              style={[
                styles.category,
                i > 0 && styles.categoryOverlap,
                { borderColor: c.hair, backgroundColor: on ? c.text : c.panel },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[on ? styles.categoryTextActive : styles.categoryText, { color: on ? c.bg : c.text }]}
              >
                {CATEGORY_SHORT[key]}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
});

/* ---------- Код приглашения ---------- */

type InviteProps = { code: string; onCopy?: () => void; onShare?: () => void };

const InviteCode = memo(function InviteCode({ code, onCopy, onShare }: InviteProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const chars = code.split('');
  const width = gridColumn(chars.length);
  return (
    <SectionBox title="Код приглашения" count={String(chars.length)}>
      <View accessible accessibilityLabel={`Код приглашения ${chars.join(' ')}`} style={[styles.code, { backgroundColor: c.panel }]}>
        {chars.map((ch, i) => (
          <View key={i} style={[styles.codeCell, { width }, i > 0 && { borderLeftWidth: S.hairline, borderLeftColor: c.hair }]}>
            <Text style={[styles.codeChar, { color: c.text }]}>{ch}</Text>
          </View>
        ))}
      </View>
      <View style={[styles.codeActions, { borderTopColor: c.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Копировать код"
          onPress={onCopy}
          style={[styles.codeAction, { backgroundColor: c.panel }]}
        >
          <CopyIcon size={13} color={c.text} />
          <Text style={[styles.codeActionText, { color: c.text }]}>Копировать</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Поделиться кодом"
          onPress={onShare}
          style={[styles.codeAction, styles.codeShare, { backgroundColor: c.text, borderLeftColor: c.border }]}
        >
          <ShareIcon size={13} color={c.bg} />
          <Text style={[styles.codeActionText, { color: c.bg }]}>Поделиться</Text>
        </Pressable>
      </View>
    </SectionBox>
  );
});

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
    onChangeCategory,
    onCopyCode,
    onShareCode,
    onOpenMember,
    canOpenMember,
    onOpenList,
    onOpenShare,
    onLeave,
    dirty = false,
    onCancel,
    onSave,
  } = props;
  const { c } = useTheme();
  const pal = useAccountPalette();
  const [editing, setEditing] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const meta = [
    `${members.length} ${plural(members.length, 'человек', 'человека', 'человек')}`,
    ROLE_LABEL[myRole],
    // Без права менять категорию она остаётся видна текстом
    ...(onChangeCategory ? [] : [CATEGORY_SHORT[category]]),
  ].join(' · ');

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.topBarTop, paddingBottom: dirty ? 24 : insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader title="Группа" onBack={onBack} right={onRename || onChangeCategory ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: editing }}
            accessibilityLabel="Изменить группу" onPress={() => setEditing(v => !v)} style={styles.edit}>
            {editing ? <Icon name="close" size={18} color={c.text} /> : <EditIcon size={18} color={c.text} />}
          </Pressable>
        ) : undefined} />

        <View style={styles.hero}>
          <View style={[styles.heroIcon, { backgroundColor: c.accentSoft, borderColor: c.accentSoft }]}>
            <Icon name="people" size={26} color={c.accent} />
          </View>
          <View style={styles.heroBody}>
            <Text numberOfLines={2} style={[styles.heroName, { color: c.text }]}>{name}</Text>
            <Text style={[styles.heroMeta, { color: c.text }]}>{meta}</Text>
          </View>
        </View>

        {editing && onRename ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Редактировать имя группы"
            onPress={onRename}
            style={[styles.action, styles.rename, { backgroundColor: c.panel, borderColor: c.hair }]}
          >
            <Text style={[styles.actionText, { color: c.text }]}>Редактировать имя</Text>
          </Pressable>
        ) : null}

        {editing && onChangeCategory ? <CategoryPicker value={category} onChange={onChangeCategory} /> : null}

        <View style={styles.sections}>
          {inviteCode ? (<>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Пригласить по коду"
            accessibilityState={{ expanded: inviteOpen }}
            onPress={() => setInviteOpen((open) => !open)}
            style={[styles.action, { backgroundColor: c.accentSoft, borderColor: c.accentSoft, justifyContent: 'center' }]}
          >
            <Icon name="people" size={18} color={c.accent} />
            <Text style={[styles.actionText, { color: c.accent }]}>{inviteOpen ? 'Скрыть код' : 'Пригласить по коду'}</Text>
          </Pressable>
          {inviteOpen ? <InviteCode code={inviteCode} onCopy={onCopyCode} onShare={onShareCode} /> : null}
          </>) : null}

          {share ? (
            <SectionBox title="Видимость моих дел" count={`Видно ${share.visible} из ${share.visible + share.hidden}`}>
              <AccountRow
                label={share.selectOnly ? 'Только выбранные' : 'Все, кроме скрытых'}
                value={share.hidden ? `Скрыто · ${share.hidden}` : undefined}
                onPress={onOpenShare}
              />
            </SectionBox>
          ) : null}

          <SectionBox title="Общие списки" >
            <View style={[styles.lists, { backgroundColor: c.alt }]}>
              {lists.map((l) => (
                <Pressable
                  key={l.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${LIST_LABEL[l.key]}, ${listSummary(l).toLocaleLowerCase('ru-RU')}`}
                  accessibilityState={{ disabled: !onOpenList }}
                  disabled={!onOpenList}
                  onPress={onOpenList ? () => onOpenList(l.key) : undefined}
                  style={styles.list}
                >
                  <Icon name={LIST_ICON[l.key]} size={22} color={c.text} />
                  <Text numberOfLines={1} style={[styles.listLabel, { color: c.text }]}>{LIST_LABEL[l.key]}</Text>
                </Pressable>
              ))}
            </View>
          </SectionBox>

          <SectionBox title="Участники" count={String(members.length)}>
            {members.map((m) => (
              <MemberRow
                key={m.id}
                name={m.isMe ? `${m.name} (вы)` : m.name}
                nick={m.nick ? `@${m.nick}` : undefined}
                color={m.color}
                symbol={m.avatar || upper(m.name.slice(0, 1))}
                role={m.role === 'member' ? undefined : ROLE_LABEL[m.role]}
                onPress={onOpenMember && !m.isMe && (canOpenMember?.(m.id) ?? true) ? () => onOpenMember(m.id) : undefined}
              />
            ))}
          </SectionBox>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Покинуть группу"
            onPress={onLeave}
            style={[styles.leave, { borderColor: pal.danger }]}
          >
            <Text style={[accountText.wideAction, { color: pal.danger }]}>Покинуть группу</Text>
          </Pressable>
        </View>
      </ScrollView>
      {dirty ? <SaveBar canSave bottomInset={insets.bottom} onCancel={onCancel} onSave={onSave} /> : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },

  categories: { marginTop: px(12), flexDirection: 'row' },
  categoryCell: { width: gridColumn(CATEGORIES.length) },
  category: { height: hit(42), borderRadius: 8, borderWidth: S.hairline, alignItems: 'center', justifyContent: 'center' },
  /** Рамка ложится на рамку соседа слева, как margin-left: −1.5px в макете */
  categoryOverlap: { marginLeft: px(2) },
  categoryText: { fontFamily: fonts.sans500, fontSize: 11 },
  categoryTextActive: { fontFamily: fonts.sans500, fontSize: 11 },

  hero: { marginTop: px(12), flexDirection: 'row', alignItems: 'center', gap: px(12) },
  heroIcon: { width: 52, height: hit(52), borderRadius: 12, borderWidth: S.hairline, alignItems: 'center', justifyContent: 'center' },
  heroBody: { flex: 1, minWidth: 0, gap: px(3) },
  heroName: { fontFamily: fonts.sans500, fontSize: 20 },
  heroMeta: { fontFamily: fonts.sans500, fontSize: 13, opacity: 0.7 },

  action: {
    minHeight: hit(44),
    paddingHorizontal: px(12),
    borderRadius: 9,
    borderWidth: S.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: px(8),
  },
  rename: { marginTop: px(12) },
  actionText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14 },
  edit: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },

  sections: { marginTop: px(10), gap: px(10) },

  lists: { flexDirection: 'row', borderRadius: 9 },
  list: { flex: 1, minWidth: 0, minHeight: 66, paddingVertical: px(10), paddingHorizontal: px(2), alignItems: 'center', justifyContent: 'center', gap: px(5) },
  listLabel: { fontFamily: fonts.sans500, fontSize: 12 },

  code: { flexDirection: 'row' },
  codeCell: { height: hit(52), alignItems: 'center', justifyContent: 'center' },
  codeChar: { fontFamily: fonts.mono600, fontSize: 26 },
  codeActions: { flexDirection: 'row', borderTopWidth: S.border },
  codeAction: { width: '50%', height: hit(40), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: px(8) },
  codeShare: { borderLeftWidth: S.border },
  codeActionText: { fontFamily: fonts.sans500, fontSize: 13 },

  leave: { height: hit(44), borderRadius: 9, borderWidth: S.hairline, alignItems: 'center', justifyContent: 'center' },
}));
