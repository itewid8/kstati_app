/** Общие части поиска и выбора связи: поле, вкладки разделов, строка с подсветкой совпадения */
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { markParts } from '@/adapters/links';
import { Icon, fonts, size as S, useInputColors, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text, TextInput } from '@/ui/ScaledText';

export type FoundKind = 'task' | 'wish' | 'watch' | 'note';

/** Полоска слева одинакова в обеих темах; подпись раздела — [день, ночь] */
const STRIPE: Record<FoundKind, string> = { task: '#507edb', note: '#e1ab42', watch: '#3da075', wish: '#da766f' };
const INK: Record<FoundKind, [string, string]> = {
  task: ['#235199', '#accbff'], note: ['#77521c', '#f5d58c'], watch: ['#22613e', '#a3dfb9'], wish: ['#933c47', '#ffb9bd'],
};
const MARK = ['#fbecbd', '#453816'] as const;

export function Marked({ text, words, style, lines }: { text: string; words?: readonly string[]; style: StyleProp<TextStyle>; lines?: number }) {
  const { c, dark } = useTheme();
  return (
    <Text style={style} numberOfLines={lines}>
      {(words?.length ? markParts(text, words) : [{ text, hit: false }]).map((p, i) =>
        p.hit ? <Text key={i} style={[style, { color: c.text, backgroundColor: MARK[dark ? 1 : 0] }]}>{p.text}</Text> : p.text)}
    </Text>
  );
}

export function SearchField({ value, onChange, placeholder, label = 'Поиск' }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  return (
    <View style={[s.field, { backgroundColor: c.alt }]}>
      <Icon name="search" size={19} color={c.muted} />
      <TextInput value={value} onChangeText={onChange} autoFocus placeholder={placeholder} placeholderTextColor={c.muted} maxLength={200}
        returnKeyType="search" accessibilityLabel={label} selectionColor={ic.selectionColor} cursorColor={ic.cursorColor} style={[s.input, { color: c.text }]} />
      {value ? (
        <Pressable onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel="Очистить поиск" style={s.clear}>
          <Icon name="close" size={18} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function FindTabs<K extends string>({ items, value, onChange }: { items: readonly { id: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.tabs, { borderBottomColor: c.hair }]} accessibilityRole="tablist" accessibilityLabel="Где искать">
      {items.map(({ id, label }) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} accessibilityLabel={label}
            style={[s.tab, on && { borderBottomColor: c.text }]}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[s.tabT, { color: on ? c.text : c.muted }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FoundHead({ title, extra }: { title: string; extra: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.head} accessibilityRole="header">
      <Text style={[s.headT, { color: c.text }]}>{title}</Text>
      <Text style={[s.count, { color: c.muted }]}>{extra}</Text>
    </View>
  );
}

type RowProps = {
  kind: FoundKind; label: string; title: string; context?: string; snippet?: string; words?: readonly string[];
  done?: boolean; right?: ReactNode; last?: boolean; accessibilityLabel?: string; accessibilityHint?: string;
  onPress?: () => void; onLongPress?: () => void;
};

export const FoundRow = memo(function FoundRow({ kind, label, title, context, snippet, words, done, right, last, onPress, onLongPress, accessibilityLabel, accessibilityHint }: RowProps) {
  const s = useStyles();
  const { c, dark } = useTheme();
  return (
    <View style={[s.row, !last && { borderBottomWidth: S.hairline, borderBottomColor: c.hair }]}>
      <Pressable style={(st) => [s.main, st.pressed && onPress ? { opacity: 0.55 } : null]} disabled={!onPress} onPress={onPress} onLongPress={onLongPress} delayLongPress={360}
        accessibilityRole={onPress ? 'button' : undefined} accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel ?? [title, label, context, snippet, done ? 'выполнено' : ''].filter(Boolean).join(', ')}>
        <View style={[s.stripe, { backgroundColor: STRIPE[kind] }]} />
        <View style={s.text}>
          <Marked text={title} words={words} lines={2} style={[s.title, { color: c.text }]} />
          {snippet ? <Marked text={snippet} words={words} lines={3} style={[s.snippet, { color: c.muted }]} /> : null}
          <Text numberOfLines={2} style={[s.meta, { color: c.muted }]}>
            <Text style={[s.meta, { color: INK[kind][dark ? 1 : 0] }]}>{label}</Text>
            {context ? ' · ' : ''}
            {context ? <Marked text={context} words={snippet ? undefined : words} style={[s.meta, { color: c.muted }]} /> : null}
          </Text>
        </View>
        {right === undefined ? (
          done ? <View style={[s.done, { backgroundColor: c.success }]}><Icon name="check" size={15} color={c.bg} /></View>
          : <Icon name="chevronRight" size={15} color={c.muted} />
        ) : null}
      </Pressable>
      {right ?? null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  field: { minHeight: hit(44), borderRadius: 9, flexDirection: 'row', alignItems: 'center', paddingLeft: px(12), gap: px(8) },
  input: { flex: 1, minWidth: 0, minHeight: hit(44), paddingVertical: 0, fontFamily: fonts.sans400, fontSize: 16 },
  clear: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: S.hairline },
  tab: { flexGrow: 1, minHeight: hit(44), paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -S.hairline },
  tabT: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: px(8), minHeight: px(43), paddingBottom: px(3) },
  headT: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  count: { fontFamily: fonts.mono500, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: px(10), paddingVertical: px(9) },
  stripe: { width: 3, borderRadius: 1.5, alignSelf: 'stretch' },
  text: { flex: 1, minWidth: 0, gap: px(3) },
  title: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 21 },
  snippet: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  meta: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  done: { width: px(20), height: px(20), borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
}));
