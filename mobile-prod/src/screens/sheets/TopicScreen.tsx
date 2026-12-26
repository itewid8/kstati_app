/**
 * Тема заметок (C-Topic). Тема — сама заметка: назад «Все темы», кнопки «открыть группам» / «+» (заметка внутри) / «⋯»,
 * название (своё правится прямо в заголовке), текст темы строками заметки (components/NoteLines — писать можно сразу,
 * ткнув в любое место), ниже — «ЗАМЕТКИ» внутри темы (новые сверху): название и дата, ниже отрывок и счёт чек-листа.
 * Пока открыта клавиатура, вместо нижней навигации — панель заметки с ГОТОВО.
 * Нажатие на заметку — открыть (чужую — только читать), смахнуть влево — удалить свою.
 * Удержание — быстрые действия над поднятой строкой. Прокрутка подменяется (PullScrollView — обновление потягиванием).
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { NoteBlock } from '@/lib/note';
import type { NoteCaret, NoteTool } from '@/lib/noteEdit';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  Icon,
  ListMotion,
  RowMotion,
  SectionBox,
  SelectBar,
  type SelectAction,
  fonts,
  TopBar,
  size as S,
  space,
  type as T,
  useTheme,
  type LiftHandler,
  type LiftTarget,
  type NavTab,
  type TopBarAction,
  useDesktop,
  WIN,
} from '@/ui';
import { NoteLine } from '../lists/components/NoteLine';
import { NOTE_TOOL, NoteLines, NoteTools, useNoteKeyboard, type NoteHandlers } from '../lists/components/NoteLines';
import { TitleField } from '../lists/components/TitleField';
import { SwipeDelete } from './components/SwipeDelete';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type TopicIdea = {
  id: ID;
  /** Первая строка заметки */
  title: string;
  /** Вторая строка; пусто — строки нет */
  line: string;
  /** Чек-лист: «2/4»; null — его нет */
  checks: string | null;
  /** «28 СЕН» */
  date: string;
  /** Адреса фото заметки; нет — фото не показываются */
  photos?: readonly string[];
};

