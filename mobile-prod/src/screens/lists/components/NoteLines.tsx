/**
 * Строки заметки и панель — общие для заметки (C-Note) и темы (C-Topic: тема — тоже заметка).
 *  NoteLines — строки по видам (lib/note.ts); своя — правится прямо в строках, курсор ставится по caret.
 *    Ниже строк — пустое место (fill): нажатие туда ставит курсор в конец последней строки, — писать можно,
 *    куда ни ткни. На web высоту поля под текст подбираем сами (fitHeight).
 *  NoteTools — панель: чек-лист, номера, список, заголовок, жирный — значки (вид строки с курсором подсвечен) и «Готово».
 *  useNoteKeyboard — открыта ли клавиатура и сколько она закрывает снизу.
 */
import { createDensityStyles } from '@/ui/density';
import { useUiScale, Text, TextInput } from '@/ui/ScaledText';
import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
  type TextInputSelectionChangeEventData,
  type TextStyle,
} from 'react-native';
import { numberOf, type NoteBlock } from '@/lib/note';
import type { NoteCaret, NoteTool } from '@/lib/noteEdit';
import { Checkbox, Icon, fonts, useInputColors, useTheme, type IconName } from '@/ui';
import { keyboardOverlap, viewportOverlap, type NoteKeyboard, type Viewport } from '../../editors/components/revealMath';
import { spacing, controlSize, radius } from '@/ui/tokens';

const WEB = Platform.OS === 'web';
export const NOTE_TOOL = 48;

export type NoteHandlers = {
  onChangeText?: (index: number, text: string) => void;
  /** Backspace в начале строки (курсор на 0): склеить с предыдущей, пункт списка — в обычную строку */
  onBackspace?: (index: number) => void;
  onToggleCheck?: (index: number) => void;
  onFocus?: (index: number) => void;
  /** Строка потеряла фокус (на web — и когда строку с фокусом убрали) */
  onBlur?: () => void;
};

// Только нужное из DOM: типов браузера в проекте может не быть
type WebEvents = {
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};
type WebWindow = WebEvents & {
  visualViewport?: (WebEvents & Viewport) | null;
  ResizeObserver?: new (callback: () => void) => { observe: (element: unknown) => void; disconnect: () => void };
};
type WebElement = { getBoundingClientRect?: () => { bottom: number } };

type WebInputEvent = { inputType?: string; preventDefault: () => void };
type WebMouseEvent = { target: unknown; preventDefault: () => void };
/** Поле строки на web — textarea */
type WebField = {
  selectionStart: number | null;
  selectionEnd: number | null;
  scrollHeight: number;
  offsetWidth: number;
  style: { height: string };
  parentElement: { offsetHeight: number; style: { minHeight: string } } | null;
  setSelectionRange: (start: number, end: number) => void;
  addEventListener: (type: string, listener: (e: WebInputEvent) => void) => void;
  removeEventListener: (type: string, listener: (e: WebInputEvent) => void) => void;
};

const webField = (input: TextInput | null) => (WEB ? (input as unknown as WebField | null) : null);
const atLineStart = (f: WebField) => f.selectionStart === 0 && f.selectionEnd === 0;
const WEB_INPUT = WEB ? ({ outlineStyle: 'none', overflow: 'hidden' } as unknown as TextStyle) : undefined;
/** Нажатие не забирает фокус у поля */
const WEB_KEEP_FOCUS = WEB ? { onMouseDown: (e: WebMouseEvent) => e.preventDefault() } : undefined;

/** Высота textarea по тексту; строка на время замера держит высоту, чтобы прокрутка не прыгала */
function fitHeight(f: WebField) {
  const row = f.parentElement;
  if (row) row.style.minHeight = `${row.offsetHeight}px`;
  f.style.height = '0px';
  f.style.height = `${f.scrollHeight}px`;
  if (row) row.style.minHeight = '';
}

const KEYBOARD_HIDDEN: NoteKeyboard = { overlap: 0, visible: false };

