// Домой
import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text, TextInput } from '@/ui/ScaledText';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BottomNav, Icon, WIN, WINTER, SagGarland, SnowCap, Snowfall, fonts, useTheme, type IconName } from '@/ui';
import { FeedbackShortcut } from '@/ui/FeedbackShortcut';
import type { HomeEvent, HomeHit, HomeKind, HomeProps } from './types';

const HOLD = 360;
const HAIR = StyleSheet.hairlineWidth;
const KINDS: [HomeKind, string, IconName][] = [['task', 'Дело', 'check'], ['wish', 'Желание', 'gift'], ['watch', 'Смотреть', 'play'], ['note', 'Заметка', 'note']];
/** Фильтры поиска; null — все виды */
const FILTERS: [HomeKind | null, string][] = [[null, 'Все'], ['task', 'Дела'], ['wish', 'Хочу'], ['watch', 'Смотреть'], ['note', 'Заметки']];
const SECTIONS: [string, boolean][] = [['В названии', false], ['В тексте', true]];
/** Не больше строк результатов на экране; счётчики считают все */
const SHOW = 60;
/** Подложка/иконка: [день, ночь] */
const TINT: Record<HomeKind, [[string, string], [string, string]]> = {
  task: [['#dae7fb', '#235199'], ['#203454', '#accbff']],
  wish: [['#f9e1df', '#933c47'], ['#462b33', '#ffb9bd']],
  watch: [['#d9ebdc', '#22613e'], ['#203b31', '#a3dfb9']],
  note: [['#faebc1', '#77521c'], ['#403722', '#f5d58c']],
};
const dim = ({ pressed }: { pressed: boolean }) => (pressed ? { opacity: 0.55 } : null);

