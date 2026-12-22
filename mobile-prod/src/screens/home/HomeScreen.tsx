// Домой
import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text, TextInput } from '@/ui/ScaledText';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BottomNav, Icon, WIN, WINTER, SagGarland, SnowCap, Snowfall, fonts, type as T, useTheme } from '@/ui';
import { PixelSprite, useSnowman } from '@/ui/winter/Winter';
import Svg, { Path } from 'react-native-svg';
import { Sheet } from '@/components/Sheet';
import { FeedbackShortcut } from '@/ui/FeedbackShortcut';
import type { HomeEvent, HomeHit, HomeKind, HomeProps } from './types';

const HOLD = 360;
const HAIR = StyleSheet.hairlineWidth;
/** Вид, подпись, подпись для чтения с экрана в шторке, контур значка 24×24 */
const KINDS: [HomeKind, string, string, string][] = [
  ['task', 'Дело', 'Добавить дело', 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18M7 13h2m3 0h1m3 0h1M7 17h2m3 0h1'],
  ['wish', 'Желание', 'Добавить желание', 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z'],
  ['watch', 'Фильм', 'Добавить фильм', 'M4 5h16q2 0 2 2v10q0 2-2 2h-16q-2 0-2-2V7q0-2 2-2ZM10 9v6l5-3z'],
  ['note', 'Заметка', 'Добавить заметку', 'M4 3h16v13l-5 5H4zM15 21v-5h5M8 8h8m-8 4h5'],
];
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
  const compactTime = useWindowDimensions().width < 346;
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
        {meta === undefined || hit.time ? <Text style={[s.time, compactTime && s.timeN, { color: c.muted }]} numberOfLines={1}>{hit.time ?? ''}</Text> : null}
        <View style={[s.stripe, { backgroundColor: hit.color ? t.person(hit.color) : c.accent }]} />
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

function Head({ title, extra, link, linkLabel, onLink, first }: {
  /** Сразу под разделителем: малый отступ сверху */
  first?: boolean;
  title: string; extra?: string; link?: string; linkLabel?: string; onLink?: () => void;
}) {
  const s = useStyles();
  const c = useTheme().c;
  return (
    <View style={[s.head, first && s.headFirst]}>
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

/** Цветная плашка вида; plus — размер кружка с плюсом, 0 — без него */
function KindMark({ kind, path, w, h, icon, plus }: {
  kind: HomeKind; path: string; w: number; h: number; icon: number; plus: number;
}) {
  const s = useStyles();
  const t = useTheme();
  const { px } = useDensity();
  const [soft, ink] = TINT[kind][t.dark ? 1 : 0];
  // Обводка снаружи цветного круга; браузер округляет её вниз до физических пикселей
  const ratio = PixelRatio.get();
  const outer = plus + (2 * Math.floor(1.5 * ratio)) / ratio;
  // На web рамку снаружи добавляет сам браузер
  const plusSize = Platform.OS === 'web'
    ? { width: plus, height: plus, boxSizing: 'content-box' as const }
    : { width: outer, height: outer };
  return (
    <View style={[s.qaIcon, { width: px(w), height: px(h), backgroundColor: soft }]}>
      <Svg width={px(icon)} height={px(icon)} viewBox="0 0 24 24" fill="none">
        <Path d={path} stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
      {plus ? (
        <View style={[s.plus, { ...plusSize, borderRadius: outer / 2, backgroundColor: ink, borderColor: t.c.bg }]}>
          <Text style={[s.plusT, plus < 19 && s.plusTS, { color: t.c.bg }]} maxFontSizeMultiplier={1}>+</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Плюс внизу: выбор вида. Редактор открывается, только когда шторка снята */
function AddSheet({ visible, side, narrow, onClose, onCreate }: {
  visible: boolean; side: number; narrow: boolean; onClose: () => void; onCreate: HomeProps['onCreate'];
}) {
  const s = useStyles();
  const c = useTheme().c;
  const { px } = useDensity();
  const picked = useRef<HomeKind | null>(null);
  useEffect(() => {
    if (visible) picked.current = null;
  }, [visible]);
  const pick = (kind: HomeKind) => {
    if (!visible || picked.current) return;
    picked.current = kind;
    onClose();
  };
  const onClosed = () => {
    const kind = picked.current;
    picked.current = null;
    if (kind) onCreate(kind);
  };
  return (
    <Sheet visible={visible} onClose={onClose} onClosed={onClosed} compact>
      <View style={{ paddingHorizontal: side, paddingBottom: px(9) + px(narrow ? 12 : 17) }}>
        <View style={s.addHead}>
          <Text style={[s.addTitle, narrow && s.addTitleN, { color: c.text }]} accessibilityRole="header" numberOfLines={1}>Что добавить?</Text>
          <Pressable onPress={onClose} style={(st) => [s.btn, s.addClose, dim(st)]} accessibilityRole="button" accessibilityLabel="Закрыть">
            <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
              <Path d="M6 6l12 12M6 18 18 6" stroke={c.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
        </View>
        <View style={s.addRow}>
          {KINDS.map(([kind, label, a11y, path]) => (
            <Pressable key={kind} onPress={() => pick(kind)} style={(st) => [s.add, dim(st)]} accessibilityRole="button" accessibilityLabel={a11y}>
              <KindMark kind={kind} path={path} w={narrow ? 40 : 43} h={narrow ? 38 : 40} icon={20} plus={19} />
              <Text style={[s.qaT, s.addT, narrow && s.addTN, { color: c.text }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

export function HomeScreen(p: HomeProps) {
  const s = useStyles();
  const t = useTheme(), c = t.c;
  const { width } = useWindowDimensions();
  const density = useDensity();
  const side = density.px(Math.round(Math.min(17, Math.max(13, 13 + ((width - 320) * 4) / 70))));
  const rowH = useRowHeight(width < 360 ? 48 : 52);
  const shortH = useRowHeight(width < 360 ? 44 : 46);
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
  const [adding, setAdding] = useState(false);
  const closeAdd = useCallback(() => setAdding(false), []);
  const searching = query !== null;
  // Высота рисунка с контуром — 36 клеток. Он не должен растягивать строку заголовка.
  const snowman = useSnowman(density.px(narrow ? 36 : 42) / 36);
  const barH = Math.max(44, density.px(searching ? 52 : narrow ? 47 : 51));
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
      <View style={searching
        ? { paddingTop: p.insets.top + WIN.bar, borderBottomWidth: HAIR, borderBottomColor: c.hair }
        : { paddingTop: p.insets.top, paddingBottom: density.px(13) }}>
        {WINTER ? <SagGarland width={width} top={p.insets.top + (searching ? 0 : barH) - 2} /> : null}
        <View style={[s.bar, { height: barH, paddingLeft: side, paddingRight: searching ? Math.max(4, side - 10) : side - 5, gap: searching ? 0 : 2 }]}>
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
        contentContainerStyle={{ paddingHorizontal: side, paddingTop: searching ? density.px(14) : 0, paddingBottom: p.insets.bottom + density.nav + density.px(28) }}>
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
            <View style={[s.h1Row, { minHeight: density.px(narrow ? 39 : 46) }]}>
              <View style={s.h1Base}>
                <Text style={[s.h1, { color: c.text }]} accessibilityRole="header">Домой</Text>
                <Text style={[s.date, { color: c.muted }]} numberOfLines={1}>{p.dateLabel}</Text>
              </View>
              {WINTER ? <View pointerEvents="none" style={s.snowman}><PixelSprite art={snowman} /></View> : null}
            </View>
            {!p.hasGroups && <Head first title="Личные списки" />}
            <View style={[s.quick, { borderBottomColor: c.hair, gap: narrow ? 0 : 2 }]}>
              {KINDS.filter(([k])=>p.hasGroups||k==='wish'||k==='note').map(([kind, label, , path]) => {
                return (
                  <Pressable key={kind} onPress={() => p.hasGroups ? p.onCreate(kind) : p.onNavigate(kind==='wish'?'wishes':'ideas')} style={(st) => [s.qa, dim(st)]} accessibilityRole="button" accessibilityLabel={p.hasGroups?`Создать: ${label}`:kind==='wish'?'Хочу':'Заметки'}>
                    <KindMark kind={kind} path={path} w={44} h={38} icon={22} plus={p.hasGroups ? 17 : 0} />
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
                <Head first title="Сегодня" extra={p.today.length ? `✓ ${done} из ${p.today.length}` : undefined} link="Все дела" linkLabel="Все дела на сегодня" onLink={() => p.onAllTasks()} />
                {shown.map((h) => <Row key={h.key} hit={h} h={h.sub ? rowH : shortH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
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
                {p.tomorrow.slice(0, 2).map((h) => <Row key={h.key} hit={h} h={h.sub ? rowH : shortH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
              </>
            ) : null}
            {!sync && p.pending ? <Empty text={`Ожидают отправки · ${p.pending}`} /> : null}
          </>
        )}
      </ScrollView>

      {!searchPage && <BottomNav active="home" onSelect={(tab) => {
        if (searching) setQuery(null);
        if (tab !== 'home') p.onNavigate(tab);
      }} onAdd={() => setAdding(true)} onRec={p.onRec}
        style={{ position: 'absolute', left: 0, right: 0, bottom: p.insets.bottom }} />}
      <AddSheet visible={adding} side={side} narrow={narrow} onClose={closeAdd} onCreate={p.onCreate} />
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  root: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  bar: { flexDirection: 'row', alignItems: 'center' },
  group: { flexDirection: 'row', alignItems: 'center', gap: px(4), flexShrink: 1, minHeight: hit(44), paddingRight: px(8) },
  groupT: { ...T.group, flexShrink: 1 },
  btn: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  me: { width: px(30), height: px(30), borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  meT: { fontFamily: fonts.sans600, fontSize: 14 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(8), height: 36, borderRadius: 10, paddingHorizontal: px(10) },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 16, paddingVertical: 0 },
  cancel: { minHeight: hit(44), justifyContent: 'center', paddingLeft: px(12), paddingRight: px(6) },
  h1Row: { flexDirection: 'row', alignItems: 'center', gap: px(8) },
  h1Base: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: px(12) },
  snowman: { flexShrink: 0 },
  h1: T.h1,
  date: { ...T.rowMeta, flexShrink: 1, textAlign: 'right' },
  quick: { flexDirection: 'row', marginHorizontal: -4, paddingTop: px(5), paddingBottom: px(10), marginBottom: 3, borderBottomWidth: HAIR },
  qa: { flex: 1, minWidth: 0, minHeight: px(63), alignItems: 'center', justifyContent: 'center', gap: px(7) },
  addHead: { flexDirection: 'row', alignItems: 'center', minHeight: px(46), marginBottom: px(15) },
  addTitle: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 23, lineHeight: 27.14, letterSpacing: -0.73 },
  addTitleN: { fontSize: 21, lineHeight: 24.78 },
  addClose: { marginRight: -9 },
  addRow: { flexDirection: 'row', gap: px(6) },
  add: { flex: 1, minWidth: 0, minHeight: px(78), alignItems: 'center', justifyContent: 'center', gap: px(10) },
  addT: { fontFamily: fonts.sans600, lineHeight: 15.6, letterSpacing: -0.16, paddingHorizontal: 2, marginHorizontal: -2, maxWidth: '106%' },
  addTN: { fontSize: 12, lineHeight: 14.4 },
  qaIcon: { borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  plus: { position: 'absolute', right: -6, bottom: -4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  plusT: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 18, textAlign: 'center' },
  plusTS: { fontSize: 15 },
  qaT: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16, letterSpacing: -0.28 },
  qaTN: { fontSize: 12, lineHeight: 15 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: px(8), minHeight: hit(40), marginTop: px(8), borderBottomWidth: HAIR },
  syncDot: { width: 6, height: 6, borderRadius: 3 },
  syncT: { flex: 1, fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: px(8), minHeight: px(40), marginTop: px(14) },
  headFirst: { marginTop: px(3) },
  headT: { ...T.sectionTitle, flexShrink: 1 },
  count: { ...T.rowMeta, flexShrink: 1 },
  link: { marginLeft: 'auto', minHeight: 32, justifyContent: 'center' },
  linkT: { fontFamily: fonts.sans500, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: HAIR },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(10), paddingVertical: px(7) },
  stripe: { width: 2, alignSelf: 'stretch', borderRadius: 1, marginVertical: px(2) },
  time: { ...T.rowMeta, minWidth: px(44), flexShrink: 0, textAlign: 'left', fontVariant: ['tabular-nums'] },
  timeN: { minWidth: px(38) },
  title: T.rowTitle,
  sub: { ...T.rowMeta, marginTop: px(1) },
  check: { width: hit(44), minHeight: hit(44), alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  box: { width: px(20), height: px(20), borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  event: { flexDirection: 'row', alignItems: 'center', gap: px(10), minHeight: hit(53), paddingVertical: px(8), borderBottomWidth: HAIR },
  avatar: { width: px(29), height: px(29), borderRadius: 14.5, alignItems: 'center', justifyContent: 'center' },
  avatarT: { fontFamily: fonts.sans600, fontSize: 13 },
  action: T.secondary,
  actor: { fontFamily: fonts.sans600 },
  target: { ...T.rowTitle, marginTop: px(1) },
  targetN: T.secondary,
  evTime: T.rowMeta,
  empty: { ...T.secondary, paddingVertical: px(12) },
  more: { minHeight: hit(44), justifyContent: 'center' },
  nothing: { paddingTop: px(24) },
  filters: { flexDirection: 'row', gap: px(4), paddingTop: px(2), paddingBottom: px(10) },
  filter: { flexGrow: 1, flexShrink: 1, height: 32, borderRadius: 8, paddingHorizontal: px(6), alignItems: 'center', justifyContent: 'center' },
  filterT: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  invite: { marginTop: px(22), paddingTop: px(18), borderTopWidth: HAIR, gap: px(8) },
  body: T.secondary,
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: px(8), marginTop: px(8) },
  cta: { flexGrow: 1, minHeight: hit(44), paddingHorizontal: px(16), borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ctaT: { fontFamily: fonts.sans600, fontSize: 14 },
}));
