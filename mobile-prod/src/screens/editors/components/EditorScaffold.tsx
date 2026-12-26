/**
 * Каркас окна редактирования дела/плана (C-Edit*):
 *  - сверху тип записи и группа (top 8); с kindSwitch — «Назад», кнопка типа, имя группы и «Ещё»;
 *  - заголовок 24/28 с полосой цветов участников слева и линией снизу (top 58). С onChangeTitle это поле ввода того же
 *    вида: тап ставит курсор, пустое — «—» бледным; длинное название в несколько строк сдвигает поля вниз;
 *  - поля с top 108, прокручиваются (ScrollView из gesture-handler — колесо времени забирает вертикаль у прокрутки);
 *    поле в фокусе не прячется под клавиатурой (useEditorKeyboard);
 *  - снизу плашка 76px над линией и кнопки «Удалить» / «Сохранить» (48px, bottom 14); saveDisabled — «Сохранить» бледная.
 *    С onToggleDone: корзина, «Выполнить» / «Отменить выполнение» (с правками — «Сохранить и …»), «Сохранить». У новой записи (creating) — «Отмена».
 * Тап мимо полей, по строке или кнопке закрывает клавиатуру.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ScrollView as RNScrollView,
} from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { ScrollView } from 'react-native-gesture-handler';
import { Icon, Marquee, TopBar, size as S, space, type as T, useInputColors, useTheme, type TopBarAction } from '@/ui';
import { KeyboardTargetContext, useEditorKeyboard } from './keyboard';
import { TITLE_MAX } from './limits';
import { titleShift } from './revealMath';
import { ET } from './text';
import { useWebAutoHeight } from './webAutoHeight';
import { spacing, radius, controlSize } from '@/ui/tokens';

/** Верх полей под заголовком */
/** Заголовок в одну строку: 28 + отступ 8 + линия */
const TITLE_ONE_LINE = 28 + 8 + S.hairline;
/** Длинное название — до трёх строк, дальше прокрутка внутри поля */
const TITLE_MAX_HEIGHT = 28 * 3;
/** Нижняя плашка с кнопками (без линии) */
const BAR = 76;
const BUTTON = 48;
const BUTTON_BOTTOM = 14;
/** Уже этой ширины (с учётом масштаба) «выполненным» не помещается — короткая подпись */
const FULL_TOGGLE_WIDTH = 340;
/** Уже этой ширины «Сохранить и …» — без пиктограммы и мельче */
const FULL_SAVE_TOGGLE_WIDTH = 360;
/**
 * Только для react-native-web: transform: [] снимает translateZ(0) у ScrollView, из-за которого Chromium рисует
 * часть текста без субпиксельного сглаживания (стенд сверки видит это как +1.7%). На телефоне стиль не нужен
 */
const WEB_SCROLL = Platform.OS === 'web' ? { transform: [] } : {};

export type EditorInsets = { top: number; bottom: number };
const NO_INSETS: EditorInsets = { top: 0, bottom: 0 };

/** Кнопка типа дела в верхней строке */
export type EditorKindSwitch = {
  /** Название текущего типа */
  label: string;
  open: boolean;
  disabled: boolean;
  onPress: () => void;
};

/** «Дело · Группа · 2» → «Группа · 2»: отрезается только тип */
const groupOf = (caption: string) => {
  const at = caption.indexOf('·');
  return at < 0 ? '' : caption.slice(at + 1).trim();
};

type Props = {
  /** Тип записи и группа */
  caption: string;
  /** Выбор типа в верхней строке; нет — обычный TopBar */
  kindSwitch?: EditorKindSwitch;
  title: string;
  /** Цвета участников под тему — полоса у заголовка делится поровну сверху вниз */
  colors: readonly string[];
  insets?: EditorInsets;
  /** «СОХРАНИТЬ» недоступна (нет названия) */
  saveDisabled?: boolean;
  /** Поле названия — фокус снаружи (окно просит назвать дело перед «Сделать планом») */
  titleRef?: RefObject<TextInput | null>;
  onBack?: () => void;
  onMore?: () => void;
  /** Название правится прямо в заголовке; без колбэка заголовок только текст */
  onChangeTitle?: (title: string) => void;
  /** Новая запись: вместо «Удалить» — «Отмена» (onBack), отметки выполнения нет */
  creating?: boolean;
  /** Дело выполнено — кнопка отметки возвращает его в работу */
  done?: boolean;
  /** Отметка выполнения; окно не закрывает и не сохраняет */
  onToggleDone?: () => void;
  /** Есть несохранённые правки — вместо обычной отметки совместное действие onSaveDone */
  dirty?: boolean;
  /** Сохранить правки и сменить отметку выполнения */
  onSaveDone?: () => void;
  onDelete?: () => void;
  onSave?: () => void;
  children: ReactNode;
};

