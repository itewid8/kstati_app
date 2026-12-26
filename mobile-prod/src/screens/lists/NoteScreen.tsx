/**
 * Заметка (C-Note) — как «Заметки» на iPhone: назад + подпись темы, «скопировать», «⋯» (там и перенос в тему);
 * ниже — одно поле на весь текст (components/NoteEditor): первая строка — название (стиль «Название»),
 * дальше текст, чек-листы, списки. Курсор, выделение и лупа — системные.
 * Своя — правится сразу; пока пишут, над клавиатурой — панель (Aa, чек-лист, списки, ГОТОВО).
 * Чужая — только читать. Презентационный экран: текст — пропсами, правки — колбэками.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo, useCallback, useEffect, useRef, useState, type Ref, type ReactNode } from 'react';
import { BackHandler, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, TopBar, size as S, space, type as T, useTheme, type TopBarAction } from '@/ui';
import { NO_FORMAT, NoteEditor, NoteToolbar, type NoteEditorHandle, type NoteFormat, type NoteTool } from './components/NoteEditor';
import { useNoteKeyboard } from './components/NoteLines';
import { NoteSketch } from './components/NoteSketch';
import { NoteTools } from './components/NoteTools';
import { noteBarBottom } from '../editors/components/revealMath';
import { controlSize, spacing, radius } from '@/ui/tokens';

export type NoteScreenProps = {
  /** «ЗАМЕТКА · ПОЕЗДКИ» */
  caption: string;
  /** Сменить тему по нажатию на подпись */
  onTopic?: () => void;
  /** «20 дек 2026 · 10:24» и кто видит */
  stamp?: string;
  access?: { label: string; shared: boolean };
  /** Текст заметки при открытии: первая строка «# …» — название */
  initial: string;
  photos?: string[];
  onAddPhoto?: () => void;
  onRemovePhoto?: (index: number) => void;
  onReplacePhoto?: (index: number) => void;
  /** Отменить / повторить удаление фото (не правки текста) */
  onUndoPhoto?: () => void;
  onRedoPhoto?: () => void;
  /** Новое значение — поле создаётся заново с текстом initial */
  revision?: number;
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
  /** Системное «Поделиться»; где его нет — копирование */
  onShare?: () => void;
  /** Свёрнутые разделы */
  folds?: readonly string[];
  onFold?: (section: string) => void;
  onDone?: () => void;
  /** Сохранить рисунок (JPEG, base64); true — сохранён, окно закрывается. Без него рисование недоступно */
  onSketchSave?: (jpeg: string) => boolean;
  /** false — новый рисунок не начать (лимит фото); уже открытый остаётся */
  canSketch?: boolean;
  /** Блок «Связи» (у сохранённой заметки) — внизу экрана, пока заметку не пишут */
  links?: ReactNode;
};

const NO_INSETS = { top: 0, bottom: 0 };
/** Текст — под верхней панелью */
const TOP = S.innerTop + S.topBarHeight + 14;
const LINKS_PAD = 8;

