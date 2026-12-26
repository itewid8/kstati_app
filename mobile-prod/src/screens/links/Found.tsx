/** Общие части поиска и выбора связи: поле и строка с подсветкой совпадения */
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { markParts } from '@/adapters/links';
import { Checkbox, fonts, Icon, size as S, type as T, useInputColors, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text, TextInput, useRowHeight } from '@/ui/ScaledText';
import { spacing, radius, controlSize } from '@/ui/tokens';

/** Подсветка совпадения, как в макете поиска */
const HIGHLIGHT = '#F2D675';

export type FoundKind = 'task' | 'wish' | 'watch' | 'note';

export function Marked({ text, words, style, lines }: { text: string; words?: readonly string[]; style: StyleProp<TextStyle>; lines?: number }) {
  const { c, dark } = useTheme();
  return (
    <Text style={style} numberOfLines={lines}>
      {(words?.length ? markParts(text, words) : [{ text, hit: false }]).map((p, i) =>
        p.hit ? <Text key={i} style={[style, { color: dark ? c.bg : c.text, backgroundColor: HIGHLIGHT }]}>{p.text}</Text> : p.text)}
    </Text>
  );
}

export function SearchField({ value, onChange, placeholder, label = 'Поиск' }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  return (
    <View style={[s.field, { backgroundColor: c.panel, borderColor: c.border }]}>
      <Icon name="search" size={18} color={c.text} />
      <TextInput value={value} onChangeText={onChange} autoFocus placeholder={placeholder} placeholderTextColor={c.muted} maxLength={200}
        returnKeyType="search" accessibilityLabel={label} selectionColor={ic.selectionColor} cursorColor={ic.cursorColor} style={[s.input, { color: c.text }]} />
      {value ? (
        <Pressable onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel="Очистить поиск" style={s.clear}>
          <Icon name="close" size={16} color={c.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

type RowProps = {
  kind: FoundKind; label: string; title: string; context?: string; snippet?: string; words?: readonly string[];
  /** Полоска слева: цвет человека; нет — серая */
  color?: string;
  /** Справа: дата или год */
  value?: string;
  first?: boolean; done?: boolean; right?: ReactNode; accessibilityLabel?: string; accessibilityHint?: string;
  /** Отметка дела или своего желания прямо в строке */
  onToggle?: () => void;
  onPress?: () => void; onLongPress?: () => void;
};

export const FoundRow = memo(function FoundRow({ label, title, context, snippet, words, color, value, first, done, right, onToggle, onPress, onLongPress, accessibilityLabel, accessibilityHint }: RowProps) {
  const s = useStyles();
  const { c } = useTheme();
  const minHeight = useRowHeight(S.row);
  const meta = [s.meta, { color: c.muted }];
  return (
    <View style={[s.row, { minHeight: first ? minHeight : minHeight + S.hairline, borderTopWidth: first ? 0 : S.hairline, borderTopColor: c.hair }]}>
      <View style={[s.strip, { backgroundColor: color ?? c.hairStrong }]} />
      {onToggle ? <Checkbox checked={!!done} onPress={onToggle} accessibilityLabel={`Готово: ${title}`} tapWidth={44} tapHeight={44} /> : <View style={s.lead} />}
      <Pressable style={(st) => [s.main, st.pressed && onPress ? { opacity: 0.55 } : null]} disabled={!onPress} onPress={onPress} onLongPress={onLongPress} delayLongPress={360}
        accessibilityRole={onPress ? 'button' : undefined} accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel ?? [title, label, context, value, snippet, done ? 'выполнено' : ''].filter(Boolean).join(', ')}>
        <View style={s.text}>
          <Marked text={title} words={words} lines={2} style={[T.rowTitle, done && s.doneTitle, { color: done ? c.muted : c.text }]} />
          {snippet ? <Marked text={snippet} words={words} lines={2} style={meta} /> : (
            <Text numberOfLines={1} style={meta}>
              {label}
              {context ? ', ' : ''}
              {context ? <Marked text={context} words={words} style={meta} /> : null}
            </Text>
          )}
        </View>
        {right !== undefined ? null
          : value ? <Text style={[T.rowValue, { color: done ? c.muted : c.text }]}>{value}</Text>
          : done && !onToggle ? <Icon name="check" size={14} color={c.success} />
          : <Icon name="chevronRight" size={12} color={c.muted} />}
      </Pressable>
      {right ?? null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  field: { height: hit(S.row), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', paddingLeft: px(spacing[12]), gap: px(spacing[10]) },
  input: { flex: 1, minWidth: 0, alignSelf: 'stretch', paddingVertical: 0, fontFamily: fonts.sans500, fontSize: 16 },
  clear: { width: controlSize[44], alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  lead: { width: controlSize[14] },
  main: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingVertical: px(spacing[6]), paddingRight: px(spacing[10]) },
  text: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  doneTitle: { textDecorationLine: 'line-through' },
  meta: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 },
}));
