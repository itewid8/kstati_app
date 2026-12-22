// Панель дополнительных действий над текстом заметки.
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { numberOf, parseLine } from '@/lib/note';
import { inlineToHtml, stripInline } from '@/lib/noteHtml';
import { fonts, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import { NOTE_TYPE } from './NoteEditor';
import { NoteTable } from './NoteTable';

type Range = { start: number; end: number };
type Props = {
  editor: {
    read(): string;
    replace(text: string): void;
    selected(): Range & { text: string };
    link(text: string, url: string): void;
    mark(): void;
    undo(): void;
    redo(): void;
  };
  onClose: () => void;
  onSketch: () => void;
  canSketch: boolean;
};

const PREFIX = /^(?:#{1,3} |[-*] \[[ xX]\] ?|\d{1,3}[.)] |[-*•] |> ?)/;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };

/** Выделение в видимом тексте поля → позиции в разметке; конец на границе не захватывает следующую строку */
function toSource(text: string, picked: Range): Range {
  const rows: { at: number; from: number; skip: number; line: string; shown: string }[] = [];
  let code = false;
  let at = 0;
  let from = 0;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    // Строк «```» в поле нет
    if (/^```\s*$/.test(line)) code = !code;
    else {
      const skip = code ? 0 : (PREFIX.exec(line)?.[0] ?? '').length;
      const shown = code
        ? line
        : inlineToHtml(line.slice(skip)).replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot);/g, (_m, e: string) => ENTITY[e] ?? '');
      rows.push({ at, from, skip, line, shown });
      from += shown.length + 1;
    }
    at += raw.length + 1;
  }
  const place = (p: number) => {
    const r = rows.filter((x) => x.from <= p).pop();
    if (!r) return 0;
    let i = r.skip;
    for (const ch of r.shown.slice(0, p - r.from).split('')) i = r.line.indexOf(ch, i) + 1;
    return r.at + i;
  };
  const start = Math.max(0, Math.min(picked.start, picked.end));
  const end = Math.max(start, picked.start, picked.end);
  return { start: place(start), end: place(end > start && rows.some((r) => r.from === end) ? end - 1 : end) };
}

/** Код и таблицы: их строки не меняем */
function lockedLines(lines: string[]): boolean[] {
  let code = false;
  return lines.map((l) => {
    const fence = l.startsWith('```');
    const locked = fence || code || /^\s*\|/.test(l);
    if (fence) code = !code;
    return locked;
  });
}

function inspect(text: string, sel: Range) {
  const start = Math.max(0, Math.min(sel.start, sel.end, text.length));
  const end = Math.min(text.length, Math.max(start, sel.start, sel.end));
  const lines = text.split('\n');
  const row = (at: number) => text.slice(0, at).split('\n').length - 1;
  return { start, end, lines, a: row(start), b: row(end), locked: lockedLines(lines) };
}

const offset = (lines: string[], i: number) => lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0);

/** Полный веб-адрес: http(s), без пробелов и опасных знаков, с именем сайта */
function isWebUrl(value: string): boolean {
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\<>"]/.test(value)) return false;
  try {
    return !!new URL(value).hostname;
  } catch {
    return false;
  }
}