/** Браузер: событий Keyboard нет — сравниваем низ корня с видимой частью страницы */
function watchViewport(root: RefObject<View | null>, onChange: (next: NoteKeyboard) => void): (() => void) | undefined {
  const win = globalThis as unknown as WebWindow;
  const viewport = win.visualViewport;
  if (!viewport) return undefined;
  const update = () => {
    const rect = (root.current as unknown as WebElement | null)?.getBoundingClientRect?.();
    const overlap = rect ? viewportOverlap(rect.bottom, viewport) : 0;
    onChange({ overlap, visible: overlap > 0 });
  };
  const sources: WebEvents[] = [viewport, win];
  sources.forEach((s) => {
    s.addEventListener?.('resize', update);
    s.addEventListener?.('scroll', update);
  });
  const observer = win.ResizeObserver ? new win.ResizeObserver(update) : null;
  if (root.current) observer?.observe(root.current);
  update();
  return () => {
    sources.forEach((s) => {
      s.removeEventListener?.('resize', update);
      s.removeEventListener?.('scroll', update);
    });
    observer?.disconnect();
  };
}

/** iOS и Android: события клавиатуры и измерение корня в окне */
function watchKeyboard(root: RefObject<View | null>, onChange: (next: NoteKeyboard) => void): () => void {
  const ios = Platform.OS === 'ios';
  let shown = false;
  // Измерение асинхронное: ответ нужен, только если после него не было нового события
  let version = 0;
  const measure = (top: number) => {
    const mine = ++version;
    const view = root.current;
    if (!view) {
      onChange({ overlap: 0, visible: true });
      return;
    }
    view.measureInWindow((_x, y, _w, h) => {
      if (mine === version) onChange({ overlap: keyboardOverlap(y + h, top), visible: true });
    });
  };
  // Автофокус при открытии новой заметки может опередить подписку.
  const current = Keyboard.metrics();
  if (current) {
    shown = true;
    measure(current.screenY);
  }
  const subscriptions = [
    Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      shown = true;
      measure(e.endCoordinates.screenY);
    }),
    Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      shown = false;
      version++;
      onChange(KEYBOARD_HIDDEN);
    }),
  ];
  // Эмодзи, подсказки, поворот: рамка меняется у открытой клавиатуры. При скрытии событие тоже приходит — его не считаем показом
  if (ios) {
    subscriptions.push(
      Keyboard.addListener('keyboardWillChangeFrame', (e) => {
        if (shown) measure(e.endCoordinates.screenY);
      }),
    );
  }
  return () => {
    version++;
    subscriptions.forEach((s) => s.remove());
  };
}

/** Клавиатура: visible — открыта, overlap — сколько закрывает снизу (0 — её нет или окно уже сжато под неё) */
export function useNoteKeyboard(root: RefObject<View | null>): NoteKeyboard {
  const [keyboard, setKeyboard] = useState<NoteKeyboard>(KEYBOARD_HIDDEN);
  useEffect(() => {
    const onChange = (next: NoteKeyboard) =>
      setKeyboard((prev) => (prev.overlap === next.overlap && prev.visible === next.visible ? prev : next));
    return Platform.OS === 'web' ? watchViewport(root, onChange) : watchKeyboard(root, onChange);
  }, [root]);
  return keyboard;
}

type LineProps = {
  b: NoteBlock;
  index: number;
  number: number;
  editable: boolean;
  setRef: (index: number, input: TextInput | null) => void;
  /** Строка, где стоит курсор: место курсора (для Enter) */
  setCaretAt: (index: number, at: number) => void;
  /** Enter — разделить строку по курсору */
  onEnter: (index: number) => void;
} & NoteHandlers;