export const NoteScreen = memo(function NoteScreen(props: NoteScreenProps) {
  const styles = useStyles();
  const { noteTool, notePanel } = useDensity();
  const { caption, initial, editable, autoFocus, editor, insets = NO_INSETS, onChange, onBack, onMore, onDone, links } = props;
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

  // Браузер: кнопки фото не забирают фокус у текста
  const keepFocus = Platform.OS === 'web' ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : undefined;

  // Дополнительные окна живут отдельно от фокуса: клавиатура может скрыться, окно остаётся
  const [extras, setExtras] = useState(false);
  const [sketch, setSketch] = useState(false);
  const sketchNext = useRef(false);
  const after = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (after.current) clearTimeout(after.current);
    },
    [],
  );
  // Следующий шаг — когда прошлое окно уже закрылось (iOS не открывает Modal поверх закрывающегося)
  const later = useCallback((run: () => void) => {
    if (after.current) clearTimeout(after.current);
    after.current = setTimeout(run, Platform.OS === 'web' ? 0 : 300);
  }, []);
  const openExtras = useCallback(() => {
    if (after.current) clearTimeout(after.current);
    sketchNext.current = false;
    setStylesOpen(false);
    setExtras(true);
  }, []);
  const closeExtras = useCallback(() => {
    setExtras(false);
    // Панель могла закрыться ради рисунка: тогда курсор вернётся после него
    if (!sketchNext.current) later(() => local.current?.focus());
  }, [later]);
  const openSketch = useCallback(() => {
    sketchNext.current = true;
    setExtras(false);
    later(() => {
      sketchNext.current = false;
      setSketch(true);
    });
  }, [later]);
  const closeSketch = useCallback(() => {
    setSketch(false);
    later(() => local.current?.focus());
  }, [later]);
  // Android «Назад» закрывает окно, а не заметку
  useEffect(() => {
    if (Platform.OS !== 'android' || !editable || (!extras && !sketch)) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sketch) closeSketch();
      else closeExtras();
      return true;
    });
    return () => sub.remove();
  }, [editable, extras, sketch, closeExtras, closeSketch]);

  const [preview, setPreview] = useState<string | null>(null);
  const actions: TopBarAction[] = [];
  if (props.onShare) actions.push({ key: 'share', icon: 'share', accessibilityLabel: 'Поделиться', onPress: props.onShare });
  if (onMore) actions.push({ key: 'more', icon: 'dots', accessibilityLabel: 'Ещё', onPress: onMore });

  // Панель — только пока пишут (как на iPhone): над клавиатурой или над нижним краем
  const tools = editable && focused;
  const barBottom = noteBarBottom(keyboard, 0, insets.bottom);
  const barHeight = noteTool + (stylesOpen ? notePanel : 0) + S.border;
  const showLinks = !!links && !tools && !keyboard.visible;
  const bottom = tools ? barBottom + barHeight : showLinks ? linksH + insets.bottom + LINKS_PAD : keyboard.overlap;

  return (
    <View ref={root} style={[styles.screen, { backgroundColor: c.bg }]}>
      <TopBar lead={{ kind: 'back', label: caption, onBack, onLabel: props.onTopic, labelHint: 'Папка:' }} actions={actions} style={[styles.side, { top: insets.top + S.innerTop }]} />
      <View style={[styles.body, { top: insets.top + TOP, bottom }]}>
        {props.stamp || props.access ? (
          <View style={styles.metaRow}>
            <Text style={[styles.stamp, { color: c.muted }]}>{props.stamp}</Text>
            {props.access ? (
              <Pressable
                accessibilityRole={props.onTopic ? 'button' : 'text'}
                accessibilityLabel={`Кто видит: ${props.access.label}`}
                disabled={!props.onTopic}
                onPress={props.onTopic}
                hitSlop={9}
                style={[styles.metaAccess, { borderColor: c.border, backgroundColor: c.panel }]}
              >
                <Icon name={props.access.shared ? 'people' : 'lock'} size={12} color={c.text} strokeWidth={2.4} />
                <Text numberOfLines={1} style={[T.sectionTitle, styles.metaText, { color: c.text }]}>{props.access.label}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {props.photos?.length ? (
          <View {...keepFocus} style={styles.photos}>
            {props.photos.map((photo, index) => (
              <View key={index} style={[props.photos?.length === 1 ? styles.single : styles.thumbnail, { borderColor: c.border }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Открыть фото ${index + 1}`} onPress={() => setPreview(photo)} style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: 'data:image/jpeg;base64,' + photo }} style={styles.photo} />
                </Pressable>
                {editable && props.onRemovePhoto ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Удалить фото ${index + 1}`} onPress={() => props.onRemovePhoto?.(index)} hitSlop={4} style={[styles.remove, { backgroundColor: c.text }]}>
                    <Icon name="close" color={c.bg} size={16} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {preview && props.photos.includes(preview) ? (
              <Modal transparent animationType="fade" onRequestClose={() => setPreview(null)}>
                <Pressable accessibilityRole="button" accessibilityLabel="Закрыть фото" onPress={() => setPreview(null)} style={styles.full}>
                  <Image resizeMode="contain" style={StyleSheet.absoluteFill} source={{ uri: 'data:image/jpeg;base64,' + preview }} />
                  <View style={[styles.remove, { top: insets.top + 12, right: 12, height: controlSize[44], width: controlSize[44], backgroundColor: c.text }]}><Icon name="close" color={c.bg} size={23} /></View>
                </Pressable>
                {editable && props.onReplacePhoto ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Заменить фото" onPress={() => props.onReplacePhoto?.(props.photos?.indexOf(preview) ?? -1)} style={[styles.replace, { bottom: insets.bottom + 16, backgroundColor: c.panel, borderColor: c.border }]}>
                    <Text style={[T.action, { color: c.text }]}>Заменить фото</Text>
                  </Pressable>
                ) : null}
              </Modal>
            ) : null}
          </View>
        ) : null}
        {editable && (props.onUndoPhoto || props.onRedoPhoto) ? (
          <View {...keepFocus} style={styles.photoSteps}>
            {props.onUndoPhoto ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Отменить удаление фото" onPress={props.onUndoPhoto} style={styles.photoStep}>
                <Text style={[T.action, { color: c.text }]}>Вернуть фото</Text>
              </Pressable>
            ) : null}
            {props.onRedoPhoto ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Повторить удаление фото" onPress={props.onRedoPhoto} style={styles.photoStep}>
                <Text style={[T.action, { color: c.text }]}>Удалить снова</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <NoteEditor
          key={`editor-${props.revision ?? 0}`}
          ref={setEditor}
          initial={initial}
          editable={editable}
          autoFocus={autoFocus}
          placeholder="Название"
          onChange={onChange}
          folds={props.folds}
          onFold={props.onFold}
          onFormat={setFormat}
          onFocus={onFocus}
          onBlur={onBlur}
          bottomInset={tools ? 8 : showLinks ? 16 : insets.bottom + 24}
        />
      </View>
      {showLinks ? (
        <View style={[styles.side, styles.links, { borderTopColor: c.hair, bottom: insets.bottom + LINKS_PAD }]} onLayout={(e) => setLinksH(e.nativeEvent.layout.height)}>
          <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>{links}</ScrollView>
        </View>
      ) : null}
      {tools ? (
        <>
          <View style={[styles.bar, { height: barBottom + barHeight, backgroundColor: c.bg }]} />
          <View {...barEvents} style={[styles.tools, { bottom: barBottom }]}>
            <NoteToolbar format={format} stylesOpen={stylesOpen} onToggleStyles={toggleStyles} onTool={onTool} onDone={done} onExtras={openExtras} onPhoto={props.onAddPhoto} />
          </View>
        </>
      ) : null}
      {editable && extras && local.current ? (
        <NoteTools editor={local.current} onClose={closeExtras} canSketch={!!props.onSketchSave && props.canSketch !== false} onSketch={openSketch} />
      ) : null}
      {editable && sketch && props.onSketchSave ? (
        <NoteSketch
          onSave={(jpeg: string) => {
            if (props.onSketchSave?.(jpeg)) closeSketch();
          }}
          onCancel={closeSketch}
        />
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  metaRow: { minHeight: px(controlSize[26]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(spacing[12]), marginBottom: px(spacing[6]) },
  stamp: { flexShrink: 0, ...T.caption, letterSpacing: 0.6 },
  metaAccess: { height: px(controlSize[26]), paddingHorizontal: px(spacing[8]), borderRadius: radius.control, borderWidth: S.border, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  metaText: { flexShrink: 1 },
  photos: { flexDirection: 'row', gap: px(spacing[8]), paddingBottom: px(spacing[10]) },
  // Одно фото — во всю ширину
  single: { flex: 1, aspectRatio: 358 / 172, borderRadius: radius.control, borderWidth: S.border },
  thumbnail: { width: '30%', maxWidth: px(100), aspectRatio: 1, borderRadius: radius.control, borderWidth: S.border },
  photo: { width: '100%', borderRadius: radius.compact, height: '100%' },
  photoSteps: { flexDirection: 'row', flexWrap: 'wrap', columnGap: px(spacing[20]) },
  photoStep: { minHeight: controlSize[44], justifyContent: 'center' },
  replace: { position: 'absolute', alignSelf: 'center', minHeight: controlSize[44], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[20], justifyContent: 'center' },
  full: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  remove: { position: 'absolute', right: -S.border, top: -S.border, width: controlSize[36], height: controlSize[36], justifyContent: 'center', alignItems: 'center' },
  screen: { flex: 1 },
  side: { position: 'absolute', left: px(space.side), right: px(space.side) },
  body: { position: 'absolute', left: px(space.side), right: px(space.side) },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  tools: { position: 'absolute', left: 0, right: 0 },
  links: { maxHeight: 220, borderTopWidth: S.hairline },
}));
