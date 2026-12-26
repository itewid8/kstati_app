/**
 * Редактор заметки — как «Заметки» на iPhone: одно нативное поле (react-native-enriched-html) на весь текст,
 * поэтому курсор, лупа, выделение через строки, перетаскивание курсора по пробелу и вставка — системные.
 *  NoteEditor  — поле: стили текста (название 24/28, заголовок 19/24, подзаголовок 16 полужирный,
 *                текст 15 с интервалом 22, моноширинный 14), чек-лист, списки, цитата, ссылки; в HTML ⇄ текст заметки (lib/noteHtml).
 *  NoteToolbar — панель над клавиатурой: Aa (стили), чек-лист, список, нумерованный список, ГОТОВО;
 *                по Aa над ней — стили абзаца и начертания (Ж, К, Ч, З), цитата.
 * Основной шрифт приложения.
 */
import { useNoteFolds } from './noteFolds';
import { useUiScale, Text } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import { scaleFont, scaleSpace } from '@/lib/uiScale';
import { createElement, forwardRef, memo, useCallback, useId, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  EnrichedTextInput,
  type EnrichedTextInputInstance,
  type HtmlStyle,
  type OnChangeStateEvent,
  type TextShortcut,
} from 'react-native-enriched-html';
import { htmlToNote, listExit, noteToHtml, safeHref, stripInline } from '@/lib/noteHtml';
import { Icon, fonts, size as S, type as T, useInputColors, useTheme } from '@/ui';
import { radius, spacing, controlSize } from '@/ui/tokens';


/** Размеры стилей заметки: ритм «Заметок», крупность — наша */
export const NOTE_TYPE = { title: 24, titleLine: 28, heading: 19, headingLine: 24, subheading: 16, body: 15, line: 22, mono: 14 } as const;

