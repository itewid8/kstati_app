import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';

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

// Имена токенов темы могут отличаться, серый читается на любом фоне.
function pick(theme: unknown, names: string[]): string {
  const root = (theme ?? {}) as Record<string, unknown>;
  for (const source of [root.colors, root.c, root.theme, root]) {
    if (!source || typeof source !== 'object') continue;
    for (const name of names) {
      const value = (source as Record<string, unknown>)[name];
      if (typeof value === 'string') return value;
    }
  }
  return '#808080';
}

function Button({ title, label, color, border, disabled = false, selected, onPress }: {
  title: string; label?: string; color: string; border: string;
  disabled?: boolean; selected?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole='button' accessibilityLabel={label ?? title}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      style={[styles.button, { borderColor: selected ? color : border, borderWidth: selected ? 2 : 1, opacity: disabled ? 0.4 : 1 }]}
    >
      <Text style={[styles.label, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function NoteTable({ text, onSave, onCancel }: {
  text: string; onSave: (text: string) => void; onCancel: () => void;
}) {
  const theme: unknown = useTheme();
  const color = pick(theme, ['text', 'ink', 'foreground', 'fg']);
  const border = pick(theme, ['border', 'line', 'separator']);
  const [source] = useState(text);
  const [tables] = useState(() => findTables(text));
  const [active, setActive] = useState(tables.length ? 0 : NEW);
  const [drafts, setDrafts] = useState<Record<number, Grid>>({});
  const grid: Grid = drafts[active] ?? tables[active]
    ?? { rows: [['', ''], ['', '']], sep: ['---', '---'] };
  const width = grid.rows[0]?.length ?? 0;
  const min = grid.sep ? 1 : 2;
  const stale = text !== source;
  const paint = { color, border };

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
      <Text accessibilityRole='header' style={[styles.title, { color }]}>Таблица</Text>
      {tables.length > 0 && (
        <View style={styles.actions}>
          {tables.map((table, i) => (
            <Button key={table.start} {...paint} title={`${i + 1}. ${(table.rows[0]?.find(Boolean) ?? 'Таблица').slice(0, 20)}`}
              label={`Править таблицу ${i + 1}`} selected={active === i} onPress={() => setActive(i)} />
          ))}
          <Button {...paint} title='+ Новая' label='Новая таблица в конце заметки'
            selected={active === NEW} onPress={() => setActive(NEW)} />
        </View>
      )}
      <ScrollView key={active} horizontal nestedScrollEnabled keyboardShouldPersistTaps='handled' style={styles.scroll}>
        <View>
          <View style={styles.row}>
            <View style={styles.corner} />
            {Array.from({ length: width }, (_, x) => (
              <View key={x} style={styles.column}>
                <Button {...paint} title='×' label={`Удалить столбец ${x + 1}`}
                  disabled={width <= min} onPress={() => dropColumn(x)} />
              </View>
            ))}
          </View>
          {grid.rows.map((row, y) => (
            <View key={y} style={styles.row}>
              <View style={styles.corner}>
                <Button {...paint} title='×' label={`Удалить строку ${y + 1}`}
                  disabled={grid.rows.length <= min} onPress={() => edit(grid.rows.filter((_, i) => i !== y))} />
              </View>
              {row.map((cell, x) => (
                <TextInput key={x} value={cell} onChangeText={(value) => setCell(y, x, value)}
                  accessibilityLabel={`Строка ${y + 1}, столбец ${x + 1}`}
                  style={[styles.cell, { color, borderColor: border, fontWeight: grid.sep && y === 0 ? '600' : '400' }]} />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.actions}>
        <Button {...paint} title='+ Строка' label='Добавить строку'
          onPress={() => edit([...grid.rows, Array<string>(width).fill('')])} />
        <Button {...paint} title='+ Столбец' label='Добавить столбец'
          onPress={() => edit(grid.rows.map((r) => [...r, '']), grid.sep ? [...grid.sep, '---'] : null)} />
        {active !== NEW && (
          <Button {...paint} title='Удалить таблицу' disabled={stale}
            onPress={() => onSave(applyTables(source, tables, drafts, drafts[NEW], active))} />
        )}
      </View>
      {stale && (
        <Text accessibilityRole='alert' style={[styles.label, { color }]}>
          Заметка изменилась. Закройте таблицу и откройте снова.
        </Text>
      )}
      <View style={styles.actions}>
        <Button {...paint} title='Отмена' onPress={onCancel} />
        <Button {...paint} title='Сохранить' disabled={stale} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { width: '100%', minWidth: 0, gap: 12 },
  title: { fontSize: 18, fontWeight: '600' },
  label: { fontSize: 15 },
  scroll: { width: '100%', flexGrow: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row' },
  corner: { width: 48, paddingRight: 4 },
  column: { width: 132, paddingHorizontal: 2, paddingBottom: 4 },
  button: { minHeight: 44, minWidth: 44, maxWidth: '100%', paddingHorizontal: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cell: { width: 132, minHeight: 44, paddingHorizontal: 8, paddingVertical: 8, borderWidth: 1, fontSize: 16 },
});
