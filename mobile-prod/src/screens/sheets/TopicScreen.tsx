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
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { NoteBlock } from '@/lib/note';
import type { NoteCaret, NoteTool } from '@/lib/noteEdit';
import type { ID, PersonColor } from '@/lib/types';
import {
  BottomNav,
  Icon,
  LONG_PRESS_MS,
  ListMotion,
  RowMotion,
  SelectBar,
  type SelectAction,
  fonts,
  TopBar,
  size as S,
  space,
  type as T,
  useLift,
  useTheme,
  type LiftHandler,
  type LiftTarget,
  type NavTab,
  type TopBarAction,
  useDesktop,
  WIN,
} from '@/ui';
import { IconButton } from '@/ui/IconButton';
import { feedAvatar } from '@/ui/useTheme';
import { NOTE_TOOL, NoteLines, NoteTools, useNoteKeyboard, type NoteHandlers } from '../lists/components/NoteLines';
import { TitleField } from '../lists/components/TitleField';
import { SwipeDelete } from './components/SwipeDelete';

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
  /** Режим выбора: отмечена ли строка; undefined — выбора нет */
  selected?: boolean;
  onOpen?: (id: ID) => void;
  onHold?: (id: ID, lift: LiftTarget) => void;
};

const IdeaRow = memo(function IdeaRow(props: RowProps) {
  const styles = useStyles();
  const { idea, selected, onOpen, onHold } = props;
  const photos = idea.photos ?? [];
  const thumb = !idea.title.trim() && !idea.line.trim() ? photos[0] : undefined;
  const name = idea.title.trim() || !photos.length ? idea.title : 'Фото';
  const { c } = useTheme();
  const hold = useCallback<LiftHandler>((lift) => onHold?.(idea.id, lift), [onHold, idea.id]);
  const lift = useLift(onHold ? hold : undefined, 'row', () => <IdeaRow idea={idea} />);
  return (
    <Pressable
      ref={lift.ref}
      accessibilityRole={selected !== undefined ? 'checkbox' : 'button'}
      accessibilityState={selected !== undefined ? { checked: selected } : undefined}
      aria-checked={selected}
      accessibilityLabel={name}
      onPress={onOpen ? () => onOpen(idea.id) : undefined}
      onLongPress={lift.onLongPress}
      {...lift.menu}
      delayLongPress={LONG_PRESS_MS}
      disabled={!onOpen && !lift.onLongPress}
      style={[styles.row, selected !== undefined && styles.rowPick, { backgroundColor: selected ? c.accentSoft : c.bg, borderTopColor: selected ? 'transparent' : c.hair }]}
    >
      <View style={styles.rowText}>
        <View style={styles.rowLine}>
          <Text numberOfLines={1} style={[styles.noteTitle, { color: c.text }]}>
            {name}
          </Text>
          <View style={styles.dateSlot}>
            <Text style={[styles.noteDate, { color: c.muted }, selected !== undefined && styles.hidden]}>{idea.date}</Text>
          </View>
        </View>
        {idea.line || idea.checks || photos.length ? (
          <View style={styles.rowLine}>
            {thumb ? <Image source={{ uri: thumb }} resizeMode="cover" style={styles.thumb} /> : null}
            <Text numberOfLines={1} style={[styles.noteLine, { color: c.muted }]}>
              {idea.line}
            </Text>
            {photos.length ? <Text style={[styles.noteDate, { color: c.muted }]}>{`${photos.length} фото`}</Text> : null}
            {idea.checks ? (
              <View style={styles.checks}>
                <Icon name="check" size={13} strokeWidth={1.8} color={c.accent} />
                <Text style={[styles.checksText, { color: c.accent }]}>{idea.checks}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {selected !== undefined ? (
        <View style={[styles.selCircle, { borderColor: selected ? c.accent : c.muted }, selected && { backgroundColor: c.accent }]}>
          {selected ? <Icon name="check" size={13} color={c.bg} /> : null}
        </View>
      ) : null}
    </Pressable>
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
    if (onAdd && desktop) out.push({ key: 'add', icon: 'plus', accessibilityLabel: 'Новая заметка', onPress: onAdd });
    if (onMore) out.push({ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore });
    return out;
  }, [desktop, onAdd, onMore, props.onCopy]);

  // На телефоне — общая строка группы, поиска, уведомлений и профиля, под ней ссылка «Все темы»
  const theme = useTheme();
  const { me, hasNews, onOpenFeed, onOpenSettings } = props;
  const common = useMemo<TopBarAction[] | null>(() => {
    if (desktop || !me) return null;
    const avatar = feedAvatar(me.color, theme);
    return [
      { key: 'feed', icon: 'bell', accessibilityLabel: 'Лента', onPress: onOpenFeed, badge: hasNews },
      { key: 'me', letter: me.letter, fill: avatar.color, ink: avatar.ink, accessibilityLabel: 'Настройки', onPress: onOpenSettings },
    ];
  }, [desktop, me, hasNews, onOpenFeed, onOpenSettings, theme]);
  const drop = common ? 34 : 0;

  // Пустой текст темы при заметках внутри не занимает места: писать — «Далее» в названии
  const hideBody = !!body && ideas.length > 0 && body.active === null && body.blocks.every((b) => !b.text.trim());

  const bottom = typing ? overlap + KB_GAP + density.hit(NOTE_TOOL) + BAR_PAD : insets.bottom + density.bottom + WIN.bottom;

  return (
    <View ref={root} style={[styles.screen, { backgroundColor: c.bg }]}>
      {common ? (
        <>
          <TopBar lead={{ kind: 'group', label: props.groupLabel || 'Личное', onPress: props.onPickGroup }} actions={common}
            style={[styles.abs, { top: insets.top + 6 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Все темы" onPress={onBack} style={[styles.abs, styles.up, { top: insets.top + 50 }]}>
            <Icon name="back" size={18} color={c.accent} />
            <Text style={[styles.upText, { color: c.accent }]}>Все темы</Text>
          </Pressable>
        </>
      ) : (
        <TopBar lead={{ kind: 'back', label: 'Все темы', onBack }} actions={actions} style={[styles.abs, { top: insets.top + S.topBarTop }]} />
      )}
      <View style={[styles.abs, styles.title, common && styles.titleWithMore, { top: insets.top + density.titleTop + drop }]}>
        <TitleField
          value={title}
          onChange={props.onChangeTitle}
          autoFocus={props.focusTitle}
          onNext={body?.editable ? body.onStart : undefined}
          placeholder="Новая тема"
          maxLength={80}
          textStyle={styles.titleText}
        />
        {common && onMore ? (
          <View style={styles.more}><IconButton icon="dots" accessibilityLabel="Ещё" onPress={onMore} /></View>
        ) : null}
      </View>

      <Scroll
        style={[styles.scroll, { top: insets.top + density.tabsTop + drop, bottom, backgroundColor: c.bg }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {props.access ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Кто видит: ${props.access}`} disabled={!onShare} onPress={onShare} style={styles.access}>
            <Icon name={shared ? 'people' : 'lock'} size={16} color={onShare ? c.accent : c.muted} />
            <Text numberOfLines={1} style={[styles.accessText, { color: onShare ? c.accent : c.muted }]}>{props.access}</Text>
            {onShare ? <Icon name="chevronRight" size={14} color={c.accent} /> : null}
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
          <View style={[styles.box, { borderColor: c.hair }]}>
            <View style={[styles.header, { backgroundColor: c.bg }]}>
              <Text style={[T.section, styles.headTitle, { color: c.text }]}>Заметки</Text>
              <Text style={[styles.headCount, { color: c.muted }]}>{ideas.length}</Text>
              {(selecting ? props.onCancelSelect : props.onStartSelect) ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={{ top: 6, bottom: 6, left: 8, right: 4 }}
                  onPress={selecting ? props.onCancelSelect : props.onStartSelect}
                  style={styles.headAction}
                >
                  <Text style={[styles.headActionText, { color: c.accent }]}>{selecting ? 'Отмена' : 'Выбрать'}</Text>
                </Pressable>
              ) : null}
            </View>
            <ListMotion>
              {ideas.map((idea) => (
                <RowMotion key={idea.id}>
                  {/* Обёртка одна в обоих режимах: при выборе строки не пересоздаются */}
                  <SwipeDelete onDelete={!selecting && onDeleteIdea ? () => onDeleteIdea(idea.id) : undefined}>
                    <IdeaRow
                      idea={idea}
                      selected={selecting ? picked.has(idea.id) : undefined}
                      onOpen={selecting ? props.onToggleSelect : onOpenIdea}
                      onHold={selecting ? undefined : onHoldIdea}
                    />
                  </SwipeDelete>
                </RowMotion>
              ))}
            </ListMotion>
          </View>
        ) : null}
        {props.links && !typing ? <View style={styles.links}>{props.links}</View> : null}
      </Scroll>

      {typing && body ? (
        <>
          <View {...KEEP_FOCUS} style={[styles.bar, { height: overlap + KB_GAP + density.hit(NOTE_TOOL) + BAR_PAD + S.hairline, backgroundColor: c.bg, borderTopColor: c.hair }]} />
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
        <BottomNav active="ideas" onSelect={onNavigate} onRec={onRec} onAdd={onAdd} addLabel="Новая заметка" style={[styles.abs, { bottom: insets.bottom + S.navBottom }]} />
      )}
    </View>
  );
});

/** Текст темы — сразу под названием; панель над клавиатурой: отступы 16 и 8 */

const BAR_PAD = 16;
const KB_GAP = 8;

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  links: { marginTop: px(12) },
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  up: { height: 44, alignSelf: 'flex-start', right: undefined, flexDirection: 'row', alignItems: 'center', gap: px(6), marginLeft: -5 },
  upText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  titleWithMore: { paddingRight: 44 },
  more: { position: 'absolute', right: -8, bottom: 0 },
  title: { height: px(S.titleHeight), justifyContent: 'flex-end' },
  titleText: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  box: { borderRadius: 9 },
  headTitle: { fontSize: 17, lineHeight: 22 },
  headAction: { marginLeft: 'auto', height: hit(44), justifyContent: 'center' },
  headActionText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  access: { alignSelf: 'flex-start', minHeight: hit(36), flexDirection: 'row', alignItems: 'center', gap: px(6) },
  accessText: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  // Место под две цифры: «Выбрать» не сдвигается, когда меняется счёт
  headCount: { marginLeft: px(7), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  scroll: { position: 'absolute', left: 0, right: 0 },
  content: { paddingHorizontal: px(space.side), paddingBottom: px(16), flexGrow: 1 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: S.hairline },
  header: {
    minHeight: hit(44),
    marginTop: px(8),
    flexDirection: 'row',
    alignItems: 'center',
  },
  // При выборе круг встаёт на место даты (она держит ширину): текст не сдвигается
  row: { borderTopWidth: S.hairline, paddingVertical: px(9), },
  dateSlot: { flexShrink: 0, minWidth: 20, alignItems: 'flex-end', justifyContent: 'center' },
  hidden: { opacity: 0 },
  rowPick: { flexDirection: 'row', alignItems: 'center', gap: px(8), marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 8 },
  selCircle: { flexShrink: 0, width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 40, height: 40, borderRadius: 6 },
  rowText: { flex: 1, minWidth: 0, gap: px(3) },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: px(8) },
  noteTitle: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 16, lineHeight: 21 },
  noteDate: { flexShrink: 0, fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  noteLine: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  checks: { flexDirection: 'row', alignItems: 'center', gap: px(4) },
  checksText: { fontFamily: fonts.mono400, fontSize: 13, lineHeight: 19 },
}));
