/**
 * Заметка (C-Note) — как «Заметки» на iPhone: назад + подпись темы, «скопировать», «⋯» (там и перенос в тему);
 * ниже — одно поле на весь текст (components/NoteEditor): первая строка — название (стиль «Название»),
 * дальше текст, чек-листы, списки. Курсор, выделение и лупа — системные.
 * Своя — правится сразу; пока пишут, над клавиатурой — панель (Aa, чек-лист, списки, ГОТОВО).
 * Чужая — только читать. Презентационный экран: текст — пропсами, правки — колбэками.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useEffect, useRef, useState, type Ref, type ReactNode } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, TopBar, size as S, space, useTheme, type TopBarAction } from '@/ui';
import { NO_FORMAT, NoteEditor, NoteToolbar, type NoteEditorHandle, type NoteFormat, type NoteTool } from './components/NoteEditor';
import { useNoteKeyboard } from './components/NoteLines';
import { noteBarBottom } from '../editors/components/revealMath';

export type NoteScreenProps = {
  /** «ЗАМЕТКА · ПОЕЗДКИ» */
  caption: string;
  /** Текст заметки при открытии: первая строка «# …» — название */
  initial: string;
  photos?: string[];
  onAddPhoto?: () => void;
  onRemovePhoto?: (index: number) => void;
  /** Своя заметка: правится, есть панель */
  editable: boolean;
  /** Новая заметка — курсор сразу в названии */
  autoFocus?: boolean;
  editor?: Ref<NoteEditorHandle>;
  insets?: { top: number; bottom: number };
  onChange?: (text: string) => void;
  onBack?: () => void;
  onMore?: () => void;
  /** Скопировать текст заметки */
  onCopy?: () => void;
  onDone?: () => void;
  /** Блок «Связи» (у сохранённой заметки) — внизу экрана, пока заметку не пишут */
  links?: ReactNode;
};

const NO_INSETS = { top: 0, bottom: 0 };
/** Текст — под верхней панелью */
const TOP = S.topBarTop + S.topBarHeight + 8;
/** Панель: отступы сверху и снизу 8, над клавиатурой — 4 */
const BAR_PAD = 8;
const KB_GAP = 4;