const HISTORY_LIMIT = 50;
/** Правки чаще этого (мс) — один шаг истории */
const HISTORY_PAUSE = 700;
/** Сколько ждать ответное событие setValue, мс */
const MIRROR_WAIT = 1000;
/** Сравнение без пробелов и пустых строк: поле может нормализовать их по-своему */
const loose = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Фон маркера (<code> внутри строки): полупрозрачный — читается в обеих темах */
const MARKER_BG = 'rgba(255,204,0,0.35)';
const noTicks = (s: string) => loose(s.replace(/`/g, ''));
const CHECK_MARK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M5 10.5l3.2 3.2L15 7' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

export type NoteSelection = { start: number; end: number; text: string };
type Mirror = { text: string; notify: boolean; until: number };

/** Как в «Заметках»: «- » и «* » — список, «1. » — нумерованный, «[] » — чек-лист, «> » — цитата */
const SHORTCUTS: TextShortcut[] = [
  { trigger: '- ', style: 'unordered_list' },
  { trigger: '* ', style: 'unordered_list' },
  { trigger: '1. ', style: 'ordered_list' },
  { trigger: '[] ', style: 'checkbox_list' },
  { trigger: '> ', style: 'blockquote' },
];

/** Что включено там, где курсор: стиль абзаца и начертания */
export type NoteFormat = {
  block: 'title' | 'heading' | 'subheading' | 'body' | 'mono';
  check: boolean;
  bullet: boolean;
  number: boolean;
  quote: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
};

export const NO_FORMAT: NoteFormat = {
  block: 'body',
  check: false,
  bullet: false,
  number: false,
  quote: false,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
};

export type NoteTool = 'title' | 'heading' | 'subheading' | 'body' | 'mono' | 'check' | 'bullet' | 'number' | 'quote' | 'bold' | 'italic' | 'underline' | 'strike';

export type NoteEditorHandle = {
  focus: () => void;
  blur: () => void;
  /** Заменить текст (вернуть сохранённое) */
  setText: (text: string) => void;
  apply: (tool: NoteTool) => void;
  /** Текущий текст заметки */
  read: () => string;
  /** Заменить текст как правку: с onChange и шагом истории */
  replace: (text: string) => void;
  selected: () => NoteSelection;
  /** Поставить или снять маркер на выделении */
  mark: () => void;
  /** Ссылка на месте выделения */
  link: (text: string, url: string) => void;
  undo: () => void;
  redo: () => void;
};

type Props = {
  /** Текст заметки при открытии (дальше поле само хранит текст) */
  initial: string;
  editable: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** Новый текст заметки — после каждой правки */
  onChange?: (text: string) => void;
  onFormat?: (format: NoteFormat) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Свёрнутые разделы по названию и нажатие на стрелку раздела */
  folds?: readonly string[];
  onFold?: (section: string) => void;
  /** Снизу внутри поля: под панелью и клавиатурой текст не прячется */
  bottomInset?: number;
};

const formatOf = (s: OnChangeStateEvent): NoteFormat => ({
  block: s.h1.isActive ? 'title' : s.h2.isActive ? 'heading' : s.h3.isActive ? 'subheading' : s.codeBlock.isActive ? 'mono' : 'body',
  check: s.checkboxList.isActive,
  bullet: s.unorderedList.isActive,
  number: s.orderedList.isActive,
  quote: s.blockQuote.isActive,
  bold: s.bold.isActive,
  italic: s.italic.isActive,
  underline: s.underline.isActive,
  strike: s.strikeThrough.isActive,
});

const NO_FOLDS: readonly string[] = [];

export const NoteEditor = memo(
  forwardRef<NoteEditorHandle, Props>(function NoteEditor(props, ref) {
    const { initial, editable, autoFocus, placeholder, onChange, onFormat, onFocus, onBlur, bottomInset = 0, folds = NO_FOLDS, onFold } = props;
    const { c, dark, person } = useTheme();
    const ic = useInputColors();
    const input = useRef<EnrichedTextInputInstance>(null);
    const format = useRef<NoteFormat>(NO_FORMAT);
    const [defaultValue] = useMemoOnce(() => noteToHtml(initial));
    // Текст до последней правки: по нему видно Enter в пустом пункте списка
    const last = useRef(initial);
    const changed = useRef(onChange);
    changed.current = onChange;
    const selection = useRef<NoteSelection>({ start: 0, end: 0, text: '' });
    // Маркер только что переключён: текст до него и выделение
    const marking = useRef<{ text: string; start: number; end: number; until: number } | null>(null);
    const history = useRef<{ undo: string[]; redo: string[]; at: number }>({ undo: [], redo: [], at: 0 });
    // Значения, поставленные кодом: их события — не правки человека
    const [mirrors] = useMemoOnce<{ list: Mirror[] }>(() => ({
      list: [{ text: initial, notify: true, until: Date.now() + 3 * MIRROR_WAIT }],
    }));

    const show = useCallback(
      (text: string, notify = false) => {
        if (!input.current) return;
        mirrors.list.push({ text, notify, until: Date.now() + MIRROR_WAIT });
        input.current.setValue(noteToHtml(text));
      },
      [mirrors],
    );
    const record = useCallback((prev: string, next: string) => {
      const h = history.current;
      const now = Date.now();
      if (!h.undo.length || now - h.at > HISTORY_PAUSE || Math.abs(next.length - prev.length) > 1) {
        h.undo.push(prev);
        if (h.undo.length > HISTORY_LIMIT) h.undo.shift();
      }
      h.redo = [];
      h.at = now;
    }, []);
    const step = useCallback(
      (back: boolean) => {
        const h = history.current;
        const text = (back ? h.undo : h.redo).pop();
        if (text === undefined) return;
        (back ? h.redo : h.undo).push(last.current);
        h.at = 0;
        last.current = text;
        changed.current?.(text);
        show(text);
      },
      [show],
    );

    useImperativeHandle(
      ref,
      () => ({
        focus: () => input.current?.focus(),
        blur: () => input.current?.blur(),
        setText: (text) => {
          history.current = { undo: [], redo: [], at: 0 };
          last.current = text;
          show(text, true);
        },
        read: () => last.current,
        replace: (text) => {
          if (!editable || text === last.current) return;
          history.current.at = 0;
          record(last.current, text);
          history.current.at = 0;
          last.current = text;
          changed.current?.(text);
          show(text);
        },
        selected: () => ({ ...selection.current }),
        link: (text, url) => {
          const href = url.trim();
          if (!editable || !safeHref(href)) return;
          const { start, end, text: picked } = selection.current;
          history.current.at = 0;
          input.current?.setLink(start, end, text || picked || href, href);
        },
        mark: () => {
          const el = input.current;
          const { start, end, text: picked } = selection.current;
          if (!editable || !el || start === end || picked.includes('`')) return;
          history.current.at = 0;
          marking.current = { text: last.current, start, end, until: Date.now() + MIRROR_WAIT };
          el.setSelection(start, end);
          el.toggleInlineCode();
          el.setSelection(start, end);
        },
        undo: () => {
          if (editable) step(true);
        },
        redo: () => {
          if (editable) step(false);
        },
        apply: (tool) => {
          const el = input.current;
          if (!el) return;
          const f = format.current;
          switch (tool) {
            case 'title':
              return el.toggleH1();
            case 'heading':
              return el.toggleH2();
            case 'subheading':
              return el.toggleH3();
            case 'mono':
              return el.toggleCodeBlock();
            case 'body':
              // «Текст» — снять стиль абзаца, который сейчас включён
              if (f.block === 'title') el.toggleH1();
              else if (f.block === 'heading') el.toggleH2();
              else if (f.block === 'subheading') el.toggleH3();
              else if (f.block === 'mono') el.toggleCodeBlock();
              return;
            case 'check':
              return el.toggleCheckboxList(false);
            case 'bullet':
              return el.toggleUnorderedList();
            case 'number':
              return el.toggleOrderedList();
            case 'quote':
              return el.toggleBlockQuote();
            case 'bold':
              return el.toggleBold();
            case 'italic':
              return el.toggleItalic();
            case 'underline':
              return el.toggleUnderline();
            case 'strike':
              return el.toggleStrikeThrough();
          }
        },
      }),
      [editable, record, show, step],
    );

    const scale = useUiScale();
    const htmlStyle = useMemo<HtmlStyle>(
      () => ({
        h1: { fontSize: scaleFont(NOTE_TYPE.title, scale), bold: true },
        h2: { fontSize: scaleFont(NOTE_TYPE.heading, scale), bold: true },
        h3: { fontSize: scaleFont(NOTE_TYPE.subheading, scale), bold: true },
        blockquote: { borderColor: c.hairStrong, borderWidth: 2, gapWidth: 12, color: c.text },
        codeblock: { color: c.text, backgroundColor: c.panel },
        code: { color: c.text, backgroundColor: MARKER_BG },
        a: { color: person('blue'), textDecorationLine: 'underline' },
        ol: { gapWidth: scaleSpace(10, scale), marginLeft: 0, markerColor: c.muted },
        ul: { bulletColor: c.muted, bulletSize: 6, marginLeft: 0, gapWidth: scaleSpace(22, scale) },
        ulCheckbox: { boxSize: Math.max(16, scaleSpace(18, scale)), gapWidth: scaleSpace(10, scale), marginLeft: 0, boxColor: c.text },
      }),
      [c, person, scale],
    );

    const onChangeHtml = useCallback(
      (e: { nativeEvent: { value: string } }) => {
        const next = htmlToNote(e.nativeEvent.value);
        const now = Date.now();
        const waiting = mirrors.list.filter((m) => m.until > now);
        const found = waiting.findIndex((m) => loose(m.text) === loose(next));
        const mirror = waiting[found];
        mirrors.list = mirror ? waiting.slice(found + 1) : [];
        if (mirror) {
          // Запоздалое событие: в поле уже поставлен более новый текст
          if (mirrors.list.length) return;
          last.current = next;
          if (mirror.notify || next !== mirror.text) onChange?.(next);
          return;
        }
        const marked = marking.current;
        marking.current = null;
        if (next === last.current) return;
        // Если редактор не смог применить маркер, следующее событие может быть обычным вводом.
        if (marked && marked.until > now && noTicks(next) !== noTicks(marked.text)
          && stripInline(next) === stripInline(marked.text)) {
          // Маркер сбил ссылку или начертание — вернуть как было
          show(marked.text);
          input.current?.setSelection(marked.start, marked.end);
          return;
        }
        const exit = listExit(last.current, next);
        if (exit && input.current) {
          // Enter в пустом пункте — выход из списка (как на iPhone): пункт становится обычной строкой
          record(last.current, exit.text);
          last.current = exit.text;
          onChange?.(exit.text);
          show(exit.text);
          input.current.setSelection(exit.at, exit.at);
          return;
        }
        record(last.current, next);
        last.current = next;
        onChange?.(next);
      },
      [mirrors, onChange, record, show],
    );
    const onChangeSelection = useCallback((e: { nativeEvent: NoteSelection }) => {
      const { start, end, text } = e.nativeEvent;
      selection.current = { start, end, text };
    }, []);
    const onChangeState = useCallback(
      (e: { nativeEvent: OnChangeStateEvent }) => {
        format.current = formatOf(e.nativeEvent);
        onFormat?.(format.current);
      },
      [onFormat],
    );

    const scope = `note-${useId().replace(/\W/g, '')}`;
    useNoteFolds(scope, folds, onFold, { text: c.text, font: fonts.mono600 });
    const webCss = useMemo(() => {
      const root = `#${scope} .tiptap`;
      const items = [`${root} li[data-type=taskItem]`, `${root} li[data-checked]`];
      const each = (tail: string) => items.map((i) => i + tail).join(',');
      const line = Math.round(scaleFont(NOTE_TYPE.line, scale));
      const box = Math.max(16, scaleSpace(18, scale));
      return [
        `${root} :is(h1,h2,h3){font-family:${fonts.sans700};font-weight:400}`,
        `${root} h1{line-height:${Math.round(scaleFont(NOTE_TYPE.titleLine, scale))}px;letter-spacing:-.04em;margin:0 0 ${scaleSpace(6, scale)}px}`,
        // Раздел отделяет линия над названием
        `${root} :is(h2,h3){display:flex;align-items:center;gap:10px;box-sizing:border-box;min-height:${scaleSpace(36, scale)}px;letter-spacing:-.03em;margin:${scaleSpace(10, scale)}px 0 2px;border-top:1.5px solid ${c.border}}`,
        // Номера и маркеры — от левого поля, как в согласованном макете
        `${root} ol>li::before{text-align:left;font-family:${fonts.mono400}}`,
        `${root} ul:not([data-type])>li::before{content:"–";width:auto;height:auto;background:none;border-radius:0;top:0;transform:none;left:0;color:${c.muted};font-family:${fonts.mono400}}`,
        `${each('')}{padding:${scaleSpace(4, scale)}px 0}`,
        `${items.map((i) => `${i}[data-checked=true]>div`).join(',')}{color:${c.muted}}`,
        `${root} :is(h2,h3){line-height:${Math.round(scaleFont(NOTE_TYPE.headingLine, scale))}px}`,
        `${root} :not(pre):not(codeblock)>code{color:${c.text};background-color:${MARKER_BG};font-family:inherit;font-size:inherit;border-radius:0;-webkit-box-decoration-break:clone;box-decoration-break:clone}`,
        `${each('')}{display:flex;align-items:flex-start;text-decoration:none}`,
        `${each('>div p')}{text-decoration:none}`,
        `${items.map((i) => `${i}[data-checked=true]>div p`).join(',')}{text-decoration:line-through}`,
        `${each('>label')}{display:flex;align-items:center;flex:none;height:${line}px;top:0}`,
        `${each('>div')}{flex:1;min-width:0;text-decoration:none}`,
        `${each(' input[type=checkbox]')}{appearance:none;-webkit-appearance:none;box-sizing:border-box;flex:none;width:${box}px;height:${box}px;margin:0;border:1.5px solid ${c.text};border-radius:0;background:transparent center/100% no-repeat;background-origin:border-box;cursor:pointer}`,
        `${each(' input[type=checkbox]:checked')}{border-color:${c.success};background-color:${c.success};background-image:${dark ? CHECK_MARK.replace(/white|%23fff(?:fff)?/gi, encodeURIComponent(c.bg)) : CHECK_MARK}}`,
      ].join('\n');
    }, [c, dark, scale, scope]);

    const field = (
      <EnrichedTextInput
        ref={input}
        defaultValue={defaultValue}
        editable={editable}
        autoFocus={autoFocus}
        placeholder={placeholder}
        placeholderTextColor={c.faint}
        cursorColor={ic.cursorColor}
        selectionColor={ic.selectionColor}
        autoCapitalize="sentences"
        htmlStyle={htmlStyle}
        textShortcuts={SHORTCUTS}
        mentionIndicators={[]}
        scrollEnabled
        onChangeHtml={onChangeHtml}
        onChangeState={onChangeState}
        onChangeSelection={onChangeSelection}
        onFocus={onFocus}
        onBlur={onBlur}
        style={{ ...INPUT, fontSize: scaleFont(NOTE_TYPE.body, scale), lineHeight: Math.round(scaleFont(NOTE_TYPE.line, scale)), color: c.text, paddingBottom: bottomInset, fontFamily: fonts.sans400 }}
      />
    );
    if (Platform.OS !== 'web') return field;
    return (
      <View nativeID={scope} style={WEB_WRAP}>
        {createElement('style', null, webCss)}
        {field}
      </View>
    );
  }),
);

