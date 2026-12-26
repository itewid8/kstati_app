import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { fonts, PushButton, size as S, type as T, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import { spacing, controlSize, radius } from '@/ui/tokens';

// Редактирование таблицы в заметке.
type Grid = { rows: string[][]; sep: string[] | null };
type Table = Grid & { start: number; end: number };
const NEW = -1;

function parseRow(line: string): string[] | null {
  const s = line.trim();
  if (s.length < 2 || !s.startsWith('|')) return null;
  const cells: string[] = [];
  let cell = '';
  for (let i = 1; i < s.length; i++) {
    const ch = s.charAt(i);
    if (ch === '\\' && s.charAt(i + 1) === '|') {
      cell += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  return cell === '' && cells.length > 0 ? cells : null;
}

const pad = (row: string[], width: number, fill: string) =>
  [...row, ...Array<string>(Math.max(0, width - row.length)).fill(fill)];

function findTables(text: string): Table[] {
  const lines = text.split('\n');
  const found: Table[] = [];
  let fence = '';
  let start = 0;
  let block: string[][] = [];
  const flush = () => {
    const width = Math.max(0, ...block.map((r) => r.length));
    const second = block[1];
    const sep = second?.every((c) => /^:?-+:?$/.test(c)) ? second : null;
    const even = block.length > 1 && width > 1 && block.every((r) => r.length === width);
    if (sep || even) {
      found.push({
        start, end: start + block.length,
        rows: block.filter((_, i) => !sep || i !== 1).map((r) => pad(r, width, '')),
        sep: sep ? pad(sep, width, '---') : null,
      });
    }
    block = [];
  };
  lines.forEach((line, i) => {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    const row = fence || mark ? null : parseRow(line);
    if (row) {
      if (!block.length) start = i;
      block.push(row);
    } else flush();
    if (fence) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = '';
    } else if (mark) fence = mark;
  });
  flush();
  return found;
}

function toLines({ rows, sep }: Grid): string[] {
  const out = rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
  if (sep) out.splice(1, 0, `| ${sep.join(' | ')} |`);
  return out;
}

function applyTables(text: string, tables: Table[], drafts: Record<number, Grid>, added: Grid | undefined, removed?: number) {
  const lines = text.split('\n');
  for (let i = tables.length - 1; i >= 0; i--) {
    const table = tables[i];
    const draft = drafts[i];
    if (!table || (!draft && i !== removed)) continue;
    const first = lines[table.start] ?? '';
    const last = lines[table.end - 1] ?? '';
    const indent = /^\s*/.exec(first)?.[0] ?? '';
    const next = i === removed || !draft ? [] : toLines(draft);
    lines.splice(table.start, table.end - table.start, ...next.map((l, n) =>
      indent + l + ((n === next.length - 1 ? last : first).endsWith('\r') ? '\r' : '')));
  }
  const body = lines.join('\n');
  if (!added) return body;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = !body || /\n\r?\n$/.test(body) ? '' : body.endsWith('\n') ? eol : eol + eol;
  return body + gap + toLines(added).join(eol);
}

function Button({ title, label, disabled, selected, primary, onPress }: {
  title: string; label?: string; disabled?: boolean; selected?: boolean; primary?: boolean; onPress: () => void;
}) {
  return <PushButton label={title} name={label} disabled={disabled} selected={selected} kind={primary ? 'primary' : 'plain'} onPress={onPress} style={title === '×' ? undefined : styles.button} />;
}

export function NoteTable({ text, onSave, onCancel }: {
  text: string; onSave: (text: string) => void; onCancel: () => void;
}) {
  const { c } = useTheme();
  const [source] = useState(text);
  const [tables] = useState(() => findTables(text));
  const [active, setActive] = useState(tables.length ? 0 : NEW);
  const [drafts, setDrafts] = useState<Record<number, Grid>>({});
  const grid: Grid = drafts[active] ?? tables[active]
    ?? { rows: [['', ''], ['', '']], sep: ['---', '---'] };
  const width = grid.rows[0]?.length ?? 0;
  const min = grid.sep ? 1 : 2;
  const stale = text !== source;

  const edit = (rows: string[][], sep = grid.sep) =>
    setDrafts((all) => ({ ...all, [active]: { rows, sep } }));
  const setCell = (row: number, col: number, value: string) =>
    edit(grid.rows.map((r, y) => y === row
      ? r.map((c, x) => x === col ? value.replace(/[\r\n]+/g, ' ') : c) : r));
  const dropColumn = (col: number) => {
    const keep = (_: string, x: number) => x !== col;
    edit(grid.rows.map((r) => r.filter(keep)), grid.sep?.filter(keep) ?? null);
  };
  const save = () => {
    const next = applyTables(source, tables, drafts, active === NEW ? grid : drafts[NEW]);
    if (next === source) onCancel();
    else onSave(next);
  };

  return (
    <View style={styles.panel}>
      <Text accessibilityRole='header' style={[T.h2, { color: c.text }]}>Таблица</Text>
      {tables.length > 0 && (
        <View style={styles.actions}>
          {tables.map((table, i) => (
            <Button key={table.start} title={`${i + 1}. ${(table.rows[0]?.find(Boolean) ?? 'Таблица').slice(0, 20)}`}
              label={`Править таблицу ${i + 1}`} selected={active === i} onPress={() => setActive(i)} />
          ))}
          <Button title='+ Новая' label='Новая таблица в конце заметки'
            selected={active === NEW} onPress={() => setActive(NEW)} />
        </View>
      )}
      <ScrollView key={active} horizontal nestedScrollEnabled keyboardShouldPersistTaps='handled' style={styles.scroll}>
        <View>
          <View style={styles.row}>
            <View style={styles.corner} />
            {Array.from({ length: width }, (_, x) => (
              <View key={x} style={styles.column}>
                <Button title='×' label={`Удалить столбец ${x + 1}`}
                  disabled={width <= min} onPress={() => dropColumn(x)} />
              </View>
            ))}
          </View>
          {grid.rows.map((row, y) => (
            <View key={y} style={styles.row}>
              <View style={styles.corner}>
                <Button title='×' label={`Удалить строку ${y + 1}`}
                  disabled={grid.rows.length <= min} onPress={() => edit(grid.rows.filter((_, i) => i !== y))} />
              </View>
              {row.map((cell, x) => (
                <TextInput key={x} value={cell} onChangeText={(value) => setCell(y, x, value)}
                  accessibilityLabel={`Строка ${y + 1}, столбец ${x + 1}`}
                  style={[styles.cell, { color: c.text, backgroundColor: c.panel, borderColor: c.hair, fontFamily: grid.sep && y === 0 ? fonts.sans600 : fonts.sans400 }]} />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.actions}>
        <Button title='+ Строка' label='Добавить строку'
          onPress={() => edit([...grid.rows, Array<string>(width).fill('')])} />
        <Button title='+ Столбец' label='Добавить столбец'
          onPress={() => edit(grid.rows.map((r) => [...r, '']), grid.sep ? [...grid.sep, '---'] : null)} />
        {active !== NEW && (
          <Button title='Удалить таблицу' disabled={stale}
            onPress={() => onSave(applyTables(source, tables, drafts, drafts[NEW], active))} />
        )}
      </View>
      {stale && (
        <Text accessibilityRole='alert' style={[styles.label, { color: c.red }]}>
          Заметка изменилась. Закройте таблицу и откройте снова.
        </Text>
      )}
      <View style={styles.actions}>
        <Button title='Отмена' onPress={onCancel} />
        <Button title='Сохранить' primary disabled={stale} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { width: '100%', minWidth: 0, gap: spacing[12] },
  label: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  scroll: { width: '100%', flexGrow: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[8] },
  row: { flexDirection: 'row' },
  corner: { width: controlSize[48], paddingRight: spacing[4] },
  column: { width: 132, paddingHorizontal: spacing[2], paddingBottom: spacing[4] },
  button: { borderRadius: radius.control, flexGrow: 1 },
  cell: { width: 132, minHeight: controlSize[44], paddingHorizontal: spacing[8], paddingVertical: spacing[8], borderWidth: S.border, fontSize: 16 },
});
