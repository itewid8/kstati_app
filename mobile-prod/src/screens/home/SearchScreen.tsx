/** Поиск по всем записям: где искать, раздел, совпадения в названии и в тексте */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { fonts, Icon, IconButton, SectionBox, SheetHead, size as S, space, Tabs, type as T, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { FoundRow, SearchField } from '../links/Found';
import type { HomeHit, HomeKind, HomeProps } from './types';
import { spacing, radius } from '@/ui/tokens';

const FILTERS: { key: HomeKind | 'all'; label: string }[] = [
  { key: 'all', label: 'Все' }, { key: 'task', label: 'Дела' }, { key: 'wish', label: 'Хочу' }, { key: 'watch', label: 'Смотреть' }, { key: 'note', label: 'Заметки' },
];
const SECTIONS: [string, boolean][] = [['В названии', false], ['В тексте', true]];
/** Не больше строк результатов на экране; счётчики считают все */
const SHOW = 60;
/** Недавно открытые из поиска, до перезапуска приложения */
let recent: string[] = [];

const close = () => (router.canGoBack() ? router.back() : router.replace('/home'));

export function SearchScreen({ insets, search, scopes, recall, onOpen, onToggle }: Pick<HomeProps, 'insets' | 'search' | 'scopes' | 'recall' | 'onOpen' | 'onToggle'>) {
  const s = useStyles();
  const { c, person } = useTheme();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<HomeKind | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [scoping, setScoping] = useState(false);
  const q = query.trim();
  const found = useMemo(() => (q ? search(q, kind ?? undefined, Infinity, scope ?? undefined) : []), [q, kind, search, scope]);
  const hits = found.slice(0, SHOW);
  const latest = recall(recent);
  const scopeName = scopes.find((x) => x.id === scope)?.name ?? 'Везде';

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (close(), true));
    return () => sub.remove();
  }, []));

  const open = (hit: HomeHit, edit: boolean) => {
    recent = [hit.key, ...recent.filter((k) => k !== hit.key)].slice(0, 4);
    onOpen(hit, edit);
  };
  const row = (h: HomeHit, i: number) => (
    <FoundRow key={h.key} first={i === 0} kind={h.kind} color={h.kind === 'task' || h.kind === 'wish' ? h.color && person(h.color) : undefined}
      label={h.label ?? ''} title={h.title} context={h.context} value={h.time} snippet={h.snippet} words={h.words} done={h.done}
      onToggle={h.canToggle ? () => onToggle(h) : undefined}
      accessibilityHint="Удерживайте, чтобы изменить" onPress={() => open(h, false)} onLongPress={() => open(h, true)} />
  );
  const reset = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.reset, { borderTopColor: c.hair }, pressed && s.pressed]}>
      <Text style={[s.resetText, { color: c.text }]}>{label}</Text>
      <Icon name="chevronRight" size={12} strokeWidth={2.2} color={c.muted} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={[s.top, { paddingTop: insets.top + S.innerTop }]}>
        <View style={s.head}>
          <IconButton icon="back" accessibilityLabel="Назад" onPress={close} iconSize={S.iconSmall} />
          <Text accessibilityRole="header" style={[T.innerTitle, s.grow, { color: c.text }]}>Поиск</Text>
          <Pressable onPress={() => setScoping(true)} accessibilityRole="button" accessibilityLabel={`Где искать: ${scopeName}`}
            style={({ pressed }) => [s.scope, { borderColor: c.border, backgroundColor: c.panel }, pressed && s.pressed]}>
            <Text style={[T.group, s.scopeText, { color: c.text }]} numberOfLines={1}>{scopeName}</Text>
            <Icon name="chevronDown" size={12} strokeWidth={2.5} color={c.text} />
          </Pressable>
        </View>
        <SearchField value={query} onChange={setQuery} placeholder="Поиск по всем записям" />
        <Tabs items={FILTERS} value={kind ?? 'all'} onChange={(k) => setKind(k === 'all' ? null : k)} />
      </View>
      <ScrollView key={kind ?? 'all'} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.results, { paddingBottom: insets.bottom + 28 }]}>
        {!q ? (
          latest.length ? <SectionBox title="Недавние" count={String(latest.length)}>{latest.map(row)}</SectionBox> : null
        ) : found.length ? SECTIONS.map(([title, inText]) => {
          const total = found.filter((h) => !!h.inText === inText).length;
          const rows = hits.filter((h) => !!h.inText === inText);
          return total ? (
            <SectionBox key={title} title={title} count={rows.length < total ? `${rows.length} из ${total}` : String(total)}>
              {rows.map(row)}
            </SectionBox>
          ) : null;
        }) : (
          <SectionBox title="Ничего не найдено">
            {kind ? reset('Во всех разделах', () => setKind(null)) : null}
            {scope ? reset('Искать везде', () => setScope(null)) : null}
            {reset('Очистить поиск', () => setQuery(''))}
          </SectionBox>
        )}
      </ScrollView>

      <Sheet visible={scoping} onClose={() => setScoping(false)} compact>
        <View style={s.sheet}>
          <SheetHead title="Где искать" onClose={() => setScoping(false)} />
          <View style={[s.box, { borderColor: c.border, backgroundColor: c.panel }]}>
            {[{ id: null, name: 'Везде' }, ...scopes].map((x, i) => {
              const on = scope === x.id;
              return (
                <Pressable key={x.id ?? 'all'} onPress={() => { setScope(x.id); setScoping(false); }}
                  accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={x.name}
                  style={({ pressed }) => [s.option, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }, pressed && s.pressed]}>
                  <Text style={[on ? T.rowTitle : s.resetText, s.grow, { color: c.text }]} numberOfLines={1}>{x.name}</Text>
                  {on ? <Icon name="check" size={16} color={c.text} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.55 },
  top: { paddingHorizontal: space.side, gap: px(spacing[10]) },
  head: { height: S.topBarHeight, marginBottom: px(spacing[4]), flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  scope: { height: S.topBarHeight, maxWidth: '50%', paddingHorizontal: px(spacing[12]), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  scopeText: { flexShrink: 1 },
  results: { paddingHorizontal: space.side, paddingTop: px(spacing[10]), gap: px(spacing[14]) },
  reset: { minHeight: hit(S.row), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), borderTopWidth: S.hairline },
  resetText: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  sheet: { paddingHorizontal: space.side, paddingBottom: spacing[18], borderRadius: radius.section, gap: px(spacing[12]) },
  box: { borderRadius: radius.control, borderWidth: S.border },
  option: { minHeight: hit(S.row), paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
}));