export function NoteTools({ editor, onClose, onSketch, canSketch }: Props) {
  const { c } = useTheme();
  const [view, setView] = useState<'menu' | 'link' | 'table' | 'sections'>('menu');
  // Номера строк свёрнутых заголовков
  const [folded, setFolded] = useState<number[]>([]);
  const [, refresh] = useState(0);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  // Поле под окном без фокуса: выделение ведём сами, чтобы пункт можно было двигать несколько раз
  const sel = useRef<Range | null>(null);
  const range = () => (sel.current ??= toSource(editor.read(), editor.selected()));
  const now = inspect(editor.read(), range());
  // Текст заменён из панели: выделение в поле уже не то, маркеру нужно новое
  const moved = useRef(false);
  const noMark = now.start === now.end || moved.current;
  const checks = now.lines.filter((_, i) => !now.locked[i]).map(parseLine).filter((b) => b.kind === 'check' && b.text.trim());

  // Уровень заголовка строки, 0 — не заголовок
  const levels = now.lines.map((l, i) => (now.locked[i] ? 0 : /^(#{1,3}) +\S/.exec(l)?.[1]?.length ?? 0));
  const outline = () => {
    const blocks = now.lines.map(parseLine);
    let hidden = 0;
    return now.lines.map((line, i) => {
      const level = levels[i] ?? 0;
      const block = blocks[i];
      if (!block || (hidden && (!level || level > hidden))) return null;
      const closed = folded.includes(i);
      hidden = level && closed ? level : 0;
      if (line.startsWith('```')) return null;
      if (level) {
        const name = stripInline(block.text).trim();
        return (
          <View key={i} style={s.section}>
            <Text accessibilityRole="header" style={[s.sectionText, level === 1 ? s.h1 : level === 2 ? s.h2 : s.h3, { color: c.text }]}>{name}</Text>
            <Pressable
              onPress={() => setFolded((f) => (closed ? f.filter((n) => n !== i) : [...f, i]))} style={s.arrow}
              accessibilityRole="button" accessibilityLabel={`${closed ? 'Развернуть' : 'Свернуть'} раздел «${name}»`} aria-expanded={!closed}
            >
              <Text style={[s.h2, { color: c.accent }]}>{closed ? '▸' : '▾'}</Text>
            </Pressable>
          </View>
        );
      }
      const raw = now.locked[i];
      const quote = !raw && line.startsWith('>');
      const mark = block.kind === 'check' ? (block.checked ? '☑ ' : '☐ ') : block.kind === 'number' ? `${numberOf(blocks, i)}. ` : block.kind === 'bullet' ? '• ' : '';
      const text = raw ? line : mark + stripInline(block.text.replace(quote ? /^> ?/ : /^$/, ''));
      return (
        <Text key={i} style={[s.body, raw && s.mono, !raw && block.bold && s.bold, quote && [s.quote, { borderColor: c.hairStrong }], { color: c.text }]}>{text || ' '}</Text>
      );
    });
  };

  const apply = (lines: string[], next: Range) => {
    sel.current = next;
    moved.current = true;
    editor.replace(lines.join('\n'));
    refresh((n) => n + 1);
  };
  const history = (run: () => void) => {
    run();
    sel.current = null;
    moved.current = true;
    refresh((n) => n + 1);
  };
  const indent = (add: boolean) => {
    const { lines, a, b, locked } = inspect(editor.read(), range());
    const next = lines.map((l, i) => {
      if (i < a || i > b || locked[i] || /^#{1,3} /.test(l)) return l;
      const p = PREFIX.exec(l)?.[0] ?? '';
      const rest = l.slice(p.length);
      return p + (add ? (rest.startsWith(' ') ? '  ' : '\u00a0\u00a0') + rest : rest.replace(/^[ \u00a0]{1,2}/, ''));
    });
    if (next.join('\n') === lines.join('\n')) return;
    apply(next, { start: offset(next, a), end: offset(next, b) + (next[b] ?? '').length });
  };
  const canMove = (d: -1 | 1, v = now) => {
    const to = d < 0 ? v.a - 1 : v.b + 1;
    const first = Math.min(v.a, to);
    return to >= 0 && to < v.lines.length && !v.locked.slice(first, Math.max(v.b, to) + 1).some(Boolean)
      && !(first === 0 && /^#{1,3} /.test(v.lines[0] ?? ''));
  };
  const move = (d: -1 | 1) => {
    const v = inspect(editor.read(), range());
    if (!canMove(d, v)) return;
    const next = [...v.lines];
    const block = next.splice(v.a, v.b - v.a + 1);
    next.splice(v.a + d, 0, ...block);
    const shift = offset(next, v.a + d) - offset(v.lines, v.a);
    apply(next, { start: v.start + shift, end: v.end + shift });
  };
  const openLink = () => {
    setLabel(editor.selected().text.replace(/\s+/g, ' ').trim());
    setUrl('');
    setError('');
    setView('link');
  };
  const insert = () => {
    const name = label.trim();
    if (!name || /[[\]\r\n]/.test(name)) return setError('Введите подпись без квадратных скобок');
    if (/\s/.test(url)) return setError('В адресе не должно быть пробелов');
    if (!isWebUrl(url)) return setError('Введите полный адрес: http:// или https:// и имя сайта');
    editor.link(name, url.replace(/\(/g, '%28').replace(/\)/g, '%29'));
    onClose();
  };
  const back = () => (view === 'menu' ? onClose() : setView('menu'));

  const button = (title: string, onPress: () => void, disabled = false, primary = false) => (
    <Pressable
      key={title} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [s.button, { backgroundColor: primary ? c.accent : c.alt, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Text style={[s.label, { color: primary ? c.bg : c.text }]}>{title}</Text>
    </Pressable>
  );
  const input = [s.input, { color: c.text, backgroundColor: c.alt, borderColor: c.muted }];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={back}>
      <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть панель" />
        <View style={[s.sheet, view === 'sections' && s.tall, { backgroundColor: c.bg }]} accessibilityViewIsModal>
          {view === 'table' ? (
            <NoteTable text={editor.read()} onSave={(text: string) => { editor.replace(text); onClose(); }} onCancel={() => setView('menu')} />
          ) : (
            <>
              <View style={s.head}>
                <Text style={[s.title, { color: c.text }]} accessibilityRole="header">{view === 'link' ? 'Вставить ссылку' : view === 'sections' ? 'Разделы' : 'Форматирование'}</Text>
                <Pressable onPress={back} style={s.close} accessibilityRole="button">
                  <Text style={[s.label, { color: c.accent }]}>{view === 'menu' ? 'Закрыть' : 'Назад'}</Text>
                </Pressable>
              </View>
              <ScrollView key={view} keyboardShouldPersistTaps="handled" contentContainerStyle={view === 'sections' ? undefined : s.grid}>
                {view === 'sections' ? outline() : view === 'link' ? (
                  <>
                    <TextInput style={input} value={label} onChangeText={setLabel} placeholder="Подпись" placeholderTextColor={c.muted} accessibilityLabel="Подпись ссылки" />
                    <TextInput
                      style={input} value={url} onChangeText={(v) => { setUrl(v); setError(''); }} placeholder="https://" placeholderTextColor={c.muted}
                      accessibilityLabel="Адрес ссылки" autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={insert}
                    />
                    {!!error && <Text style={[s.note, { color: c.red }]} accessibilityRole="alert">{error}</Text>}
                    {button('Вставить', insert, false, true)}
                  </>
                ) : (
                  <>
                    {button('Отменить', () => history(editor.undo))}
                    {button('Повторить', () => history(editor.redo))}
                    {button('Отступ −', () => indent(false))}
                    {button('Отступ +', () => indent(true))}
                    {button('Пункт выше', () => move(-1), !canMove(-1))}
                    {button('Пункт ниже', () => move(1), !canMove(1))}
                    {button('Маркер', editor.mark, noMark)}
                    {levels.some(Boolean) && button('Разделы', () => { setFolded([]); setView('sections'); })}
                    {button('Ссылка', openLink)}
                    {button('Таблица', () => setView('table'))}
                    {button('Зарисовка', onSketch, !canSketch)}
                    <Text style={[s.note, { color: c.muted }]}>
                      {checks.length ? `Отмечено: ${checks.filter((b) => b.checked).length} из ${checks.length}` : 'Галочек пока нет'}
                      {noMark ? '. Для маркера сначала выделите текст.' : '. Маркер не ставится там, где собьёт ссылку или стиль.'}
                    </Text>
                  </>
                )}
              </ScrollView>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  tall: { height: '85%' },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionText: { flex: 1 },
  arrow: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  h1: { fontFamily: fonts.sans700, fontSize: NOTE_TYPE.title, lineHeight: NOTE_TYPE.titleLine },
  h2: { fontFamily: fonts.sans700, fontSize: NOTE_TYPE.heading, lineHeight: NOTE_TYPE.headingLine },
  h3: { fontFamily: fonts.sans700, fontSize: NOTE_TYPE.subheading, lineHeight: NOTE_TYPE.line },
  body: { fontFamily: fonts.sans400, fontSize: NOTE_TYPE.body, lineHeight: NOTE_TYPE.line },
  bold: { fontFamily: fonts.sans700 },
  mono: { fontFamily: fonts.mono400, fontSize: NOTE_TYPE.mono },
  quote: { borderLeftWidth: 2, paddingLeft: 12 },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '85%', alignSelf: 'center', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  title: { flex: 1, fontSize: 18, fontWeight: '700' },
  close: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { flexGrow: 1, flexBasis: '45%', minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 8 },
  label: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  input: { width: '100%', minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  note: { width: '100%', fontSize: 14, paddingVertical: 4 },
});