export const NoteScreen = memo(function NoteScreen(props: NoteScreenProps) {
  const styles = useStyles();
  const { noteTool, notePanel } = useDensity();
  const { caption, initial, editable, autoFocus, editor, insets = NO_INSETS, onChange, onBack, onMore, onCopy, onDone, links } = props;
  // Высота блока связей внизу: на неё поднимается край текста
  const [linksH, setLinksH] = useState(0);
  const { c } = useTheme();
  const root = useRef<View>(null);
  const keyboard = useNoteKeyboard(root);
  const local = useRef<NoteEditorHandle>(null);
  const [focused, setFocused] = useState(!!autoFocus);
  const [format, setFormat] = useState<NoteFormat>(NO_FORMAT);
  const [stylesOpen, setStylesOpen] = useState(false);

  // Ссылка на поле нужна и экрану (панель), и контейнеру (вернуть сохранённое)
  const setEditor = useCallback(
    (h: NoteEditorHandle | null) => {
      local.current = h;
      if (typeof editor === 'function') editor(h);
      else if (editor) (editor as { current: NoteEditorHandle | null }).current = h;
    },
    [editor],
  );
  // При переходе фокуса из текста на кнопки не прячем панель раньше следующего onFocus.
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const onFocus = useCallback(() => {
    if (hide.current) clearTimeout(hide.current);
    setFocused(true);
  }, []);
  const onBlur = useCallback(() => {
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => {
      setFocused(false);
      setStylesOpen(false);
    }, 250);
  }, []);
  const onTool = useCallback((tool: NoteTool) => {
    local.current?.apply(tool);
    local.current?.focus();
  }, []);
  const toggleStyles = useCallback(() => {
    setStylesOpen((v) => !v);
    local.current?.focus();
  }, []);
  const done = useCallback(() => {
    setStylesOpen(false);
    local.current?.blur();
    // Фокус мог быть на самой кнопке (Tab): поле тогда не сообщит о потере фокуса
    setFocused(false);
    onDone?.();
  }, [onDone]);
  // Браузер: нажатие на панель не забирает фокус у текста, а при переходе на неё клавишей Tab панель остаётся.
  const barEvents =
    Platform.OS === 'web' ? { onFocus, onBlur, onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : undefined;

  const [preview, setPreview] = useState<string | null>(null);
  const actions: TopBarAction[] = [];
  if (editable && props.onAddPhoto) actions.push({ key: 'photo', icon: 'photo', accessibilityLabel: 'Добавить фото', onPress: props.onAddPhoto });
  if (onCopy) actions.push({ key: 'copy', icon: 'copy', accessibilityLabel: 'Скопировать в буфер обмена', onPress: onCopy });
  if (onMore) actions.push({ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore });

  // Панель — только пока пишут (как на iPhone): над клавиатурой или над нижним краем
  const tools = editable && focused;
  const barBottom = noteBarBottom(keyboard, KB_GAP, insets.bottom + BAR_PAD);
  const barHeight = noteTool + (stylesOpen ? notePanel : 0);
  const showLinks = !!links && !tools && !keyboard.visible;
  const bottom = tools ? barBottom + barHeight + BAR_PAD : showLinks ? linksH + insets.bottom + BAR_PAD : keyboard.overlap;

  return (
    <View ref={root} style={[styles.screen, { backgroundColor: c.bg }]}>
      <TopBar lead={{ kind: 'back', label: caption, onBack }} actions={actions} style={[styles.side, { top: insets.top + S.topBarTop }]} />
      <View style={[styles.body, { top: insets.top + TOP, bottom }]}>
        {props.photos?.length ? (
          <View style={styles.photos}>
            {props.photos.map((photo, index) => (
              <View key={index} style={styles.thumbnail}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Открыть фото ${index + 1}`} onPress={() => setPreview(photo)} style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: 'data:image/jpeg;base64,' + photo }} style={styles.photo} />
                </Pressable>
                {editable && props.onRemovePhoto ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Удалить фото ${index + 1}`} onPress={() => props.onRemovePhoto?.(index)} hitSlop={8} style={styles.remove}>
                    <Icon name="close" color="#fff" size={17} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {preview && props.photos.includes(preview) ? (
              <Modal transparent animationType="fade" onRequestClose={() => setPreview(null)}>
                <Pressable accessibilityRole="button" accessibilityLabel="Закрыть фото" onPress={() => setPreview(null)} style={styles.full}>
                  <Image resizeMode="contain" style={StyleSheet.absoluteFill} source={{ uri: 'data:image/jpeg;base64,' + preview }} />
                  <View style={[styles.remove, { top: insets.top + 12, right: 12, height: 44, width: 44 }]}><Icon name="close" color="#fff" size={23} /></View>
                </Pressable>
              </Modal>
            ) : null}
          </View>
        ) : null}
        <NoteEditor
          ref={setEditor}
          initial={initial}
          editable={editable}
          autoFocus={autoFocus}
          placeholder="Название"
          onChange={onChange}
          onFormat={setFormat}
          onFocus={onFocus}
          onBlur={onBlur}
          bottomInset={tools ? 8 : showLinks ? 16 : insets.bottom + 24}
        />
      </View>
      {showLinks ? (
        <View style={[styles.side, styles.links, { bottom: insets.bottom + BAR_PAD }]} onLayout={(e) => setLinksH(e.nativeEvent.layout.height)}>
          <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>{links}</ScrollView>
        </View>
      ) : null}
      {tools ? (
        <>
          <View style={[styles.bar, { height: barBottom + barHeight + BAR_PAD + S.hairline, backgroundColor: c.bg, borderTopColor: c.hair }]} />
          <View {...barEvents} style={[styles.side, { bottom: barBottom }]}>
            <NoteToolbar format={format} stylesOpen={stylesOpen} onToggleStyles={toggleStyles} onTool={onTool} onDone={done} />
          </View>
        </>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  photos: { flexDirection: 'row', gap: px(8), paddingBottom: px(10) },
  thumbnail: { width: '30%', maxWidth: px(100), aspectRatio: 1 },
  photo: { width: '100%', height: '100%', borderRadius: 10 },
  full: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  remove: { position: 'absolute', right: 3, top: 3, width: 28, height: 28, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', alignItems: 'center' },
  screen: { flex: 1 },
  side: { position: 'absolute', left: px(space.side), right: px(space.side) },
  body: { position: 'absolute', left: px(space.side), right: px(space.side) },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: S.hairline },
  links: { maxHeight: 220 },
}));
