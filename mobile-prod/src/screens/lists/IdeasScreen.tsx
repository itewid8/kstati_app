/**
 * «Идеи» (C-Ideas): блокнот тем. Вкладки людей (ВСЕ / Я / КАРИНА), «Темы» прижаты к верху
 * (top 150), «Архив» — к низу (bottom 98); обе секции сворачиваются по шапке.
 * Строка темы: когда и последняя запись, число записей; у общей темы — значок «люди».
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  DoneRow,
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
import { AccessoryListRow } from './components/AccessoryListRow';

export type IdeasPerson = {
  id: ID;
  /** «Я», «КАРИНА» */
  label: string;
  color: PersonColor;
};

export type IdeaTopic = {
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
  /** Все свои темы уже выбраны */
  allSelected?: boolean;
  onArchiveSelected?: () => void;
  onToggleSection?: (section: IdeasSection) => void;
  onNewNote?: () => void;
  onOpenNote?: (id: ID) => void;
  onHoldNote?: (id: ID) => void;
  onMore?: () => void;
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
  onToggleArchive?: (id: ID, archived: boolean) => void;
  onOpenTopic?: (id: ID) => void;
};

/** Системная дата без капса: «СЕГОДНЯ» → «Сегодня», «3 ДНЯ НАЗАД» → «3 дня назад» */
const formatUpdated = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

const TopicRow = memo(function TopicRow({ topic, selected, onLongPress, onToggleSelect, onToggleArchive, onOpenTopic }: TopicRowProps) {
  const { c, person } = useTheme();
  const picking = selected !== undefined;
  const toggle = !topic.readOnly && onToggleSelect ? () => onToggleSelect(topic.id) : undefined;
  const archive = !topic.readOnly && !topic.standalone && !!onToggleArchive && !!topic.ownerColor;
  const meta = [formatUpdated(topic.updated), topic.last].filter(Boolean).join(' · ');
  return (
    <AccessoryListRow
      title={topic.title}
      meta={meta}
      strip={topic.ownerColor ? person(topic.ownerColor) : c.hairStrong}
      titleIcon={topic.shared ? 'people' : topic.standalone ? undefined : 'folder'}
      titleIconLabel={topic.shared ? 'Общая тема' : 'Тема'}
      checked={selected}
      hideCheck={picking ? !toggle : !archive}
      checkLabel={picking ? 'Выбрать' : 'В архив'}
      onToggle={picking ? toggle : archive ? () => onToggleArchive?.(topic.id, true) : undefined}
      onPress={picking ? toggle : onOpenTopic ? () => onOpenTopic(topic.rootId ?? topic.id) : undefined}
      onLongPress={!topic.readOnly && !picking && onLongPress ? () => onLongPress(topic.id) : undefined}
      right={topic.count ? <Text style={[T.rowValue, { color: c.text }]}>{topic.count.replace(/^0(?=\d)/, '')}</Text> : null}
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
  const { c, person, personInk } = useTheme();
  const selecting = !!props.selected;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);

  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
  const density = useDensity();
  const desktop = useDesktop();
  const actions = useMemo<TopBarAction[]>(
    () => [
      ...(desktop ? ([{ key: 'add', icon: 'plus', accessibilityLabel: 'Новая заметка', onPress: onNewNote }] satisfies TopBarAction[]) : []),
      { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
      {
        key: 'me',
        letter: me.letter,
        fill: person(me.color),
        ink: personInk(me.color),
        accessibilityLabel: 'Настройки',
        onPress: onOpenSettings,
      },
    ],
    [desktop, onNewNote, onOpenFeed, onOpenSettings, hasNews, me.letter, me.color, person, personInk],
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
      {!desktop && <ScreenTitle title="Заметки" style={[styles.abs, { top: insets.top + density.titleTop + WIN.head }]} />}
      <Tabs
        items={tabs}
        value={selectedPersonId}
        onChange={onSelectPerson}
        style={[styles.abs, { top: insets.top + (desktop?S.tabsTopCompact+WIN.tabsCompact:density.tabsTop+WIN.tabs) }]}
      />

      <View style={[styles.abs, { top: insets.top + (desktop?S.contentTopCompact+WIN.contentCompact:density.contentTop+WIN.content), bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        <SectionBox
          title="Записи"
          count={String(topics.length)}
          collapsed={!topicsOpen}
          onToggle={selecting ? undefined : toggleTopics}
          reserveToggle={selecting}
          secondaryAction={props.onMore ? { label: '•••', accessibilityLabel: 'Меню заметок', onPress: props.onMore, hidden: selecting } : undefined}
          action={selecting
            ? { label: `Отмена · ${picked.size}`, onPress: props.onCancelSelect ?? (() => {}) }
            : props.onStartSelect && ((topicsOpen && topics.some(t => !t.readOnly)) || (archiveOpen && archive.some(a => !a.readOnly))) ? { label: 'Выбрать', onPress: props.onStartSelect } : undefined}
          scrollable
        >
          {!topics.length ? <Text style={{ color: c.muted, fontSize: 14, paddingVertical: 20, textAlign: 'center' }}>Пока нет заметок</Text> : null}
          {topics.map((t) => (
            <TopicRow
              key={t.id}
              topic={t}
              selected={selecting ? picked.has(t.id) : undefined}
              onToggleSelect={props.selectingNotes === undefined || !!t.standalone === props.selectingNotes ? props.onToggleSelect : undefined}
              onLongPress={t.standalone ? props.onHoldNote : props.onLongPressTopic}
              onToggleArchive={onToggleArchive}
              onOpenTopic={t.standalone || t.rootId ? props.onOpenNote : onOpenTopic}
            />
          ))}
        </SectionBox>
        <View style={styles.spacer} />
        <SectionBox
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
              <DoneRow
                key={a.id}
                title={a.title}
                meta={a.month}
                checked={!selecting || picked.has(a.id)}
                hideCheck={a.readOnly || (selecting && !toggle)}
                checkLabel={selecting ? 'Выбрать' : 'Вернуть из архива'}
                onPress={selecting ? toggle : () => onOpenTopic?.(a.id)}
                onToggle={selecting ? toggle : !a.readOnly && onToggleArchive ? () => onToggleArchive(a.id, false) : undefined}
              />
            );
          })}
        </SectionBox>
      </View>

      {selecting ? (
        <SelectBar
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

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  /** Зимой между секциями лежит снег */
  spacer: { flexGrow: 1, flexShrink: 0, minHeight: 12 },
  /** «Архив» не выше ~5 строк, дальше прокрутка */
  archive: { flexShrink: 0, maxHeight: '45%' },
}));