export type TopicScreenProps = {
  /** «ТЕМА · КАРИНА», «БЕЗ ТЕМЫ», «ТЕМЫ НЕТ»; на экране не показывается — слева сверху «Все темы» */
  caption: string;
  title: string;
  /** Своя тема: название правится в заголовке */
  onChangeTitle?: (title: string) => void;
  /** Новая тема — курсор сразу в названии */
  focusTitle?: boolean;
  /** Текст самой темы; нет — «Без темы» (только заметки) */
  body?: NoteHandlers & {
    blocks: readonly NoteBlock[];
    editable: boolean;
    active: number | null;
    caret?: (NoteCaret & { nonce: number }) | null;
    onTool?: (tool: NoteTool) => void;
    /** Перейти к тексту (клавиша «Далее» в названии) */
    onStart?: () => void;
  };
  /** Цвет владельца; на экране не показывается */
  color: PersonColor | null;
  ideas: readonly TopicIdea[];
  /** Тема открыта группам; null — кнопки нет (чужая тема или «Без темы») */
  shared: boolean | null;
  /** «Только я» или группы, которым открыта тема; нет — строки нет */
  access?: string;
  insets?: { top: number; bottom: number };
  /** Прокрутка списка (по умолчанию ScrollView) */
  Scroll?: ComponentType<ScrollViewProps>;

  onBack?: () => void;
  onShare?: () => void;
  onAdd?: () => void;
  onMore?: () => void;
  /** ГОТОВО на панели над клавиатурой — сохранить (правки темы сохраняются только так); нет — просто убрать клавиатуру */
  onDone?: () => void;
  /** Блок «Связи» (у сохранённой темы) — под заметками */
  links?: ReactNode;
  /** Скопировать тему целиком: название, текст и заметки внутри */
  onCopy?: () => void;
  /** Выбор заметок (удалить несколько): выбранные id; null — выбора нет */
  selected?: readonly ID[] | null;
  onToggleSelect?: (id: ID) => void;
  onCancelSelect?: () => void;
  onDeleteSelected?: () => void;
  /** Действия панели выбора (свои у типа) */
  selectActions?: readonly SelectAction[];
  /** «Выбрать» в шапке заметок; кнопки «все» на экране нет */
  onStartSelect?: () => void;
  onSelectAll?: () => void;
  /** «⋯» панели выбора */
  onSelectMore?: () => void;
  allSelected?: boolean;
  onOpenIdea?: (id: ID) => void;
  onHoldIdea?: (id: ID, lift: LiftTarget) => void;
  onDeleteIdea?: (id: ID) => void;
  groupLabel?: string;
  me?: { letter: string; color: PersonColor };
  hasNews?: boolean;
  onPickGroup?: () => void;
  onOpenFeed?: () => void;
  onOpenSettings?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRec?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
const WEB = Platform.OS === 'web';
/** Web: нажатие на панель не забирает фокус у строки */
const KEEP_FOCUS = WEB ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : undefined;
type WebPage = { document?: { activeElement?: { scrollIntoView?: (o: { block: string }) => void } | null } };

type RowProps = {
  idea: TopicIdea;
  first?: boolean;
  /** Цвет автора темы */
  strip?: string;
  /** Режим выбора: отмечена ли строка; undefined — выбора нет */
  selected?: boolean;
  onOpen?: (id: ID) => void;
  onHold?: (id: ID, lift: LiftTarget) => void;
};

const IdeaRow = memo(function IdeaRow(props: RowProps) {
  const { idea, first, strip, selected, onOpen, onHold } = props;
  const photos = idea.photos ?? [];
  const thumb = !idea.title.trim() && !idea.line.trim() ? photos[0] : undefined;
  const name = idea.title.trim() || !photos.length ? idea.title : 'Фото';
  const hold = useCallback<LiftHandler>((lift) => onHold?.(idea.id, lift), [onHold, idea.id]);
  return (
    <NoteLine first={first} strip={strip} title={name} meta={idea.line} checks={idea.checks} thumb={thumb} value={idea.date.toLocaleLowerCase('ru-RU')}
      photos={photos.length ? `${photos.length} фото` : undefined} selected={selected}
      onPress={onOpen ? () => onOpen(idea.id) : undefined} onLift={onHold ? hold : undefined} />
  );
});

export const TopicScreen = memo(function TopicScreen(props: TopicScreenProps) {
  const styles = useStyles();
  const {
    title,
    ideas,
    shared,
    body,
    insets = NO_INSETS,
    Scroll = ScrollView,
    onBack,
    onShare,
    onAdd,
    onMore,
    onOpenIdea,
    onHoldIdea,
    onDeleteIdea,
    onNavigate,
    onRec,
  } = props;
  const { c } = useTheme();
  const root = useRef<View>(null);
  const { overlap: covered, visible } = useNoteKeyboard(root);
  // Web без клавиатуры: панель у нижнего края, над безопасной зоной
  const overlap = WEB && !covered ? insets.bottom : covered;
  // Web: фокус в строках темы. Прячем с задержкой: при переходе между строками blur приходит раньше focus
  const [lineFocused, setLineFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  const bodyFocus = body?.onFocus;
  const onLineFocus = useCallback(
    (index: number) => {
      if (WEB) {
        clearTimeout(blurTimer.current);
        setLineFocused(true);
      }
      bodyFocus?.(index);
    },
    [bodyFocus],
  );
  const onLineBlur = useCallback(() => {
    if (!WEB) return;
    clearTimeout(blurTimer.current);
    blurTimer.current = setTimeout(() => setLineFocused(false), 0);
  }, []);
  const finish = () => {
    (props.onDone ?? Keyboard.dismiss)();
    clearTimeout(blurTimer.current);
    setLineFocused(false);
  };
  // Клавиатура открыта (правят текст или название) — снизу панель заметки вместо навигации.
  // На web — пока фокус в строках темы, даже если экранной клавиатуры нет
  const typing = (WEB ? lineFocused : visible) && !!body?.editable;
  // Web: панель и клавиатура сжали список — строка с курсором остаётся на виду
  useEffect(() => {
    if (WEB && typing) (globalThis as unknown as WebPage).document?.activeElement?.scrollIntoView?.({ block: 'nearest' });
  }, [typing, overlap]);

  const selecting = !!props.selected;
  const picked = useMemo(() => new Set(props.selected ?? []), [props.selected]);
  // «＋» на телефоне — в нижней навигации справа от REC; на компьютере нижней навигации нет, он остаётся в шапке
  const density = useDensity();
  const desktop = useDesktop();
  const actions = useMemo<TopBarAction[]>(() => {
    const out: TopBarAction[] = [];
    if (props.onCopy) out.push({ key: 'copy', icon: 'copy', accessibilityLabel: 'Скопировать', onPress: props.onCopy });
    if (onShare) out.push({ key: 'share', icon: 'share', accessibilityLabel: 'Поделиться', onPress: onShare });
    if (onAdd && desktop) out.push({ key: 'add', icon: 'plus', accessibilityLabel: 'Новая заметка', onPress: onAdd });
    if (onMore) out.push({ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore });
    return out;
  }, [desktop, onAdd, onMore, onShare, props.onCopy]);

  const { person } = useTheme();
  const strip = props.me ? person(props.me.color) : undefined;

  // Пустой текст темы при заметках внутри не занимает места: писать — «Далее» в названии
  const hideBody = !!body && ideas.length > 0 && body.active === null && body.blocks.every((b) => !b.text.trim());

  const bottom = typing ? overlap + KB_GAP + density.hit(NOTE_TOOL) + BAR_PAD : insets.bottom + density.bottom + WIN.bottom;

  return (
    <View ref={root} style={[styles.screen, { backgroundColor: c.bg }]}>
      <TopBar lead={{ kind: 'back', label: 'Тема', onBack }} actions={actions} iconSize={S.iconSmall} style={[styles.abs, { top: insets.top + S.innerTop }]} />
      <View style={[styles.abs, styles.title, { top: insets.top + TITLE_TOP }]}>
        <TitleField
          value={title}
          onChange={props.onChangeTitle}
          autoFocus={props.focusTitle}
          onNext={body?.editable ? body.onStart : undefined}
          placeholder="Новая тема"
          maxLength={80}
          textStyle={styles.titleText}
        />
      </View>

      <Scroll
        style={[styles.scroll, { top: insets.top + TITLE_TOP + density.px(40), bottom, backgroundColor: c.bg }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {props.access ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Кто видит: ${props.access}`} disabled={!onShare} onPress={onShare} style={[styles.access, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Icon name={shared ? 'people' : 'lock'} size={12} color={c.text} strokeWidth={2.4} />
            <Text numberOfLines={1} style={[T.sectionTitle, styles.accessText, { color: c.text }]}>{props.access}</Text>
          </Pressable>
        ) : null}
        {body && !hideBody ? (
          <NoteLines
            blocks={body.blocks}
            editable={body.editable}
            caret={body.caret}
            fill={{ minHeight: ideas.length ? 8 : 160, grow: !ideas.length }}
            onChangeText={body.onChangeText}
            onBackspace={body.onBackspace}
            onToggleCheck={body.onToggleCheck}
            onFocus={onLineFocus}
            onBlur={onLineBlur}
          />
        ) : null}
        {ideas.length ? (
          <SectionBox
            title="Заметки"
            count={selecting ? `${picked.size}/${ideas.length}` : String(ideas.length)}
            action={selecting
              ? props.onSelectAll && !props.allSelected ? { label: 'Все', accessibilityLabel: 'Выбрать все', onPress: props.onSelectAll } : undefined
              : props.onStartSelect ? { label: 'Выбрать', onPress: props.onStartSelect } : undefined}
            secondaryAction={selecting && props.onCancelSelect ? { label: 'Отмена', onPress: props.onCancelSelect } : undefined}
            style={styles.notes}
          >
            <ListMotion>
              {ideas.map((idea, i) => (
                <RowMotion key={idea.id}>
                  {/* Обёртка одна в обоих режимах: при выборе строки не пересоздаются */}
                  <SwipeDelete onDelete={!selecting && onDeleteIdea ? () => onDeleteIdea(idea.id) : undefined}>
                    <IdeaRow
                      idea={idea}
                      first={i === 0}
                      strip={strip}
                      selected={selecting ? picked.has(idea.id) : undefined}
                      onOpen={selecting ? props.onToggleSelect : onOpenIdea}
                      onHold={selecting ? undefined : onHoldIdea}
                    />
                  </SwipeDelete>
                </RowMotion>
              ))}
            </ListMotion>
          </SectionBox>
        ) : null}
        {props.links && !typing ? <View style={styles.links}>{props.links}</View> : null}
      </Scroll>

      {typing && body ? (
        <>
          <View {...KEEP_FOCUS} style={[styles.bar, { height: overlap + KB_GAP + density.hit(NOTE_TOOL) + BAR_PAD + S.hairline, backgroundColor: c.bg, borderTopColor: c.border }]} />
          <View {...KEEP_FOCUS} style={[styles.abs, { bottom: overlap + KB_GAP }]}>
            <NoteTools current={body.active !== null ? body.blocks[body.active] : undefined} onTool={body.onTool} onDone={WEB ? finish : (props.onDone ?? Keyboard.dismiss)} />
          </View>
        </>
      ) : selecting ? (
        <SelectBar
          onCancel={props.onCancelSelect}
          count={picked.size}
          onMore={props.onSelectMore}
          actions={props.selectActions ?? []}
          style={[styles.abs, { bottom: insets.bottom + S.navBottom }]}
        />
      ) : (
        <BottomNav active="ideas" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Новая заметка" man style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

/** Текст темы — сразу под названием; панель над клавиатурой: отступы 16 и 8 */

/** Верх названия без safe area */
const TITLE_TOP = 70;
const BAR_PAD = 16;
const KB_GAP = 8;

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  links: { marginTop: px(spacing[12]) },
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  title: { height: px(controlSize[40]), justifyContent: 'center' },
  titleText: { fontFamily: fonts.sans700, fontSize: 34, lineHeight: 40, letterSpacing: -1.7 },
  access: { alignSelf: 'flex-start', height: hit(controlSize[26]), marginBottom: px(spacing[12]), paddingHorizontal: px(spacing[8]), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  accessText: { flexShrink: 1 },
  notes: { marginTop: px(spacing[12]) },
  scroll: { position: 'absolute', left: 0, right: 0 },
  content: { paddingTop: px(spacing[10]), paddingHorizontal: px(space.side), paddingBottom: px(spacing[16]), flexGrow: 1 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: S.border },
}));