/** Значение, посчитанное один раз при первом рисовании */
function useMemoOnce<V>(make: () => V): [V] {
  const box = useRef<{ v: V } | null>(null);
  if (!box.current) box.current = { v: make() };
  return [box.current.v];
}

/* ---------- Панель над клавиатурой ---------- */

type ToolbarProps = {
  /** Фото с устройства; без него кнопки нет */
  onPhoto?: () => void;
  format: NoteFormat;
  /** Открыта панель стилей (Aa) */
  stylesOpen: boolean;
  onToggleStyles: () => void;
  /** Инструменты заметки (⋯); без него кнопки нет */
  onExtras?: () => void;
  onTool: (tool: NoteTool) => void;
  onDone: () => void;
};

const BLOCKS: ReadonlyArray<{ key: NoteFormat['block']; label: string }> = [
  { key: 'title', label: 'Название' },
  { key: 'heading', label: 'Заголовок' },
  { key: 'subheading', label: 'Подзаголовок' },
  { key: 'body', label: 'Текст' },
  { key: 'mono', label: 'Моно' },
];

const MARKS: ReadonlyArray<{ key: 'bold' | 'italic' | 'underline' | 'strike' | 'quote'; label: string; glyph: string }> = [
  { key: 'bold', label: 'Жирный', glyph: 'Ж' },
  { key: 'italic', label: 'Курсив', glyph: 'К' },
  { key: 'underline', label: 'Подчёркнутый', glyph: 'Ч' },
  { key: 'strike', label: 'Зачёркнутый', glyph: 'З' },
  { key: 'quote', label: 'Цитата', glyph: '❝' },
];