const Line = memo(function Line(props: LineProps) {
  const styles = useStyles();
  const { b, index, number, editable, setRef, setCaretAt, onEnter, onChangeText, onBackspace, onToggleCheck, onFocus, onBlur } = props;
  const { c } = useTheme();
  const ic = useInputColors();
  const input = useRef<TextInput | null>(null);
  // Где курсор: пока поле не сообщило — в конце текста (Backspace не склеивает строки по ошибке)
  const sel = useRef<{ start: number; end: number } | null>(null);
  const scale = useUiScale();
  const heading = b.kind === 'heading';
  // Web: высота поля — по тексту и виду строки, а при смене ширины (поворот, окно) — заново
  useLayoutEffect(() => {
    const f = webField(input.current);
    if (f) fitHeight(f);
    // Шрифт мог загрузиться позже: текст стал шире и занял больше строк
    const fontsReady = (globalThis as { document?: { fonts?: { ready: Promise<unknown> } } }).document?.fonts?.ready;
    if (f) void fontsReady?.then(() => { if (webField(input.current) === f) fitHeight(f); });
  }, [editable, b.text, b.kind, b.bold, scale]);
  useEffect(() => {
    const f = webField(input.current);
    const Observer = (globalThis as unknown as WebWindow).ResizeObserver;
    if (!f || !Observer) return undefined;
    let width = f.offsetWidth;
    const observer = new Observer(() => {
      if (f.offsetWidth === width) return;
      width = f.offsetWidth;
      requestAnimationFrame(() => fitHeight(f));
    });
    observer.observe(f);
    return () => observer.disconnect();
  }, [editable]);
  // Android web: клавиатура часто не называет клавишу в keydown — Backspace виден только в beforeinput
  useEffect(() => {
    const f = webField(input.current);
    if (!f) return undefined;
    const listener = (e: WebInputEvent) => {
      if (e.inputType !== 'deleteContentBackward' || !atLineStart(f)) return;
      e.preventDefault();
      onBackspace?.(index);
    };
    f.addEventListener('beforeinput', listener);
    return () => f.removeEventListener('beforeinput', listener);
  }, [editable, index, onBackspace]);
  // Web: у убранного из дерева поля события blur нет — сообщаем сами
  useLayoutEffect(() => {
    const field = input.current;
    if (!WEB || !field) return undefined;
    return () => {
      if (field.isFocused()) onBlur?.();
    };
  }, [editable, onBlur]);
  const done = b.kind === 'check' && !!b.checked;
  const style = [heading ? styles.heading : b.bold ? styles.bold : styles.text, { color: done ? c.muted : c.text }, done && styles.done];
  // Enter не вставляет перевод строки (на iOS это давало двойной перенос и зависание): строка делится по курсору,
  // на клавиатуре — клавиша «Далее». Вставка нескольких строк по-прежнему разбирается в onChangeText
  const field =
    editable ? (
      <TextInput
        ref={(r) => {
          input.current = r;
          setRef(index, r);
        }}
        value={b.text}
        multiline
        scrollEnabled={false}
        // Web: перевод строки один раз вставляет браузер, строку делит onChangeText
        submitBehavior={WEB ? undefined : 'submit'}
        returnKeyType={WEB ? undefined : 'next'}
        onSubmitEditing={WEB ? undefined : () => onEnter(index)}
        onChangeText={(t) => onChangeText?.(index, t)}
        onSelectionChange={(e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
          sel.current = e.nativeEvent.selection;
          setCaretAt(index, e.nativeEvent.selection.end);
        }}
        onKeyPress={(e: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
          if (e.nativeEvent.key !== 'Backspace') return;
          const f = webField(input.current);
          const atStart = f ? atLineStart(f) : !b.text || (sel.current !== null && sel.current.start === 0 && sel.current.end === 0);
          if (!atStart) return;
          // Иначе следом придёт beforeinput и сработает второй раз
          if (f) e.preventDefault();
          onBackspace?.(index);
        }}
        onFocus={() => onFocus?.(index)}
        onBlur={() => onBlur?.()}
        selectionColor={ic.selectionColor}
        cursorColor={ic.cursorColor}
        style={[style, styles.input, !heading && styles.flex, WEB_INPUT]}
      />
    ) : (
      <Text style={[style, !heading && styles.flex]}>{b.text}</Text>
    );
  // Тап по строке мимо текста (отступы, место у значка) — курсор в конец строки
  const focusEnd = editable
    ? () => {
        const f = webField(input.current);
        // Web: сюда доходит и нажатие по самому полю — курсор там уже поставлен
        if (f && input.current?.isFocused()) return;
        input.current?.focus();
        f?.setSelectionRange(b.text.length, b.text.length);
      }
    : undefined;
  // Web: нажатие мимо текста (галочка, отступ) не забирает фокус у поля
  const keepFocus =
    WEB && editable
      ? {
          onMouseDown: (e: WebMouseEvent) => {
            if (e.target !== input.current) e.preventDefault();
          },
        }
      : undefined;
  // На web разметка у всех видов одна: поле не пересоздаётся и не теряет фокус при смене вида
  if (heading && !WEB)
    return (
      <Pressable accessible={false} onPress={focusEnd} style={styles.line}>
        {field}
      </Pressable>
    );
  return (
    <Pressable accessible={false} onPress={focusEnd} {...keepFocus} style={[styles.line, !heading && styles.row]}>
      {b.kind === 'check' ? (
        <Checkbox
          checked={done}
          onPress={editable ? () => onToggleCheck?.(index) : undefined}
          accessibilityLabel={b.text || 'Пункт'}
         
          tapWidth={22}
          tapHeight={22}
        />
      ) : null}
      {b.kind === 'number' ? <Text style={[styles.number, { color: c.text }]}>{`${number}.`}</Text> : null}
      {b.kind === 'bullet' ? (
        <View style={styles.mark}>
          <View style={[styles.bullet, { backgroundColor: c.text }]} />
        </View>
      ) : null}
      {field}
    </Pressable>
  );
});

