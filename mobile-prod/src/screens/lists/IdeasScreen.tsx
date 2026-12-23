/**
 * «Идеи» (C-Ideas): блокнот тем. Вкладки людей (ВСЕ / Я / КАРИНА), «Темы» прижаты к верху
 * (top 150), «Архив» — к низу (bottom 98); обе секции сворачиваются по шапке.
 * Строка темы: когда и последняя запись, число записей; у общей темы — значок «люди».
 */
import { feedAvatar } from '@/ui/useTheme';
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useRowHeight } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  Checkbox,
  Icon,
  LONG_PRESS_MS,
  Marquee,
  contextMenu,
  type IconName,
  SectionBox,
  SelectBar,
  type SelectAction,
  Tabs,
  ScreenTitle,
  TopBar,
  size as S,
  space,
  type as T,
  useTheme,
  type NavTab,
  type TabItem,
  type TopBarAction,
  useDesktop,
  Snowfall,
  WIN,
  WINTER,
} from '@/ui';
import { useStore } from '@/lib/store';

export type IdeasPerson = {
  id: ID;
  /** «Я», «КАРИНА» */
  label: string;
  color: PersonColor;
};

export type IdeaTopic = {
  /** Владелец чужой темы или группа своей общей — цветом перед последней записью */
  owner?: { name: string; color?: PersonColor };
  /** «2/5» — отмеченные пункты */
  checks?: string | null;
  standalone?: boolean;
  readOnly?: boolean;
  rootId?: ID;
  id: ID;
  title: string;
  /** «ВЧЕРА», «3 ДНЯ НАЗАД» */
  updated: string;
  /** Последняя запись */
  last: string;
  /** Записей в теме, уже отформатировано («12», «05») */
  count: string;
  /** Чья тема — полоса слева; null — «Без темы» (нейтральная полоса) */
  ownerColor: PersonColor | null;
  /** Тема открыта группе */
  shared: boolean;
};

export type ArchivedTopic = {
  readOnly?: boolean;
  id: ID;
  title: string;
  /** «СЕН» */
  month: string;
};

export type IdeasSection = 'topics' | 'archive';

/** Вкладка «ВСЕ» */
export const ALL_IDEAS = 'all';

