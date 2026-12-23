/**
 * Каркас окна редактирования дела/плана (C-Edit*):
 *  - сверху тип записи и группа (top 8);
 *  - заголовок 24/28 с полосой цветов участников слева и линией снизу (top 58). С onChangeTitle это поле ввода того же
 *    вида: тап ставит курсор, пустое — «—» бледным; длинное название в несколько строк сдвигает поля вниз;
 *  - поля с top 108, прокручиваются (ScrollView из gesture-handler — колесо времени забирает вертикаль у прокрутки);
 *    поле в фокусе не прячется под клавиатурой (useEditorKeyboard);
 *  - снизу плашка 76px над линией и кнопки «Удалить» / «Сохранить» (44px, bottom 16); saveDisabled — «Сохранить» бледная.
 *    С onToggleDone: корзина, «Выполнить» / «Вернуть в работу», «Сохранить». У новой записи (creating) — «Отмена».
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
  type LayoutChangeEvent,
  type ScrollView as RNScrollView,
} from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { ScrollView } from 'react-native-gesture-handler';
import { Icon, Marquee, TopBar, fonts, size as S, space, type as T, useInputColors, useTheme, type TopBarAction } from '@/ui';
import { KeyboardTargetContext, useEditorKeyboard } from './keyboard';
import { TITLE_MAX } from './limits';
import { titleShift } from './revealMath';
import { ET } from './text';
import { useWebAutoHeight } from './webAutoHeight';

/** Верх полей под заголовком */
/** Заголовок в одну строку: 28 + отступ 8 + линия */
const TITLE_ONE_LINE = 28 + 8 + S.hairline;
/** Длинное название — до трёх строк, дальше прокрутка внутри поля */
const TITLE_MAX_HEIGHT = 28 * 3;
/** Нижняя плашка с кнопками (без линии) */
const BAR = 76;
const BUTTON = 44;
const BUTTON_BOTTOM = 16;
/** Галочка «Выполнить» — видна на светлой и тёмной теме */
const DONE_GREEN = '#3F9463';
/**
 * Только для react-native-web: transform: [] снимает translateZ(0) у ScrollView, из-за которого Chromium рисует
 * часть текста без субпиксельного сглаживания (стенд сверки видит это как +1.7%). На телефоне стиль не нужен
 */
const WEB_SCROLL = Platform.OS === 'web' ? { transform: [] } : {};

export type EditorInsets = { top: number; bottom: number };
const NO_INSETS: EditorInsets = { top: 0, bottom: 0 };