/** Сначала закрыть клавиатуру, потом действие */
const dismissThen = (fn: (() => void) | undefined) =>
  fn &&
  (() => {
    Keyboard.dismiss();
    fn();
  });

const yes = () => true;

export const EditorScaffold = memo(function EditorScaffold(props: Props) {
  const styles = useStyles();
  const { caption, title, colors, insets = NO_INSETS, saveDisabled = false, titleRef, onChangeTitle, children } = props;
  const { c } = useTheme();
  const ic = useInputColors();
  const onBack = useMemo(() => dismissThen(props.onBack), [props.onBack]);
  const onMore = useMemo(() => dismissThen(props.onMore), [props.onMore]);
  const { creating = false, done = false, kindSwitch } = props;
  const group = groupOf(caption);
  const onDelete = useMemo(() => dismissThen(props.onDelete), [props.onDelete]);
  const toggleDone = useMemo(() => dismissThen(props.onToggleDone), [props.onToggleDone]);
  const saveDone = useMemo(() => dismissThen(props.onSaveDone), [props.onSaveDone]);
  const combined = !!props.dirty && !!saveDone;
  const onToggleDone = creating ? undefined : combined ? saveDone : toggleDone;
  const onSecondary = creating ? onBack : onDelete;
  const onSave = useMemo(() => dismissThen(props.onSave), [props.onSave]);
  const actions = useMemo<TopBarAction[]>(() => [{ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore }], [onMore]);
  const barHeight = insets.bottom + BAR + S.hairline;

  const density = useDensity();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const textScale = Math.max(1, density.px(100) / 100) * Math.min(Math.max(1, fontScale), 1.2);
  const shortToggle = windowWidth / textScale < FULL_TOGGLE_WIDTH;
  const smallToggle = combined ? windowWidth / textScale < FULL_SAVE_TOGGLE_WIDTH : done && shortToggle;
  const toggleDisabled = combined && saveDisabled;
  const toggleLabel = combined
    ? done ? 'Сохранить и снять отметку' : 'Сохранить и выполнить'
    : done ? 'Отменить выполнение' : 'Выполнить';
  const toggleCaption = combined
    ? done ? 'Сохранить и\nснять отметку' : 'Сохранить\nи выполнить'
    : done ? 'Отменить\nвыполнение' : 'Отметить\nвыполненным';
  const [titleHeight, setTitleHeight] = useState(TITLE_ONE_LINE);
  const onTitleLayout = useCallback((e: LayoutChangeEvent) => setTitleHeight(e.nativeEvent.layout.height), []);
  const contentTop = insets.top + density.tabsTop + titleShift(titleHeight, density.px(TITLE_ONE_LINE));

  const titleAuto = useWebAutoHeight(ET.editorTitle.lineHeight);
  const root = useRef<View>(null);
  const scroll = useRef<RNScrollView>(null);
  const refs = useMemo(() => ({ root, scroll }), []);
  const keyboard = useEditorKeyboard(refs, { top: contentTop, bottom: barHeight });
  // Выбор типа открывается над полями — показать его, даже если поля прокручены
  const onKindPress = () => {
    if (!kindSwitch) return;
    Keyboard.dismiss();
    if (!kindSwitch.open) scroll.current?.scrollTo({ y: 0, animated: true });
    kindSwitch.onPress();
  };

  return (
    <View
      ref={root}
      style={[styles.screen, { backgroundColor: c.bg }]}
      onStartShouldSetResponder={yes}
      onResponderRelease={Keyboard.dismiss}
    >
      {kindSwitch ? (
        <View style={[styles.side, styles.head, { top: insets.top + S.topBarTop }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад"
            disabled={!onBack}
            onPress={onBack}
            style={({ pressed }) => [styles.headIcon, { borderColor: c.border, backgroundColor: c.panel, opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={styles.backArrow}>
              <Icon name="chevronRight" size={S.iconSmall} color={c.text} />
            </View>
          </Pressable>
          <View style={styles.headLead}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Тип дела"
              accessibilityValue={{ text: kindSwitch.label }}
              accessibilityState={{ expanded: kindSwitch.open, disabled: kindSwitch.disabled }}
              disabled={kindSwitch.disabled}
              onPress={onKindPress}
              style={({ pressed }) => [styles.kind, { borderColor: c.border, backgroundColor: kindSwitch.open ? c.text : c.panel, opacity: pressed ? 0.6 : 1 }]}
            >
              <Text numberOfLines={1} style={[T.action, styles.shrink, { color: kindSwitch.open ? c.bg : c.text }]}>
                {kindSwitch.label}
              </Text>
              <Icon name={kindSwitch.open ? 'chevronUp' : 'chevronDown'} size={12} color={kindSwitch.open ? c.bg : kindSwitch.disabled ? c.muted : c.text} />
            </Pressable>
            {group ? <Marquee style={[T.caption, styles.shrink, { color: c.muted }]}>{group}</Marquee> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ещё"
            disabled={!onMore}
            onPress={onMore}
            style={({ pressed }) => [styles.headIcon, { borderColor: c.border, backgroundColor: c.panel, opacity: pressed ? 0.6 : 1 }]}
          >
            <Icon name="dots" size={S.iconSmall} color={c.text} />
          </Pressable>
        </View>
      ) : (
        <TopBar
          lead={{ kind: 'back', label: caption, onBack }}
          actions={actions}
          iconSize={S.iconSmall}
          style={[styles.side, { top: insets.top + S.topBarTop }]}
        />
      )}
      <View
        onLayout={onTitleLayout}
        style={[styles.side, styles.titleBox, { top: insets.top + density.titleTop, borderBottomColor: c.border }]}
      >
        <View style={styles.strip}>
          {colors.map((color, i) => (
            <View key={i} style={[styles.stripPart, { backgroundColor: color }]} />
          ))}
        </View>
        {onChangeTitle ? (
          <TextInput
            ref={titleRef}
            value={title}
            onChangeText={onChangeTitle}
            multiline
            {...titleAuto.webProps}
            onContentSizeChange={titleAuto.onContentSizeChange}
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            maxLength={TITLE_MAX}
            placeholder="—"
            placeholderTextColor={c.muted}
            textAlignVertical="top"
            underlineColorAndroid="transparent"
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            accessibilityLabel="Название"
            style={[ET.editorTitle, styles.titleInput, titleAuto.style, { color: c.text }]}
          />
        ) : (
          <Text accessibilityRole="header" style={[ET.editorTitle, { color: c.text }]}>
            {title}
          </Text>
        )}
      </View>

      <ScrollView
        ref={scroll}
        style={[styles.scroll, { top: contentTop, bottom: barHeight }]}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={keyboard.onScroll}
        onContentSizeChange={keyboard.onContentSizeChange}
      >
        <KeyboardTargetContext.Provider value={keyboard.setTarget}>{children}</KeyboardTargetContext.Provider>
        {keyboard.space > 0 ? <View style={{ height: keyboard.space }} /> : null}
      </ScrollView>

      <View style={[styles.bar, { height: barHeight, backgroundColor: c.bg, borderTopColor: c.hair }]} />
      <View style={[styles.side, styles.actions, { bottom: insets.bottom + BUTTON_BOTTOM }]}>
        {onSecondary ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={creating ? 'Отмена' : 'Удалить'}
            onPress={onSecondary}
            style={[styles.button, onToggleDone ? [styles.trash, { borderColor: c.border, backgroundColor: c.panel }] : [styles.delete, { borderColor: c.border, backgroundColor: c.panel }]]}
          >
            {onToggleDone ? (
              <Icon name="trash" size={20} color={c.red} />
            ) : (
              <Text style={[T.action, { color: creating ? c.text : c.red }]}>{creating ? 'Отмена' : 'Удалить'}</Text>
            )}
          </Pressable>
        ) : null}
        {onToggleDone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toggleLabel}
            accessibilityState={{ disabled: toggleDisabled }}
            disabled={toggleDisabled}
            onPress={onToggleDone}
            style={[styles.button, styles.toggle, { borderColor: c.border, backgroundColor: c.panel, opacity: toggleDisabled ? 0.4 : 1 }]}
          >
            <View style={[styles.toggleInner, smallToggle && styles.toggleInnerSmall]}>
              {combined && smallToggle ? null : done ? (
                <Icon name="undo" size={18} color={c.text} />
              ) : (
                <View style={[styles.checkBox, { borderColor: c.hairStrong }]} />
              )}
              <Text
                numberOfLines={2}
                maxFontSizeMultiplier={1.2}
                style={[T.action, styles.toggleText, smallToggle && styles.toggleTextSmall, combined && smallToggle && styles.toggleTextCenter, { color: c.text }]}
              >
                {toggleCaption}
              </Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saveDisabled }}
          disabled={saveDisabled}
          onPress={onSave}
          style={[styles.button, styles.save, onToggleDone && styles.saveCompact, { borderColor: c.border, backgroundColor: c.text, opacity: saveDisabled ? 0.4 : 1 }]}
        >
          <Text maxFontSizeMultiplier={onToggleDone ? 1.2 : undefined} style={[T.action, { color: c.bg }]}>
            Сохранить
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

export type NoticeTone = 'red' | 'warn';

export type EditorNotice = {
  /** Предупреждение о пересечении или выходе за период */
  label: string;
  /** «Йога · 19:00–20:00» */
  text: string;
  tone: NoticeTone;
};

/** Плашка-предупреждение под полями: рамка и полоса цветом тона */
export const Notice = memo(function Notice({ label, text, tone }: EditorNotice) {
  const styles = useStyles();
  const { c } = useTheme();
  const color = tone === 'red' ? c.red : c.warn;
  return (
    <View accessibilityRole="alert" style={[styles.notice, { borderColor: color, backgroundColor: c.panel }]}>
      <View style={[styles.noticeStrip, { backgroundColor: color }]} />
      <Text style={[ET.warnLabel, { color }]}>{label}</Text>
      <Marquee style={[ET.warnText, styles.shrink, { color: c.text }]}>
        {text}
      </Marquee>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  side: { position: 'absolute', left: px(space.side), right: px(space.side) },
  head: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  headIcon: { width: S.iconButton, height: S.iconButton, borderRadius: radius.control, borderWidth: S.border, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  backArrow: { transform: [{ rotate: '180deg' }] },
  headLead: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  kind: { height: S.iconButton, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[10]), maxWidth: '70%', flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  titleBox: { paddingLeft: px(spacing[12]), paddingBottom: px(spacing[8]), borderBottomWidth: S.border },
  strip: { position: 'absolute', left: 0, top: 2, bottom: 10, width: S.strip },
  stripPart: { flex: 1 },
  /** Поле названия без своих отступов — текст там же, где у заголовка-текста */
  titleInput: { padding: 0, margin: 0, maxHeight: TITLE_MAX_HEIGHT },
  scroll: { position: 'absolute', left: 0, right: 0, ...WEB_SCROLL },
  content: { paddingHorizontal: px(space.side), paddingBottom: px(spacing[16]), gap: px(spacing[10]) },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: S.hairline },
  actions: { height: BUTTON, flexDirection: 'row', gap: px(spacing[8]) },
  button: { borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  /** Основное действие вдвое шире удаления */
  delete: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  save: { flexGrow: 2, flexShrink: 1, flexBasis: 0 },
  /** Ряд с отметкой: корзина 48px, отметка в полтора раза шире «Сохранить» */
  trash: { width: BUTTON },
  toggle: { flexGrow: 1.5, flexShrink: 1, flexBasis: 0 },
  /** Отступы внутри, чтобы не сбивать соотношение ширин кнопок */
  toggleInner: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingHorizontal: px(spacing[6]) },
  toggleInnerSmall: { gap: px(spacing[6]), paddingHorizontal: px(spacing[2]) },
  saveCompact: { flexGrow: 1 },
  checkBox: { width: S.checkbox, height: S.checkbox, flexShrink: 0, borderRadius: radius.mark, borderWidth: S.border },
  toggleText: { flexShrink: 1, fontSize: 10, lineHeight: 13, letterSpacing: 0 },
  toggleTextSmall: { fontSize: 9, lineHeight: 12 },
  toggleTextCenter: { textAlign: 'center' },
  notice: {
    minHeight: hit(controlSize[40]),
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[8]),
    paddingLeft: px(spacing[11]),
    paddingRight: px(spacing[8]),
    borderRadius: radius.control,
    borderWidth: S.border,
  },
  noticeStrip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: S.strip },
  shrink: { flexShrink: 1 },
}));
