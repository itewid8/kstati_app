/**
 * «Заметки»: вкладки людей, секция записей (заметки и темы) и под ней «Архив»; обе сворачиваются по шапке.
 */
import { personTile } from '@/ui/useTheme';
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ID, PersonColor } from '@/lib/types';
import { selectionHeader } from './selection';
import {
  BottomNav,
  Checkbox,
  SectionBox,
  SelectBar,
  type SelectAction,
  Tabs,
  TopBar,
  size as S,
  space,
  useTheme,
  type NavTab,
  type TabItem,
  type TopBarAction,
  useDesktop,
  Snowfall,
  WIN,
  WINTER,
} from '@/ui';
import { MenuRow } from '@/screens/account/components/AccountMenu';
import { NoteLine } from './components/NoteLine';
import { controlSize } from '@/ui/tokens';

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
  /** Выбираются заметки (true) или темы (false) */
  selectingNotes?: boolean;
  /** Выбрать все свои / очистить выбор */
  onSelectAll?: () => void;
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
  first?: boolean;
  /** Мой цвет: у заметок без темы своего нет */
  mine: PersonColor;
  /** Режим выбора: отмечена ли; undefined — выбора нет */
  selected?: boolean;
  onLongPress?: (id: ID) => void;
  onToggleSelect?: (id: ID) => void;
  onOpenTopic?: (id: ID) => void;
};

const TopicRow = memo(function TopicRow({ topic, first, mine, selected, onLongPress, onToggleSelect, onOpenTopic }: TopicRowProps) {
  const { person } = useTheme();
  const picking = selected !== undefined;
  const toggle = !topic.readOnly && onToggleSelect ? () => onToggleSelect(topic.id) : undefined;
  return (
    <NoteLine
      first={first}
      title={topic.title}
      owner={topic.owner?.name}
      meta={topic.last}
      strip={person(topic.ownerColor ?? mine)}
      checks={topic.standalone ? topic.count : topic.checks}
      value={topic.standalone ? topic.updated.toLocaleLowerCase('ru-RU') : topic.count.replace(/^0(?=\d)/, '')}
      selected={!picking ? undefined : toggle ? selected : null}
      onPress={picking ? toggle : onOpenTopic ? () => onOpenTopic(topic.rootId ?? topic.id) : undefined}
      onLongPress={!topic.readOnly && !picking && onLongPress ? () => onLongPress(topic.id) : undefined}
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
  const avatar = useMemo(() => personTile(me.color, theme), [me.color, theme]);
  const selecting = !!props.selected;
  // Без других авторов «Все» и «Я» показывают одно и то же
  const hasTabs = people.length > 1;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);
  /** Основной раздел свёрнут или пуст, открыт архив — кнопки и счётчик выбора в шапке архива */
  const selectInArchive = () => selecting && archiveOpen && archive.length > 0 && (!topicsOpen || !topics.length);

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
        lead={{ kind: 'group', label: props.groupLabel || 'Личное', onPress: props.onPickGroup }}
        actions={actions} snow="full" style={[styles.abs, { top: insets.top + S.topBarTop + WIN.bar }]} />
      {hasTabs ? <Tabs
        items={tabs}
        value={selectedPersonId}
        onChange={onSelectPerson}
        snow={WINTER ? 31 : undefined}
        style={[styles.abs, { top: insets.top + density.listTabs + WIN.tabs }]}
      /> : null}

      <View style={[styles.abs, { top: insets.top + (hasTabs ? density.listTop + WIN.content : density.listTabs + WIN.tabs), bottom: insets.bottom + density.bottom + WIN.bottom }]}>
        <SectionBox
          title="Записи"
          snow={WINTER ? 19 : undefined}
          count={String(selecting && !selectInArchive() ? picked.size : topics.length)}
          collapsed={!topicsOpen && topics.length > 0}
          onToggle={selecting || !topics.length ? undefined : toggleTopics}
          secondaryAction={!selecting && props.onNewTopic ? { label: '+ Тема', accessibilityLabel: 'Новая тема', onPress: props.onNewTopic } : undefined}
          {...(selecting && !selectInArchive() ? selectionHeader(props) : undefined)}
          scrollable
        >
          {!topics.length ? (
            <>
              <MenuRow first label="Написать заметку" arrow onPress={onNewNote} />
              {props.onNewTopic ? <MenuRow label="Создать тему" arrow onPress={props.onNewTopic} /> : null}
            </>
          ) : null}
          {topics.map((t, i) => (
            <TopicRow
              key={t.id}
              first={i === 0}
              mine={me.color}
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
          count={String(selectInArchive() ? picked.size : archiveCount)}
          collapsed={!archiveOpen}
          onToggle={selecting ? undefined : toggleArchive}
          {...(selectInArchive() ? selectionHeader(props) : undefined)}
          scrollable
          style={styles.archive}
        >
          {archive.map((a, i) => {
            const toggle = !a.readOnly && !props.selectingNotes && props.onToggleSelect
              ? () => props.onToggleSelect?.(a.id) : undefined;
            return (
              <NoteLine
                key={a.id}
                first={i === 0}
                muted
                title={a.title}
                value={a.month}
                selected={!selecting ? undefined : toggle ? picked.has(a.id) : null}
                onPress={selecting ? toggle : () => onOpenTopic?.(a.id)}
                onLongPress={!selecting && !a.readOnly && props.onLongPressTopic ? () => props.onLongPressTopic?.(a.id) : undefined}
                end={selecting || a.readOnly || !onToggleArchive ? undefined
                  : <Checkbox checked onPress={() => onToggleArchive(a.id, false)} accessibilityLabel={`Вернуть из архива: ${a.title}`} tapWidth={44} tapHeight={44} style={styles.restore} />}
              />
            );
          })}
        </SectionBox> : null}
      </View>

      {selecting ? (
        <SelectBar
          count={picked.size}
          onCancel={props.onCancelSelect}
          actions={props.selectActions ?? []}
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="ideas" onSelect={onNavigate} onRec={onRec} onAdd={onNewNote} addLabel="Новая заметка" trees={[24]} man style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  restore: { alignSelf: 'center' },
  /** Просвет между секциями; «Архив» идёт сразу под записями, как в макете */
  spacer: { flexShrink: 0, height: px(controlSize[20]) },
  /** «Архив» не выше ~5 строк, дальше прокрутка */
  archive: { flexShrink: 0, maxHeight: '45%' },
}));