type Props = {
  /** Тип записи и группа */
  caption: string;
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
  const { creating = false, done = false } = props;
  const onDelete = useMemo(() => dismissThen(props.onDelete), [props.onDelete]);
  const toggleDone = useMemo(() => dismissThen(props.onToggleDone), [props.onToggleDone]);
  const onToggleDone = creating ? undefined : toggleDone;
  const onSecondary = creating ? onBack : onDelete;
  const onSave = useMemo(() => dismissThen(props.onSave), [props.onSave]);
  const actions = useMemo<TopBarAction[]>(() => [{ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore }], [onMore]);
  const barHeight = insets.bottom + BAR + S.hairline;

  const density = useDensity();
  const [titleHeight, setTitleHeight] = useState(TITLE_ONE_LINE);
  const onTitleLayout = useCallback((e: LayoutChangeEvent) => setTitleHeight(e.nativeEvent.layout.height), []);
  const contentTop = insets.top + density.tabsTop + titleShift(titleHeight, density.px(TITLE_ONE_LINE));

  const titleAuto = useWebAutoHeight(ET.editorTitle.lineHeight);
  const root = useRef<View>(null);
  const scroll = useRef<RNScrollView>(null);
  const refs = useMemo(() => ({ root, scroll }), []);
  const keyboard = useEditorKeyboard(refs, { top: contentTop, bottom: barHeight });

  return (
    <View
      ref={root}
      style={[styles.screen, { backgroundColor: c.bg }]}
      onStartShouldSetResponder={yes}
      onResponderRelease={Keyboard.dismiss}
    >
      <TopBar
        lead={{ kind: 'back', label: caption, onBack }}
        actions={actions}
        iconSize={S.iconSmall}
        style={[styles.side, { top: insets.top + S.topBarTop }]}
      />
      <View
        onLayout={onTitleLayout}
        style={[styles.side, styles.titleBox, { top: insets.top + density.titleTop, borderBottomColor: c.hair }]}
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
            style={[ET.editorTitle, styles.titleText, styles.titleInput, titleAuto.style, { color: c.text }]}
          />
        ) : (
          <Text accessibilityRole="header" style={[ET.editorTitle, styles.titleText, { color: c.text }]}>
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
            style={[styles.button, onToggleDone ? styles.trash : styles.delete, { borderColor: c.hair, backgroundColor: c.panel }]}
          >
            {onToggleDone ? (
              <Icon name="trash" size={20} color={c.red} />
            ) : (
              <Text style={[T.action, styles.deleteText, { color: creating ? c.text : c.red }]}>{creating ? 'Отмена' : 'Удалить'}</Text>
            )}
          </Pressable>
        ) : null}
        {onToggleDone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={done ? 'Вернуть в работу' : 'Выполнить'}
            onPress={onToggleDone}
            style={[styles.button, styles.toggle, { borderColor: c.hair, backgroundColor: c.panel }]}
          >
            <View style={styles.check} />
            <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={[T.action, styles.toggleText, { color: c.text }]}>
              {done ? 'Вернуть в работу' : 'Выполнить'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saveDisabled }}
          disabled={saveDisabled}
          onPress={onSave}
          style={[styles.button, styles.save, onToggleDone && styles.saveCompact, { borderColor: c.text, backgroundColor: c.text, opacity: saveDisabled ? 0.4 : 1 }]}
        >
          <Text style={[T.action, styles.saveText, { color: c.bg }]}>Сохранить</Text>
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
      <Text style={[ET.warnLabel, styles.noticeText, { color }]}>{label}</Text>
      <Marquee style={[ET.warnText, styles.noticeText, styles.shrink, { color: c.text }]}>
        {text}
      </Marquee>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  side: { position: 'absolute', left: px(space.side), right: px(space.side) },
  titleBox: { paddingLeft: px(12), paddingBottom: px(8), borderBottomWidth: S.hairline },
  titleText: { fontFamily: fonts.sans600 },
  strip: { position: 'absolute', left: 0, top: 2, bottom: 10, width: S.strip },
  stripPart: { flex: 1 },
  /** Поле названия без своих отступов — текст там же, где у заголовка-текста */
  titleInput: { padding: 0, margin: 0, maxHeight: TITLE_MAX_HEIGHT },
  scroll: { position: 'absolute', left: 0, right: 0, ...WEB_SCROLL },
  content: { paddingHorizontal: px(space.side), paddingBottom: px(16), gap: px(12) },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: S.hairline },
  actions: { height: BUTTON, flexDirection: 'row', gap: px(8) },
  button: { borderWidth: S.hairline, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  /** Основное действие вдвое шире удаления */
  delete: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  save: { flexGrow: 2, flexShrink: 1, flexBasis: 0 },
  /** Ряд с отметкой: корзина 44px, остальное пополам */
  trash: { width: BUTTON },
  toggle: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: 'row', gap: px(8), paddingHorizontal: px(8) },
  saveCompact: { flexGrow: 1 },
  check: {
    width: 7,
    height: 13,
    marginTop: -4,
    marginLeft: px(3),
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: DONE_GREEN,
    transform: [{ rotate: '45deg' }],
  },
  toggleText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 16, letterSpacing: 0 },
  deleteText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  saveText: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  noticeText: { fontFamily: fonts.sans500, letterSpacing: 0 },
  notice: {
    minHeight: hit(40),
    borderRadius: 8,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(8),
    paddingLeft: px(11),
    paddingRight: px(8),
    borderWidth: S.hairline,
  },
  noticeStrip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: S.strip },
  shrink: { flexShrink: 1 },
}));