function Row({ hit, h, meta, onOpen, onToggle }: {
  hit: HomeHit; h: number; meta?: string; onOpen: HomeProps['onOpen']; onToggle?: HomeProps['onToggle'];
}) {
  const s = useStyles();
  const t = useTheme(), c = t.c;
  const sub = meta ?? hit.sub;
  return (
    <View style={[s.row, { minHeight: h, borderBottomColor: c.hair }]}>
      <Pressable
        style={(st) => [s.main, dim(st)]}
        onPress={() => onOpen(hit, false)}
        onLongPress={() => onOpen(hit, true)}
        delayLongPress={HOLD}
        accessibilityRole="button"
        accessibilityLabel={[hit.time, hit.title, sub, hit.done && !onToggle ? 'выполнено' : ''].filter(Boolean).join(', ')}
        accessibilityHint="Удерживайте, чтобы изменить"
      >
        <View style={[s.stripe, { backgroundColor: hit.color ? t.person(hit.color) : c.accent }]} />
        {meta === undefined || hit.time ? <Text style={[s.time, { color: c.muted }]} numberOfLines={1}>{hit.time ?? ''}</Text> : null}
        <View style={s.grow}>
          <Text style={[s.title, { color: hit.done ? c.muted : c.text }]} numberOfLines={2}>{hit.title}</Text>
          {sub ? <Text style={[s.sub, { color: c.muted }]} numberOfLines={hit.inText ? 2 : 1}>{sub}</Text> : null}
        </View>
        {hit.done && !onToggle ? <Icon name="check" size={16} color={c.success} /> : null}
      </Pressable>
      {onToggle ? (
        <Pressable style={(st) => [s.check, dim(st)]} onPress={() => onToggle(hit)} accessibilityRole="checkbox"
          accessibilityState={{ checked: !!hit.done }} aria-checked={!!hit.done} accessibilityLabel={`Выполнено: ${hit.title}`}>
          <View style={[s.box, hit.done ? { backgroundColor: c.success, borderColor: c.success } : { borderColor: c.muted }]}>
            {hit.done ? <Icon name="check" size={13} color={c.bg} /> : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function EventRow({ e, narrow, onEvent }: { e: HomeEvent; narrow: boolean; onEvent: HomeProps['onEvent'] }) {
  const s = useStyles();
  const t = useTheme(), c = t.c;
  const action = [e.title, e.detail].filter(Boolean).join(' ');
  return (
    <Pressable style={(st) => [s.event, { borderBottomColor: c.hair }, dim(st)]}
      onPress={() => onEvent(e.id, false)} onLongPress={() => onEvent(e.id, true)} delayLongPress={HOLD}
      accessibilityRole="button" accessibilityLabel={[action, e.target, e.time].filter(Boolean).join(', ')}>
      <View style={[s.avatar, { backgroundColor: t.person(e.color) }]}>
        <Text style={[s.avatarT, { color: t.personInk(e.color) }]}>{e.letter}</Text>
      </View>
      <View style={s.grow}>
        <Text style={[s.action, { color: c.muted }]} numberOfLines={2}>
          <Text style={[s.actor, { color: c.text }]}>{e.title}</Text>{e.detail ? ` ${e.detail}` : null}
        </Text>
        {e.target ? <Text style={[s.target, narrow && s.targetN, { color: c.text }]} numberOfLines={2}>{e.target}</Text> : null}
      </View>
      <Text style={[s.evTime, { color: c.muted }]} numberOfLines={1}>{e.time}</Text>
    </Pressable>
  );
}

function Head({ title, extra, link, linkLabel, onLink }: {
  title: string; extra?: string; link?: string; linkLabel?: string; onLink?: () => void;
}) {
  const s = useStyles();
  const c = useTheme().c;
  return (
    <View style={s.head}>
      <Text style={[s.headT, { color: c.text }]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
      {extra ? <Text style={[s.count, { color: c.muted }]} numberOfLines={1}>{extra}</Text> : null}
      {link ? (
        <Pressable onPress={() => onLink?.()} hitSlop={10} style={(st) => [s.link, dim(st)]} accessibilityRole="button"
          accessibilityLabel={linkLabel ?? link}>
          <Text style={[s.linkT, { color: c.accent }]}>{link} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  const s = useStyles();
  return <Text style={[s.empty, { color: useTheme().c.muted }]}>{text}</Text>;
}

export function HomeScreen(p: HomeProps) {
  const s = useStyles();
  const t = useTheme(), c = t.c;
  const { width } = useWindowDimensions();
  const density = useDensity();
  const side = density.px(Math.round(Math.min(17, Math.max(13, 13 + ((width - 320) * 4) / 70))));
  const rowH = useRowHeight(width < 360 ? 48 : 52);
  const narrow = width < 346;
  const searchPage = usePathname() === '/search';
  const [query, setQuery] = useState<string | null>(searchPage ? '' : null);
  const closeSearch = useCallback(() => {
    if (!searchPage) setQuery(null);
    else if (router.canGoBack()) router.back();
    else router.replace('/home');
  }, [searchPage]);
  const [kind, setKind] = useState<HomeKind | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [more, setMore] = useState(false);
  const searching = query !== null;
  const q = (query ?? '').trim();
  const { search } = p;
  const found = useMemo(() => (q ? search(q, kind ?? undefined, Infinity) : []), [q, kind, search]);
  const hits = found.slice(0, SHOW);
  const kindLabel = FILTERS.find(([k]) => k === kind)?.[1];

  useFocusEffect(useCallback(() => {
    if (!searching) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (closeSearch(), true));
    return () => sub.remove();
  }, [searching, closeSearch]));

  const done = p.today.filter((h) => h.done).length;
  const shown = more ? p.today : p.today.slice(0, 4);
  const sync = p.offline ? 'Нет сети · Ожидаем подключения'
    : p.rejected ? `Отклонено: ${p.rejected} · Подробнее`
    : null;

  return (
    <View style={[s.root, { backgroundColor: c.bg }]}>
      {WINTER ? <Snowfall /> : null}
      <View style={{ paddingTop: p.insets.top + WIN.bar, borderBottomWidth: HAIR, borderBottomColor: c.hair }}>
        {WINTER ? <SagGarland width={width} top={p.insets.top - 2} /> : null}
        <View style={[s.bar, { height: Math.max(44, density.px(52)), paddingLeft: side, paddingRight: Math.max(4, side - 10) }]}>
          {searching ? (
            <>
              <View style={[s.field, { backgroundColor: c.panel }]}>
                <Icon name="search" size={16} color={c.muted} />
                <TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Поиск" placeholderTextColor={c.muted}
                  returnKeyType="search" accessibilityLabel="Поиск" style={[s.input, { color: c.text }]} maxLength={200} />
                {query ? (
                  <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Очистить">
                    <Icon name="close" size={16} color={c.muted} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable onPress={closeSearch} style={(st) => [s.cancel, dim(st)]} accessibilityRole="button">
                <Text style={[s.linkT, { color: c.accent }]}>Отмена</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable onPress={p.onPickGroup} style={(st) => [s.group, dim(st)]} accessibilityRole="button" accessibilityLabel={`Группа: ${p.groupLabel}`}>
                <Text style={[s.groupT, { color: c.text }]} numberOfLines={1}>{p.groupLabel}</Text>
                <View style={{ width: 14, flexShrink: 0 }}><Icon name="chevronDown" size={14} color={c.muted} /></View>
              </Pressable>
              <View style={s.grow} />
              <FeedbackShortcut />
              <Pressable onPress={() => { setKind(null); setQuery(''); }} style={(st) => [s.btn, dim(st)]} accessibilityRole="button" accessibilityLabel="Поиск">
                <Icon name="search" size={20} color={c.text} />
              </Pressable>
              <Pressable onPress={p.onOpenFeed} style={(st) => [s.btn, dim(st)]} accessibilityRole="button"
                accessibilityLabel={p.hasNews ? 'Уведомления, есть новые' : 'Уведомления'}>
                <Icon name="bell" size={20} color={c.text} />
                {p.hasNews ? <View style={[s.dot, { backgroundColor: c.accent, borderColor: c.bg }]} /> : null}
              </Pressable>
              <Pressable onPress={p.onOpenSettings} style={(st) => [s.btn, dim(st)]} accessibilityRole="button" accessibilityLabel="Профиль и настройки">
                <View style={[s.me, { backgroundColor: t.person(p.me.color) }]}>
                  <Text style={[s.meT, { color: t.personInk(p.me.color) }]}>{p.me.letter}</Text>
                  {WINTER ? <SnowCap seed={21} inset={0} /> : null}
                </View>
              </Pressable>
            </>
          )}
        </View>
        {searching ? (
          <View style={[s.filters, { paddingHorizontal: side }]} accessibilityRole="radiogroup" accessibilityLabel="Где искать">
            {FILTERS.map(([k, label]) => {
              const on = k === kind;
              return (
                <Pressable key={label} onPress={() => setKind(k)} hitSlop={{ top: 6, bottom: 6 }}
                  style={(st) => [s.filter, { backgroundColor: on ? c.accentSoft : c.panel }, dim(st)]}
                  accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={label}>
                  <Text style={[s.filterT, { color: on ? c.accent : c.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      <ScrollView key={searching ? `results:${kind ?? 'all'}` : 'summary'} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: side, paddingTop: density.px(14), paddingBottom: p.insets.bottom + density.nav + density.px(28) }}>
        {searching ? (
          !q ? <Empty text="Ищите среди дел, желаний, фильмов и заметок" />
          : found.length ? (
            <>
              <Text style={[s.sub, { color: c.muted }]} accessibilityLiveRegion="polite">
                {`Найдено: ${found.length}${found.length > hits.length ? ` · показаны первые ${hits.length}` : ''}`}
              </Text>
              {SECTIONS.map(([title, inText]) => {
                const total = found.filter((h) => !!h.inText === inText).length;
                const rows = hits.filter((h) => !!h.inText === inText);
                return total ? (
                  <View key={title}>
                    <Head title={title} extra={rows.length < total ? `${rows.length} из ${total}` : String(total)} />
                    {rows.map((h) => <Row key={h.key} hit={h} h={rowH} meta={h.sub ?? ''} onOpen={p.onOpen} />)}
                  </View>
                ) : null;
              })}
            </>
          ) : (
            <View style={s.nothing}>
              <Text style={[s.headT, { color: c.text }]}>Ничего не найдено</Text>
              <Empty text={kind ? `По запросу «${q}» в разделе «${kindLabel}» совпадений нет` : `По запросу «${q}» совпадений нет`} />
              {kind ? (
                <Pressable onPress={() => setKind(null)} style={(st) => [s.more, dim(st)]} accessibilityRole="button">
                  <Text style={[s.linkT, { color: c.accent }]}>Искать во всех</Text>
                </Pressable>
              ) : null}
            </View>
          )
        ) : (
          <>
            <View style={s.h1Row}>
              <Text style={[s.h1, { color: c.text }]} accessibilityRole="header">Домой</Text>
              <Text style={[s.date, { color: c.muted }]} numberOfLines={1}>{p.dateLabel}</Text>
            </View>
             {!p.hasGroups && <Head title="Личные списки" />}
            <View style={s.quick}>
              {KINDS.filter(([k])=>p.hasGroups||k==='wish'||k==='note').map(([kind, label, icon]) => {
                const [soft, ink] = TINT[kind][t.dark ? 1 : 0];
                return (
                  <Pressable key={kind} onPress={() => p.hasGroups ? p.onCreate(kind) : p.onNavigate(kind==='wish'?'wishes':'ideas')} style={(st) => [s.qa, dim(st)]} accessibilityRole="button" accessibilityLabel={p.hasGroups?`Создать: ${label}`:kind==='wish'?'Хочу':'Заметки'}>
                    <View style={[s.qaIcon, { backgroundColor: soft }]}>
                      <Icon name={icon} size={20} color={ink} />
                      {p.hasGroups && <View style={[s.plus, { backgroundColor: ink, borderColor: c.bg }]}>
                        <View style={[s.plusH, { backgroundColor: soft }]} />
                        <View style={[s.plusV, { backgroundColor: soft }]} />
                      </View>}
                    </View>
                    <Text style={[s.qaT, narrow && s.qaTN, { color: c.text }]} numberOfLines={1}>{p.hasGroups?label:kind==='wish'?'Хочу':'Заметки'}</Text>
                  </Pressable>
                );
              })}
            </View>
            {sync ? (
              <Pressable onPress={p.onSync} style={(st) => [s.sync, { borderColor: c.hair }, dim(st)]} accessibilityRole="button">
                <View style={[s.syncDot, { backgroundColor: p.rejected && !p.offline ? c.red : c.muted }]} />
                <Text style={[s.syncT, { color: p.rejected && !p.offline ? c.red : c.muted }]} numberOfLines={2}>{sync}</Text>
              </Pressable>
            ) : null}
            {p.hasGroups ? (
              <>
                <Head title="Сегодня" extra={p.today.length ? `✓ ${done} из ${p.today.length}` : undefined} link="Все дела" linkLabel="Все дела на сегодня" onLink={() => p.onAllTasks()} />
                {shown.map((h) => <Row key={h.key} hit={h} h={rowH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
                {p.today.length ? null : (
                  <Pressable onPress={() => p.onCreate('task')} style={dim} accessibilityRole="button">
                    <Empty text="На сегодня ничего нет. Добавить дело ›" />
                  </Pressable>
                )}
                {p.today.length > 4 ? (
                  <Pressable onPress={() => setMore(!more)} style={(st) => [s.more, dim(st)]} accessibilityRole="button">
                    <Text style={[s.linkT, { color: c.accent }]}>{more ? 'Свернуть' : `Ещё ${p.today.length - 4}`}</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <View style={[s.invite, { borderTopColor: c.hair }]}>
                <Text style={[s.headT, { color: c.text }]} accessibilityRole="header">Планируйте вместе</Text>
                <Text style={[s.body, { color: c.muted }]}>Для дел и фильмов нужна группа. Желания и заметки можно добавлять сразу.</Text>
                <View style={s.btns}>
                  <Pressable onPress={p.onCreateGroup} style={(st) => [s.cta, { backgroundColor: c.accent }, dim(st)]} accessibilityRole="button">
                    <Text style={[s.ctaT, { color: c.bg }]}>Создать группу</Text>
                  </Pressable>
                  <Pressable onPress={p.onJoinGroup} style={(st) => [s.cta, { backgroundColor: c.accentSoft }, dim(st)]} accessibilityRole="button">
                    <Text style={[s.ctaT, { color: c.accent }]}>Вступить по коду</Text>
                  </Pressable>
                </View>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: privacy }}
                  onPress={() => setPrivacy(v => !v)} style={{ minHeight: density.hit(44), justifyContent: 'center' }}>
                  <Text style={[s.body, { color: c.accent }]}>Кто увидит мои записи?</Text>
                </Pressable>
                {privacy && <Text style={[s.body, { color: c.muted }]}>Пока вы без группы, записи видны только вам. Участники ваших групп увидят ваши желания. Заметки остаются личными, пока вы не поделитесь темой.</Text>}
              </View>
            )}
            {(p.hasGroups||p.activity.length>0) ? <><Head title="Активность" link="Вся лента" onLink={p.onOpenFeed} />
            {p.activity.length ? p.activity.slice(0, 3).map((e) => <EventRow key={e.id} e={e} narrow={narrow} onEvent={p.onEvent} />)
              : <Empty text="Здесь появятся ваши действия и изменения от участников группы." />}</> : null}
            {p.hasGroups && p.tomorrow.length ? (
              <>
                <Head title="Завтра" extra={p.tomorrowLabel} link="Все дела" linkLabel={`Все дела на завтра, ${p.tomorrowLabel}`}
                  onLink={() => p.onAllTasks(true)} />
                {p.tomorrow.slice(0, 2).map((h) => <Row key={h.key} hit={h} h={rowH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
              </>
            ) : null}
            {!sync && p.pending ? <Empty text={`Ожидают отправки · ${p.pending}`} /> : null}
          </>
        )}
      </ScrollView>

      {!searchPage && <BottomNav active="home" onSelect={(tab) => {
        if (searching) setQuery(null);
        if (tab !== 'home') p.onNavigate(tab);
      }} onAdd={p.onAdd} onRec={p.onRec}
        style={{ position: 'absolute', left: 0, right: 0, bottom: p.insets.bottom }} />}
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  root: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  bar: { flexDirection: 'row', alignItems: 'center' },
  group: { flexDirection: 'row', alignItems: 'center', gap: px(4), flexShrink: 1, minHeight: hit(44), paddingRight: px(8) },
  groupT: { fontFamily: fonts.sans600, fontSize: 15, flexShrink: 1 },
  btn: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  me: { width: px(30), height: px(30), borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  meT: { fontFamily: fonts.sans600, fontSize: 14 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(8), height: 36, borderRadius: 10, paddingHorizontal: px(10) },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 16, paddingVertical: 0 },
  cancel: { minHeight: hit(44), justifyContent: 'center', paddingLeft: px(12), paddingRight: px(6) },
  h1Row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: px(12) },
  h1: { fontFamily: fonts.sans600, fontSize: 30, lineHeight: 34, letterSpacing: -0.6 },
  date: { fontFamily: fonts.sans400, fontSize: 13, flexShrink: 1, textAlign: 'right' },
  quick: { flexDirection: 'row', marginTop: px(16), marginBottom: px(6) },
  qa: { flex: 1, alignItems: 'center', gap: px(6), paddingVertical: px(4) },
  qaIcon: { width: px(44), height: px(38), borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  plus: { position: 'absolute', right: -6, bottom: -4, width: 17, height: 17, borderRadius: 8.5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  plusH: { position: 'absolute', width: 7, height: 1.5, borderRadius: 1 },
  plusV: { position: 'absolute', width: 1.5, height: 7, borderRadius: 1 },
  qaT: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16 },
  qaTN: { fontSize: 12, lineHeight: 15 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: px(8), minHeight: hit(40), marginTop: px(8), borderTopWidth: HAIR, borderBottomWidth: HAIR },
  syncDot: { width: 6, height: 6, borderRadius: 3 },
  syncT: { flex: 1, fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: px(8), marginTop: px(22), paddingBottom: px(4) },
  headT: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 21, flexShrink: 1 },
  count: { fontFamily: fonts.mono500, fontSize: 12, flexShrink: 1 },
  link: { marginLeft: 'auto', minHeight: 32, justifyContent: 'center' },
  linkT: { fontFamily: fonts.sans500, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: HAIR },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(10), paddingVertical: px(7) },
  stripe: { width: 2, alignSelf: 'stretch', borderRadius: 1, marginVertical: px(2) },
  time: { fontFamily: fonts.mono500, fontSize: 12, minWidth: 40 },
  title: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  sub: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16, marginTop: px(1) },
  check: { width: hit(44), minHeight: hit(44), alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  box: { width: px(20), height: px(20), borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  event: { flexDirection: 'row', alignItems: 'center', gap: px(10), minHeight: hit(53), paddingVertical: px(8), borderBottomWidth: HAIR },
  avatar: { width: px(29), height: px(29), borderRadius: 14.5, alignItems: 'center', justifyContent: 'center' },
  avatarT: { fontFamily: fonts.sans600, fontSize: 13 },
  action: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },
  actor: { fontFamily: fonts.sans600 },
  target: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20, marginTop: px(1) },
  targetN: { fontSize: 14, lineHeight: 18 },
  evTime: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16 },
  empty: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18, paddingVertical: px(12) },
  more: { minHeight: hit(44), justifyContent: 'center' },
  nothing: { paddingTop: px(24) },
  filters: { flexDirection: 'row', gap: px(4), paddingTop: px(2), paddingBottom: px(10) },
  filter: { flexGrow: 1, flexShrink: 1, height: 32, borderRadius: 8, paddingHorizontal: px(6), alignItems: 'center', justifyContent: 'center' },
  filterT: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  invite: { marginTop: px(22), paddingTop: px(18), borderTopWidth: HAIR, gap: px(8) },
  body: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: px(8), marginTop: px(8) },
  cta: { flexGrow: 1, minHeight: hit(44), paddingHorizontal: px(16), borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ctaT: { fontFamily: fonts.sans600, fontSize: 14 },
}));