export type IdeasScreenProps = {
  /** «БЛОКНОТ · 31 ЗАПИСЬ» */
  caption: string;
  me: { letter: string; color: PersonColor };
  /** Вкладки людей (без «ВСЕ» — она добавляется первой) */
  people: IdeasPerson[];
  selectedPersonId: ID;
  topics: IdeaTopic[];
  archive: ArchivedTopic[];
  topicsOpen: boolean;
  archiveOpen: boolean;
  /** Сколько тем в архиве всего (по умолчанию archive.length) */
  archiveCount?: number;
  hasNews?: boolean;
  insets?: { top: number; bottom: number };

  onSelectPerson?: (id: ID) => void;
  /** В архив (true) или вернуть из архива (false) */
  onToggleArchive?: (id: ID, archived: boolean) => void;
  onOpenTopic?: (id: ID) => void;
  /** Удержание темы — выбор нескольких (удалить разом) */
  onLongPressTopic?: (id: ID) => void;
  /** Выбор тем: выбранные id; null — выбора нет */
  selected?: readonly ID[] | null;
  onToggleSelect?: (id: ID) => void;
  onCancelSelect?: () => void;
  onDeleteSelected?: () => void;
  /** Действия панели выбора (свои у типа) */
  selectActions?: readonly SelectAction[];
  /** «ВЫБРАТЬ» в шапке тем — режим выбора без удержания */
  onStartSelect?: () => void;
  /** Выбрать все свои темы / снять выбор */
  selectingNotes?: boolean;
  onSelectAll?: () => void;
  /** Меню панели выбора: выбрать все / снять выбор */
  onSelectMore?: () => void;
  onNewTopic?: () => void;
  /** Все свои темы уже выбраны */
  allSelected?: boolean;
  onArchiveSelected?: () => void;
  onToggleSection?: (section: IdeasSection) => void;
  onNewNote?: () => void;
  onOpenNote?: (id: ID) => void;
  onHoldNote?: (id: ID) => void;
  groupLabel?: string;
  onPickGroup?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

type TopicRowProps = {
  topic: IdeaTopic;
  /** Режим выбора: отмечена ли; undefined — выбора нет */
  selected?: boolean;
  onLongPress?: (id: ID) => void;
  onToggleSelect?: (id: ID) => void;
  onOpenTopic?: (id: ID) => void;
};

/** Системная дата без капса: «СЕГОДНЯ» → «Сегодня», «3 ДНЯ НАЗАД» → «3 дня назад» */
const formatUpdated = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

type NoteRowProps = {
  title: string;
  meta?: string;
  owner?: { name: string; color?: PersonColor };
  checks?: string | null;
  /** Стрелка «открыть» справа; место остаётся и при выборе */
  arrow?: boolean;
  /** Время или число справа; при выборе на его месте кружок */
  value?: string;
  titleIcon?: IconName;
  titleIconLabel?: string;
  muted?: boolean;
  picking: boolean;
  /** Место архивного флажка — и в режиме выбора, чтобы значение не сдвигалось */
  checkPlace: boolean;
  checked?: boolean;
  hideCheck?: boolean;
  checkLabel: string;
  onToggle?: () => void;
  onPress?: () => void;
  onLongPress?: () => void;
};

/** Флажок архива — сосед нажимаемой строки, а не вложенная кнопка */
function NoteRow(p: NoteRowProps) {
  const styles = useStyles();
  const { c, person } = useTheme();
  const compact = useStore((s) => s.compactLists);
  const height = useRowHeight(compact ? S.row : S.row + 12);
  const circle = p.picking && !p.hideCheck;
  const on = circle && !!p.checked;
  const disabled = !p.onPress && !p.onLongPress;
  return (
    <View style={[styles.row, { height, borderTopColor: c.hair, backgroundColor: on ? c.accentSoft : c.bg }]}>
      <Pressable
        accessibilityRole={circle ? 'checkbox' : 'button'}
        accessibilityLabel={[p.title, p.titleIcon && p.titleIconLabel, p.meta, p.value].filter(Boolean).join(', ')}
        accessibilityState={circle ? { checked: on, disabled } : { disabled }}
        aria-checked={circle ? on : undefined}
        disabled={disabled}
        onPress={p.onPress}
        onLongPress={p.onLongPress}
        {...contextMenu(p.onLongPress)}
        delayLongPress={LONG_PRESS_MS}
        style={styles.rowMain}
      >
        <View style={styles.rowText}>
          <View style={styles.titleLine}>
            <Marquee style={[T.rowTitle, styles.rowTitle, { color: p.muted ? c.muted : c.text }]}>{p.title}</Marquee>
            {p.titleIcon ? <Icon name={p.titleIcon} size={11} color={c.muted} /> : null}
          </View>
          {p.owner || p.meta || p.checks ? (
            <View style={styles.metaLine}>
              {p.owner ? <Text numberOfLines={1} style={[T.secondary, styles.owner, { color: p.owner.color ? person(p.owner.color) : c.accent }]}>{p.owner.name}</Text> : null}
              {p.meta ? <Text numberOfLines={1} style={[T.secondary, styles.meta, { color: c.muted }]}>{p.owner ? `· ${p.meta}` : p.meta}</Text> : null}
              {p.checks ? (
                <>
                  <View style={styles.fixed}><Icon name="check" size={13} strokeWidth={2.2} color={c.accent} /></View>
                  <Text style={[T.secondary, styles.fixed, { color: c.accent }]}>{p.checks}</Text>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
        <View style={styles.valueSlot}>
          {circle ? (
            <View style={[styles.circle, { borderColor: c.accent }, on && { backgroundColor: c.accent }]}>
              {on ? <Text maxFontSizeMultiplier={1} style={[styles.tick, { color: c.bg }]}>✓</Text> : null}
            </View>
          ) : p.value ? (
            <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }, p.checkPlace && styles.beforeCheck]}>{p.value}</Text>
          ) : null}
        </View>
        {p.arrow && !circle ? <View style={styles.arrow}><Icon name="chevronRight" size={16} color={c.muted} /></View> : null}
      </Pressable>
      {!p.picking && !p.hideCheck ? (
        <View style={styles.check}>
          <Checkbox checked={!!p.checked} onPress={p.onToggle} accessibilityLabel={`${p.checkLabel}: ${p.title}`} />
        </View>
      ) : null}
    </View>
  );
}

const TopicRow = memo(function TopicRow({ topic, selected, onLongPress, onToggleSelect, onOpenTopic }: TopicRowProps) {
  const picking = selected !== undefined;
  const toggle = !topic.readOnly && onToggleSelect ? () => onToggleSelect(topic.id) : undefined;
  return (
    <NoteRow
      title={topic.title}
      meta={topic.last}
      owner={topic.owner}
      checks={topic.standalone ? topic.count : topic.checks}
      arrow
      picking={picking}
      checkPlace={false}
      checked={selected}
      hideCheck={!picking || !toggle}
      checkLabel="Выбрать"
      onToggle={toggle}
      onPress={picking ? toggle : onOpenTopic ? () => onOpenTopic(topic.rootId ?? topic.id) : undefined}
      onLongPress={!topic.readOnly && !picking && onLongPress ? () => onLongPress(topic.id) : undefined}
      value={topic.standalone ? formatUpdated(topic.updated) : topic.count.replace(/^0(?=\d)/, '')}
    />
  );
});

export const IdeasScreen = memo(function IdeasScreen(props: IdeasScreenProps) {
  const styles = useStyles();
  const {
    me,
    people,
    selectedPersonId,
    topics,
    archive,
    topicsOpen,
    archiveOpen,
    archiveCount = archive.length,
    hasNews,
    insets = NO_INSETS,
    onSelectPerson,
    onToggleArchive,
    onOpenTopic,
    onToggleSection,
    onNewNote,
    onOpenFeed,
    onOpenSettings,
    onNavigate,
    onRec,
  } = props;
  const theme = useTheme();
  const { c, person } = theme;
  const avatar = useMemo(() => feedAvatar(me.color, theme), [me.color, theme]);
  const selecting = !!props.selected;
  // Без других авторов «Все» и «Я» показывают одно и то же
  const hasTabs = people.length > 1;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);

  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
  const density = useDensity();
  const desktop = useDesktop();
  // Компактный заголовок ниже на 12 — на столько же подняты вкладки и список
  const lift = density.px(12);
  const actions = useMemo<TopBarAction[]>(
    () => [
      ...(desktop ? ([{ key: 'add', icon: 'plus', accessibilityLabel: 'Новая заметка', onPress: onNewNote }] satisfies TopBarAction[]) : []),
      { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
      {
        key: 'me',
        letter: me.letter,
        fill: avatar.color,
        ink: avatar.ink,
        accessibilityLabel: 'Настройки',
        onPress: onOpenSettings,
      },
    ],
    [desktop, onNewNote, onOpenFeed, onOpenSettings, hasNews, me.letter, avatar],
  );

  const tabs = useMemo<TabItem<ID>[]>(
    () => [{ key: ALL_IDEAS, label: 'Все' }, ...people.map((p) => ({ key: p.id, label: p.label, dot: person(p.color) }))],
    [people, person],
  );

  const toggleTopics = useCallback(() => onToggleSection?.('topics'), [onToggleSection]);
  const toggleArchive = useCallback(() => onToggleSection?.('archive'), [onToggleSection]);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      {WINTER ? <Snowfall /> : null}
      <TopBar
        lead={desktop?{ kind: 'title', text: 'Заметки' }:{ kind: 'group',label: props.groupLabel || 'Личное',onPress:props.onPickGroup }}
        actions={actions} snow="buttons" style={[styles.abs, { top: insets.top + S.topBarTop + WIN.bar }]} />
      {!desktop && <ScreenTitle compact title="Заметки" style={[styles.abs, { top: insets.top + density.titleTop + WIN.head }]} />}
      {hasTabs ? <Tabs
        items={tabs}
        value={selectedPersonId}
        onChange={onSelectPerson}
        style={[styles.abs, { top: insets.top + (desktop?S.tabsTopCompact+WIN.tabsCompact:density.tabsTop+WIN.tabs-lift) }]}
      /> : null}

      <View style={[styles.abs, { top: insets.top + (hasTabs
        ? (desktop ? S.contentTopCompact + WIN.contentCompact : density.contentTop + WIN.content - lift)
        : (desktop ? S.tabsTopCompact + WIN.tabsCompact : density.tabsTop + WIN.tabs - lift)), bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        <SectionBox
          title="Записи"
          count={String(topics.length)}
          collapsed={!topicsOpen && topics.length > 0}
          onToggle={selecting || !topics.length ? undefined : toggleTopics}
          reserveToggle={selecting}
          secondaryAction={props.onNewTopic ? { label: '+ Тема', accessibilityLabel: 'Новая тема', onPress: props.onNewTopic, hidden: selecting } : undefined}
          action={selecting
            ? { label: 'Отмена', onPress: props.onCancelSelect ?? (() => {}) }
            : props.onStartSelect && ((topicsOpen && topics.some(t => !t.readOnly)) || (archiveOpen && archive.some(a => !a.readOnly))) ? { label: 'Выбрать', onPress: props.onStartSelect } : undefined}
          scrollable
        >
          {!topics.length ? (
            <View style={styles.empty}>
              <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center' }}>Пока нет заметок</Text>
              {!selecting && [
                { label: 'Написать заметку', onPress: onNewNote },
                { label: 'Создать тему', onPress: props.onNewTopic },
              ].map((b) => (
                <Pressable key={b.label} accessibilityRole="button" accessibilityLabel={b.label} onPress={b.onPress} style={[styles.emptyButton, { borderColor: c.border, backgroundColor: c.panel }]}>
                  <Text style={{ color: c.accent, fontSize: 16 }}>{b.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {topics.map((t) => (
            <TopicRow
              key={t.id}
              topic={t}
              selected={selecting ? picked.has(t.id) : undefined}
              onToggleSelect={props.selectingNotes === undefined || !!t.standalone === props.selectingNotes ? props.onToggleSelect : undefined}
              onLongPress={t.standalone ? props.onHoldNote : props.onLongPressTopic}
              onOpenTopic={t.standalone || t.rootId ? props.onOpenNote : onOpenTopic}
            />
          ))}
        </SectionBox>
        <View style={styles.spacer} />
        {archive.length ? <SectionBox
          title="Архив"
          variant="muted"
          count={String(archiveCount)}
          collapsed={!archiveOpen}
          onToggle={toggleArchive}
          scrollable
          style={styles.archive}
        >
          {archive.map((a) => {
            const toggle = !a.readOnly && !props.selectingNotes && props.onToggleSelect
              ? () => props.onToggleSelect?.(a.id) : undefined;
            return (
              <NoteRow
                muted
                picking={selecting}
                checkPlace={!a.readOnly}
                key={a.id}
                title={a.title}
                value={a.month}
                checked={!selecting || picked.has(a.id)}
                hideCheck={a.readOnly || (selecting && !toggle)}
                checkLabel={selecting ? 'Выбрать' : 'Вернуть из архива'}
                onPress={selecting ? toggle : () => onOpenTopic?.(a.id)}
                onToggle={selecting ? toggle : !a.readOnly && onToggleArchive ? () => onToggleArchive(a.id, false) : undefined}
              />
            );
          })}
        </SectionBox> : null}
      </View>

      {selecting ? (
        <SelectBar
          count={picked.size}
          onMore={props.onSelectMore}
          onCancel={props.onCancelSelect}
          actions={props.selectActions ?? []}
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="ideas" onSelect={onNavigate} onRec={onRec} onAdd={onNewNote} addLabel="Новая заметка" style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  row: { borderTopWidth: StyleSheet.hairlineWidth },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(8), paddingRight: 0 },
  rowText: { flex: 1, minWidth: 0 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: px(6) },
  rowTitle: { flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  owner: { flexShrink: 0, maxWidth: '70%' },
  meta: { flexShrink: 1, minWidth: 0 },
  arrow: { width: 18, alignItems: 'flex-end' },
  valueSlot: { flexShrink: 0, alignItems: 'flex-end' },
  /** Вся зона нажатия флажка и зазор */
  beforeCheck: { marginRight: hit(S.checkTap) + px(4) },
  check: { position: 'absolute', right: px(8), top: 0, bottom: 0, justifyContent: 'center' },
  /** Центр круга совпадает с центром флажка */
  circle: { marginRight: (hit(S.checkTap) - 22) / 2, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 17 },
  empty: { padding: px(20), gap: px(12) },
  emptyButton: { minHeight: 44, borderWidth: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Зимой между секциями лежит снег */
  spacer: { flexGrow: 1, flexShrink: 0, minHeight: 12 },
  /** «Архив» не выше ~5 строк, дальше прокрутка */
  archive: { flexShrink: 0, maxHeight: '45%' },
}));