/** Панель: Aa, чек-лист, список, номера и ГОТОВО; по Aa сверху — стили абзаца и начертания */
export const NoteToolbar = memo(function NoteToolbar({ format, stylesOpen: open, onToggleStyles, onExtras, onPhoto, onTool, onDone }: ToolbarProps) {
  const { c } = useTheme();
  const s = useToolbarStyles();
  const cell = (on: boolean) => [s.tool, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }];
  const ink = (on: boolean) => (on ? c.bg : c.text);
  return (
    <View style={[s.wrap, { borderColor: c.border }]}>
      {open ? (
        <View style={s.panel}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={[s.blocks, { borderColor: c.border }]} contentContainerStyle={s.blocksRow}>
            {BLOCKS.map((b, i) => {
              const on = format.block === b.key;
              return (
                <Pressable
                  key={b.key}
                  accessibilityRole="button"
                  accessibilityLabel={b.label}
                  accessibilityState={{ selected: on }}
                  onPress={() => onTool(b.key)}
                  style={[cell(on), s.blockCell, i === 0 && s.first]}
                >
                  <Text numberOfLines={1} style={[blockText[b.key], { color: ink(on) }]}>
                    {b.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[s.row, { borderColor: c.border }]}>
            {MARKS.map((m, i) => {
              const on = format[m.key];
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  accessibilityLabel={m.label}
                  accessibilityState={{ selected: on }}
                  onPress={() => onTool(m.key)}
                  style={[cell(on), s.styleCell, i === 0 && s.first]}
                >
                  <Text style={[markText[m.key], { color: ink(on) }]}>{m.glyph}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <View style={[s.row, { borderColor: c.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Стили текста"
          accessibilityState={{ expanded: open }}
          onPress={onToggleStyles}
          style={[cell(open), s.main, s.first]}
        >
          <Text style={[s.aa, { color: ink(open) }]}>Aa</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Чек-лист" accessibilityState={{ selected: format.check }} onPress={() => onTool('check')} style={[cell(format.check), s.main]}>
          <Icon name="checklist" size={20} color={ink(format.check)} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Список" accessibilityState={{ selected: format.bullet }} onPress={() => onTool('bullet')} style={[cell(format.bullet), s.main]}>
          <Icon name="bullets" size={20} color={ink(format.bullet)} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Нумерованный список"
          accessibilityState={{ selected: format.number }}
          onPress={() => onTool('number')}
          style={[cell(format.number), s.main]}
        >
          <Text style={[s.num, { color: ink(format.number) }]}>1.</Text>
        </Pressable>
        {onPhoto ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Добавить фото" onPress={onPhoto} style={[cell(false), s.main]}>
            <Icon name="photo" size={20} color={ink(false)} />
          </Pressable>
        ) : null}
        {onExtras ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Инструменты заметки" onPress={onExtras} style={[cell(false), s.main]}>
            <Icon name="dots" size={20} color={ink(false)} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={onDone} style={[cell(true), s.done]}>
          <Text numberOfLines={1} style={[T.action, { color: c.bg }]}>Готово</Text>
        </Pressable>
      </View>
    </View>
  );
});

const blockText = StyleSheet.create({
  title: { fontFamily: fonts.sans600, fontSize: 14 },
  heading: { fontFamily: fonts.sans600, fontSize: 13 },
  subheading: { fontFamily: fonts.sans500, fontSize: 13 },
  body: { fontFamily: fonts.sans500, fontSize: 13 },
  mono: { fontFamily: fonts.sans500, fontSize: 13 },
});

const markText = StyleSheet.create({
  bold: { fontFamily: fonts.sans700, fontSize: 16 },
  italic: { fontFamily: fonts.sans400, fontSize: 16, fontStyle: 'italic' },
  underline: { fontFamily: fonts.sans400, fontSize: 16, textDecorationLine: 'underline' },
  strike: { fontFamily: fonts.sans400, fontSize: 16, textDecorationLine: 'line-through' },
  quote: { fontFamily: fonts.sans700, fontSize: 16 },
});

const useToolbarStyles = createDensityStyles(({ px, noteTool }) => StyleSheet.create({
  wrap: { borderBottomWidth: S.border },
  panel: {},
  row: { height: noteTool, flexDirection: 'row', borderTopWidth: S.border },
  blocks: { height: noteTool, flexGrow: 0, borderTopWidth: S.border },
  blocksRow: { flexGrow: 1 },
  tool: { alignSelf: 'stretch', borderLeftWidth: S.border, alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  first: { borderLeftWidth: 0 },
  blockCell: { flexGrow: 1, borderRadius: radius.compact, paddingHorizontal: px(spacing[10]) },
  styleCell: { borderRadius: radius.compact, flex: 1 },
  main: { flex: 1, minWidth: 0 },
  done: { flex: 1.9, minWidth: controlSize[60] },
  aa: { fontFamily: fonts.sans700, fontSize: 16 },
  num: { fontFamily: fonts.sans700, fontSize: 16 },
}));

/** Поле: стиль — простым объектом (у EnrichedTextInput свой тип стиля, без массивов) */
const INPUT = { flex: 1, paddingTop: 4 } as const;
const WEB_WRAP = { flex: 1, minHeight: 0 } as const;