type LinesProps = NoteHandlers & {
  blocks: readonly NoteBlock[];
  editable: boolean;
  /** Поставить курсор (меняется nonce — ставим снова) */
  caret?: (NoteCaret & { nonce: number }) | null;
  /** Пустое место под строками: высота (минимум) и растягивается ли до низа */
  fill: { minHeight: number; grow?: boolean };
};

export const NoteLines = memo(function NoteLines(props: LinesProps) {
  const styles = useStyles();
  const { blocks, editable, caret, fill } = props;
  const inputs = useRef<(TextInput | null)[]>([]);
  const setRef = useRef((index: number, input: TextInput | null) => {
    inputs.current[index] = input;
  }).current;
  // Где стоит курсор в каждой строке: Enter делит строку по нему
  const carets = useRef<number[]>([]);
  const setCaretAt = useRef((index: number, at: number) => {
    carets.current[index] = at;
  }).current;
  const latest = useRef(props);
  latest.current = props;
  const onEnter = useRef((index: number) => {
    const { blocks: bs, onChangeText } = latest.current;
    const text = bs[index]?.text ?? '';
    const at = Math.min(carets.current[index] ?? text.length, text.length);
    onChangeText?.(index, `${text.slice(0, at)}\n${text.slice(at)}`);
  }).current;

  const focusAt = (index: number, at: number | 'end') => {
    const input = inputs.current[index];
    if (!input) return;
    input.focus();
    const pos = at === 'end' ? (blocks[index]?.text.length ?? 0) : at;
    const f = webField(input);
    if (f) {
      f.setSelectionRange(pos, pos);
      return;
    }
    // setSelection есть у поля на iOS и Android, но не во всех типах React Native
    const select = (input as unknown as { setSelection?: (start: number, end: number) => void }).setSelection;
    requestAnimationFrame(() => select?.call(input, pos, pos));
  };

  // Курсор туда, куда сказали (новая строка после Enter, конец предыдущей после Backspace)
  useEffect(() => {
    if (caret) focusAt(caret.index, caret.at);
    // Курсор ставим только по новому nonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caret?.nonce]);

  return (
    <>
      {blocks.map((b, i) => (
        <Line
          key={b.key ?? i}
          b={b}
          index={i}
          number={b.kind === 'number' ? numberOf(blocks, i) : 0}
          editable={editable}
          setRef={setRef}
          setCaretAt={setCaretAt}
          onEnter={onEnter}
          onChangeText={props.onChangeText}
          onBackspace={props.onBackspace}
          onToggleCheck={props.onToggleCheck}
          onFocus={props.onFocus}
          onBlur={props.onBlur}
        />
      ))}
      <Pressable
        accessible={false}
        disabled={!editable}
        {...(editable ? WEB_KEEP_FOCUS : undefined)}
        onPress={() => focusAt(blocks.length - 1, 'end')}
        style={[{ minHeight: fill.minHeight }, fill.grow && styles.grow]}
      />
    </>
  );
});

const TOOLS: ReadonlyArray<{ key: NoteTool; label: string; icon?: IconName; glyph?: string }> = [
  { key: 'check', label: 'Чек-лист', icon: 'checklist' },
  { key: 'number', label: 'Нумерованный список', glyph: '1.' },
  { key: 'bullet', label: 'Список', icon: 'bullets' },
  { key: 'heading', label: 'Заголовок', glyph: 'H' },
  { key: 'bold', label: 'Жирный', glyph: 'B' },
];

/** Панель: вид строки с курсором — значок (выбранный подсвечен), «Готово» */
export const NoteTools = memo(function NoteTools({ current, onTool, onDone }: { current?: NoteBlock; onTool?: (tool: NoteTool) => void; onDone?: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.tools}>
      {TOOLS.map((t) => {
        const on = !!current && (t.key === 'bold' ? !!current.bold : current.kind === t.key);
        const ink = on ? c.accent : c.text;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on, disabled: !current }}
            onPress={current ? () => onTool?.(t.key) : undefined}
            style={[styles.tool, { backgroundColor: on ? c.alt : 'transparent', opacity: current ? 1 : 0.5 }]}
          >
            <View style={styles.toolMark}>
              {t.icon ? <Icon name={t.icon} size={16} color={ink} /> : null}
              {t.glyph === '1.' ? <Text style={[styles.toolNum, { color: ink }]}>1.</Text> : null}
              {t.glyph === 'H' || t.glyph === 'B' ? <Text style={[t.glyph === 'H' ? styles.toolH : styles.toolB, { color: ink }]}>{t.glyph}</Text> : null}
            </View>
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" onPress={onDone} style={styles.doneButton}>
        <Text numberOfLines={1} style={[styles.doneText, { color: c.accent }]}>Готово</Text>
      </Pressable>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1 },
  line: { paddingVertical: px(spacing[3]) },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: px(spacing[8]) },
  heading: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  text: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  bold: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 21 },
  done: { textDecorationLine: 'line-through' },
  input: { padding: 0, margin: 0, includeFontPadding: false, textAlignVertical: 'top' },
  number: { width: controlSize[22], textAlign: 'right', fontFamily: fonts.sans500, fontSize: 14, lineHeight: 21 },
  mark: { width: controlSize[22], height: 21, alignItems: 'center', justifyContent: 'center' },
  bullet: { width: 5, height: 5,},
  tools: { height: hit(NOTE_TOOL), flexDirection: 'row', gap: px(spacing[4]) },
  tool: { flex: 1, height: hit(NOTE_TOOL), alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  toolMark: { height: controlSize[20], alignItems: 'center', justifyContent: 'center' },
  toolNum: { fontFamily: fonts.sans600, fontSize: 14 },
  toolH: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 18 },
  toolB: { fontFamily: fonts.sans700, fontSize: 15, lineHeight: 18 },
  doneButton: { flex: 1.5, height: hit(NOTE_TOOL), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  doneText: { fontFamily: fonts.sans600, fontSize: 14 },
}));
