/**
 * «Заметки»: общая шапка, фильтр по авторам и навигация для обоих видов папок.
 */
import { personTile } from '@/ui/useTheme';
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, type ReactNode, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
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

export const IdeasScreen = memo(function IdeasScreen(props: IdeasScreenProps & { children?: ReactNode }) {
  const styles = useStyles();
  const {
    me,
    people,
    selectedPersonId,
    hasNews,
    insets = NO_INSETS,
    onSelectPerson,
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
        {props.children}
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
}));
