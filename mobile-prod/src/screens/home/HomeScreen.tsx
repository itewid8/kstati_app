// Домой
import { createDensityStyles, useDensity } from '@/ui/density';
import { useRowHeight, Text } from '@/ui/ScaledText';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BottomNav, Icon, WINTER, SagGarland, SnowCap, Snowfall, fonts, type as T, useTheme } from '@/ui';
import { PixelSprite, useSnowman } from '@/ui/winter/Winter';
import Svg, { Path } from 'react-native-svg';
import { GroupInvitation } from '../account/GroupInvitation';
import { Sheet } from '@/components/Sheet';
import { FeedbackShortcut } from '@/ui/FeedbackShortcut';
import { FeedRow } from '../lists/components/FeedRow';
import { FindTabs, FoundHead, FoundRow, SearchField } from '../links/Found';
import { feedAvatar } from '@/ui/useTheme';
import type { HomeHit, HomeKind, HomeProps } from './types';

const HOLD = 360;
const HAIR = StyleSheet.hairlineWidth;
/** Вид, подпись, подпись для чтения с экрана в шторке, контур значка 24×24 */
const KINDS: [HomeKind, string, string, string][] = [
  ['task', 'Дело', 'Добавить дело', 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18M7 13h2m3 0h1m3 0h1M7 17h2m3 0h1'],
  ['wish', 'Желание', 'Добавить желание', 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z'],
  ['watch', 'Смотреть', 'Добавить фильм', 'M4 5h16q2 0 2 2v10q0 2-2 2h-16q-2 0-2-2V7q0-2 2-2ZM10 9v6l5-3z'],
  ['note', 'Заметка', 'Добавить заметку', 'M4 3h16v13l-5 5H4zM15 21v-5h5M8 8h8m-8 4h5'],
];
/** Разделы поиска */
const FILTERS: { id: HomeKind | 'all'; label: string }[] = [{ id: 'all', label: 'Все' }, { id: 'task', label: 'Дела' }, { id: 'wish', label: 'Хочу' }, { id: 'watch', label: 'Смотреть' }, { id: 'note', label: 'Заметки' }];
/** Недавно открытые из поиска, до перезапуска приложения */
let recent: string[] = [];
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

function Row({ hit, h, meta, separator, onOpen, onToggle }: {
  /** Линия сверху, только для строк дел */
  separator?: boolean;
  hit: HomeHit; h: number; meta?: string; onOpen: HomeProps['onOpen']; onToggle?: HomeProps['onToggle'];
}) {
  const s = useStyles();
  const t = useTheme(), c = t.c;
  const compactTime = useWindowDimensions().width < 346;
  const sub = meta ?? hit.sub;
  const task = !!onToggle;
  return (
    <View style={[s.row, { minHeight: h, borderBottomColor: c.hair }, task && s.taskRow,
      task && separator && { minHeight: h + 1, borderTopWidth: 1, borderTopColor: c.hair }]}>
      <Pressable
        style={(st) => [s.main, task && s.taskMain, dim(st)]}
        onPress={() => onOpen(hit, false)}
        onLongPress={() => onOpen(hit, true)}
        delayLongPress={HOLD}
        accessibilityRole="button"
        accessibilityLabel={[hit.time, hit.title, sub, hit.done && !onToggle ? 'выполнено' : ''].filter(Boolean).join(', ')}
        accessibilityHint="Удерживайте, чтобы изменить"
      >
        {meta === undefined || hit.time ? <Text style={[s.time, task && s.taskTime, compactTime && s.timeN, { color: task && !hit.done ? c.text : c.muted }]} numberOfLines={1}>{hit.time ?? ''}</Text> : null}
        <View style={[s.stripe, task && s.taskStripe, { backgroundColor: hit.color ? t.person(hit.color) : c.accent }]} />
        <View style={s.grow}>
          <Text style={[s.title, { color: hit.done ? c.muted : c.text }]} numberOfLines={2}>{hit.title}</Text>
          {sub ? <Text style={[s.sub, task && s.taskSub, { color: c.muted }]} numberOfLines={hit.inText ? 2 : 1}>{sub}</Text> : null}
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

function Head({ title, extra, link, linkLabel, onLink, first, today }: {
  /** Заголовок дел на сегодня: выше остальных, у счётчика галочка */
  today?: boolean;
  /** Сразу под разделителем: малый отступ сверху */
  first?: boolean;
  title: string; extra?: string; link?: string; linkLabel?: string; onLink?: () => void;
}) {
  const s = useStyles();
  const c = useTheme().c;
  return (
    <View style={[s.head, first && s.headFirst, today && s.headToday]}>
      <Text style={[s.headT, { color: c.text }]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
      {extra ? (
        <View style={s.countRow}>
          {today ? <Icon name="check" size={14} color={c.success} /> : null}
          <Text style={[s.count, { color: c.muted }]} numberOfLines={1}>{extra}</Text>
        </View>
      ) : null}
      {link ? (
        <Pressable onPress={() => onLink?.()} hitSlop={10} style={(st) => [s.link, dim(st)]} accessibilityRole="button"
          accessibilityLabel={linkLabel ?? link}>
          <Text style={[s.headLinkT, { color: c.accent }]}>{link}</Text>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
            <Path d="M9 5l7 7-7 7" stroke={c.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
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

type InviteReason = 'group' | 'task' | 'watch';
const INVITE_TITLE: Record<InviteReason, string> = { group: 'Планируйте вместе', task: 'Дела и календарь', watch: 'Фильмы' };
const SOLO_TEXT = 'Для дел и фильмов нужна группа. Желания и заметки можно добавлять сразу.';
/** Пустой запрос: до четырёх недавно открытых */
function Recent({ rows, render }: { rows: readonly HomeHit[]; render: (h: HomeHit) => ReactNode }) {
  if (!rows.length) return <Empty text="Ищите среди дел, желаний, фильмов и заметок" />;
  return <><FoundHead title="Недавние" extra={String(rows.length)} />{rows.map(render)}</>;
}

const NEED_GROUP_TEXT = 'Для этого нужна группа. Пригласить участников можно позже.';

/** Приглашение в группу. Следующий экран открывается, только когда шторка снята */
function InviteSheet({ visible, reason, side, narrow, onClose, onCreateGroup, onJoinGroup }: {
  visible: boolean; reason: InviteReason; side: number; narrow: boolean;
  onClose: () => void; onCreateGroup: () => void; onJoinGroup: () => void;
}) {
  const s = useStyles();
  const c = useTheme().c;
  const { px } = useDensity();
  const picked = useRef<'create' | 'join' | null>(null);
  useEffect(() => {
    if (visible) picked.current = null;
  }, [visible]);
  const pick = (next: 'create' | 'join') => {
    if (!visible || picked.current) return;
    picked.current = next;
    onClose();
  };
  const onClosed = () => {
    const next = picked.current;
    picked.current = null;
    if (next === 'create') onCreateGroup();
    else if (next === 'join') onJoinGroup();
  };
  return (
    <Sheet visible={visible} onClose={onClose} onClosed={onClosed} compact>
      <View style={{ paddingHorizontal: side, paddingBottom: px(9) + px(narrow ? 12 : 17) }}>
        <View style={[s.addHead, s.inviteHead]}>
          <Text style={[s.addTitle, narrow && s.addTitleN, { color: c.text }]} accessibilityRole="header" numberOfLines={1}>{INVITE_TITLE[reason]}</Text>
          <Pressable onPress={onClose} style={(st) => [s.btn, s.addClose, dim(st)]} accessibilityRole="button" accessibilityLabel="Закрыть">
            <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
              <Path d="M6 6l12 12M6 18 18 6" stroke={c.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
        </View>
        <Text style={[s.inviteText, { color: c.muted }]}>{reason === 'group' ? SOLO_TEXT : NEED_GROUP_TEXT}</Text>
        <View style={s.inviteActions}>
          <GroupInvitation onCreate={() => pick('create')} onJoin={() => pick('join')} />
        </View>
      </View>
    </Sheet>
  );
}

/** Плюс внизу: выбор вида. Редактор открывается, только когда шторка снята */
export function AddSheet({ visible, onClose, onCreate }: {
  visible: boolean; onClose: () => void; onCreate: HomeProps['onCreate'];
}) {
  const s = useStyles();
  const c = useTheme().c;
  const { px } = useDensity();
  const { width } = useWindowDimensions();
  const side = px(Math.round(Math.min(17, Math.max(13, 13 + ((width - 320) * 4) / 70))));
  const narrow = width < 346;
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
  const shortH = useRowHeight(46);
  const narrow = width < 346;
  const searchPage = usePathname() === '/search';
  const [query, setQuery] = useState<string | null>(searchPage ? '' : null);
  const closeSearch = useCallback(() => {
    if (!searchPage) setQuery(null);
    else if (router.canGoBack()) router.back();
    else router.replace('/home');
  }, [searchPage]);
  const [kind, setKind] = useState<HomeKind | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [scoping, setScoping] = useState(false);
  const [inviting, setInviting] = useState(false);
  // Хранится отдельно, чтобы заголовок не менялся, пока шторка закрывается
  const [inviteReason, setInviteReason] = useState<InviteReason>('group');
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const closeAdd = useCallback(() => setAdding(false), []);
  const closeInvite = useCallback(() => setInviting(false), []);
  const openInvite = (reason: InviteReason) => {
    setInviteReason(reason);
    setInviting(true);
  };
  /** Дела и фильмы живут в группе: без неё сначала приглашение */
  const createItem = (next: HomeKind) => {
    if (!p.hasGroups && (next === 'task' || next === 'watch')) openInvite(next);
    else p.onCreate(next);
  };
  const groupLabel = p.hasGroups ? p.groupLabel : 'Личное';
  const searching = query !== null;
  // Высота рисунка с контуром — 36 клеток. Он не должен растягивать строку заголовка.
  const snowman = useSnowman(density.px(narrow ? 36 : 42) / 36);
  const barH = Math.max(44, density.px(searching ? 57 : narrow ? 47 : 51));
  const q = (query ?? '').trim();
  const { search } = p;
  const found = useMemo(() => (q ? search(q, kind ?? undefined, Infinity, scope ?? undefined) : []), [q, kind, search, scope]);
  const scopeName = p.scopes.find((x) => x.id === scope)?.name ?? 'Везде';
  const openFound = (hit: HomeHit, edit: boolean) => {
    recent = [hit.key, ...recent.filter((k) => k !== hit.key)].slice(0, 4);
    p.onOpen(hit, edit);
  };
  const found1 = (h: HomeHit) => (
    <FoundRow key={h.key} kind={h.kind} label={h.label ?? ''} title={h.title} context={h.context} snippet={h.snippet} words={h.words} done={h.done}
      accessibilityHint="Удерживайте, чтобы изменить" onPress={() => openFound(h, false)} onLongPress={() => openFound(h, true)} />
  );
  const hits = found.slice(0, SHOW);
  const kindLabel = FILTERS.find((f) => f.id === kind)?.label;

  useFocusEffect(useCallback(() => {
    if (!searching) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (closeSearch(), true));
    return () => sub.remove();
  }, [searching, closeSearch]));

  const done = p.today.filter((h) => h.done).length;
  const shown = more ? p.today : p.today.slice(0, 4);
  const sync = p.offline ? 'Нет сети · Ожидаем подключения'
    : null;

  return (
    <View style={[s.root, { backgroundColor: c.bg }]}>
      {WINTER && !searching ? <Snowfall /> : null}
      <View style={searching
        ? { paddingTop: p.insets.top, paddingHorizontal: side }
        : { paddingTop: p.insets.top, paddingBottom: density.px(13) }}>
        {WINTER && !searching ? <SagGarland width={width} top={p.insets.top + barH - 2} /> : null}
        <View style={[s.bar, { height: barH, paddingLeft: searching ? 0 : side, paddingRight: searching ? 0 : side - 5 }]}>
          {searching ? (
            <>
              <Pressable onPress={closeSearch} style={(st) => [s.back, dim(st)]} accessibilityRole="button" accessibilityLabel="Назад">
                <Icon name="back" size={23} color={c.text} />
              </Pressable>
              <Text style={[s.searchT, { color: c.text }]} accessibilityRole="header">Поиск</Text>
              <Pressable onPress={() => setScoping(true)} style={(st) => [s.scope, dim(st)]} accessibilityRole="button" accessibilityLabel={`Где искать: ${scopeName}`}>
                <Text style={[s.scopeT, { color: c.text }]} numberOfLines={1}>{scopeName}</Text>
                <View style={{ width: 16, flexShrink: 0 }}><Icon name="chevronDown" size={16} color={c.muted} /></View>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable onPress={() => { if (p.hasGroups) p.onPickGroup(); else openInvite('group'); }} style={(st) => [s.group, dim(st)]} accessibilityRole="button" accessibilityLabel={`Группа: ${groupLabel}`}>
                <Text style={[s.groupT, { color: c.text }]} numberOfLines={1}>{groupLabel}</Text>
                <View style={{ width: 14, flexShrink: 0 }}><Icon name="chevronDown" size={14} color={c.muted} /></View>
              </Pressable>
              <View style={s.grow} />
              <FeedbackShortcut />
              <Pressable onPress={() => { setKind(null); setQuery(''); }} style={(st) => [s.btn, dim(st)]} accessibilityRole="button" accessibilityLabel="Поиск">
                <Icon name="search" size={20} color={c.text} />
              </Pressable>
              <Pressable onPress={p.onOpenNews ?? p.onOpenFeed} style={(st) => [s.btn, dim(st)]} accessibilityRole="button"
                accessibilityLabel={p.hasNews ? 'Уведомления, есть новые' : 'Уведомления'}>
                <Icon name="bell" size={20} color={c.text} />
                {p.hasNews ? <View style={[s.dot, { backgroundColor: c.red }]} /> : null}
              </Pressable>
              <Pressable onPress={p.onOpenSettings} style={(st) => [s.btn, dim(st)]} accessibilityRole="button" accessibilityLabel="Профиль и настройки">
                <View style={[s.me, { backgroundColor: feedAvatar(p.me.color, t).color }]}>
                  <Text style={[s.meT, { color: feedAvatar(p.me.color, t).ink }]}>{p.me.letter}</Text>
                  {WINTER ? <SnowCap seed={21} inset={0} low /> : null}
                </View>
              </Pressable>
            </>
          )}
        </View>
        {searching ? (
          <>
            <SearchField value={query ?? ''} onChange={setQuery} placeholder="Поиск по всем записям" />
            <FindTabs items={FILTERS} value={kind ?? 'all'} onChange={(k) => setKind(k === 'all' ? null : k)} />
          </>
        ) : null}
      </View>

      <ScrollView key={searching ? `results:${kind ?? 'all'}` : 'summary'} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: side, paddingTop: 0, paddingBottom: p.insets.bottom + density.nav + density.px(28) }}>
        {searching ? (
          !q ? (
            <Recent rows={p.recall(recent)} render={found1} />
          ) : found.length ? (
            <>
              {SECTIONS.map(([title, inText]) => {
                const total = found.filter((h) => !!h.inText === inText).length;
                const rows = hits.filter((h) => !!h.inText === inText);
                return total ? (
                  <View key={title}>
                    <FoundHead title={title} extra={rows.length < total ? `${rows.length} из ${total}` : String(total)} />
                    {rows.map(found1)}
                  </View>
                ) : null;
              })}
            </>
          ) : (
            <View style={s.nothing}>
              <Icon name="search" size={26} color={c.muted} />
              <Text style={[s.headT, { color: c.text }]}>Ничего не найдено</Text>
              <Text style={[s.nothingT, { color: c.muted }]}>{kind ? `В разделе «${kindLabel}» совпадений нет.` : scope ? `В «${scopeName}» совпадений нет.` : 'Попробуйте другое слово или часть названия.'}</Text>
              {!scope && !kind ? (
                <Pressable onPress={() => setQuery('')} style={(st) => [s.more, dim(st)]} accessibilityRole="button">
                  <Text style={[s.linkT, { color: c.accent }]}>Очистить поиск</Text>
                </Pressable>
              ) : null}
              {scope ? (
                <Pressable onPress={() => setScope(null)} style={(st) => [s.more, dim(st)]} accessibilityRole="button">
                  <Text style={[s.linkT, { color: c.accent }]}>Искать везде</Text>
                </Pressable>
              ) : null}
              {kind ? (
                <Pressable onPress={() => setKind(null)} style={(st) => [s.more, dim(st)]} accessibilityRole="button">
                  <Text style={[s.linkT, { color: c.accent }]}>Во всех разделах</Text>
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
            <View style={[s.quick, { borderBottomColor: c.hair, gap: narrow ? 0 : 2 }]}>
              {KINDS.map(([kind, label, , path]) => (
                <Pressable key={kind} onPress={() => createItem(kind)} style={(st) => [s.qa, dim(st)]} accessibilityRole="button" accessibilityLabel={kind === 'watch' ? 'Смотреть: добавить фильм' : `Создать: ${label}`}>
                  <KindMark kind={kind} path={path} w={44} h={38} icon={22} plus={17} />
                  <Text style={[s.qaT, narrow && s.qaTN, { color: c.text }]} numberOfLines={1}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {sync ? (
              <Pressable onPress={p.onSync} style={(st) => [s.sync, { borderColor: c.hair }, dim(st)]} accessibilityRole="button">
                <View style={[s.syncDot, { backgroundColor: c.muted }]} />
                <Text style={[s.syncT, { color: c.muted }]} numberOfLines={2}>{sync}</Text>
              </Pressable>
            ) : null}
            {p.rejected && !p.offline ? (
              <Pressable onPress={p.onSync} style={(st) => [s.unsent, { backgroundColor: t.dark ? '#3b2a1b' : '#f8e9d8' }, dim(st)]} accessibilityRole="button">
                <Icon name="lock" size={16} strokeWidth={1.8} color={t.dark ? '#f0b98a' : '#8a4b17'} />
                <Text style={[s.unsentT, s.grow, { color: t.dark ? '#f0b98a' : '#8a4b17' }]} numberOfLines={1}>{p.rejected === 1 ? 'Правка не отправлена' : `Не отправлено правок: ${p.rejected}`}</Text>
                <Text style={[s.unsentT, { color: t.dark ? '#f0b98a' : '#8a4b17' }]}>Открыть</Text>
                <Icon name="chevronRight" size={14} color={t.dark ? '#f0b98a' : '#8a4b17'} />
              </Pressable>
            ) : null}
            {p.hasGroups ? (
              <>
                <Head first today title="Сегодня" extra={p.today.length ? `${done} из ${p.today.length}` : undefined} link="Все дела" linkLabel="Все дела на сегодня" onLink={() => p.onAllTasks()} />
                {shown.map((h, index) => <Row key={h.key} separator={index > 0} hit={h} h={h.sub ? rowH : shortH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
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
              <View style={s.invite}>
                <Text style={[s.headT, { color: c.text }]} accessibilityRole="header">Планируйте вместе</Text>
                <Text style={[s.inviteText, s.inviteLead, { color: c.muted }]}>{SOLO_TEXT}</Text>
                <View style={s.inviteActions}>
                  <GroupInvitation onCreate={p.onCreateGroup} onJoin={p.onJoinGroup} />
                </View>
              </View>
            )}
            <Head title="Активность" link="Вся лента" onLink={p.onOpenFeed} />
            {p.activity.length ? p.activity.slice(0, 3).map((e, index) => (
              <FeedRow key={e.id} compact separator={index > 0} letter={e.letter} {...feedAvatar(e.color, t)}
                name={e.title} text={e.detail} target={e.target} info={e.info} meta={e.time}
                fresh={e.fresh} gone={e.gone} blocked={e.blocked}
                onPress={() => p.onEvent(e.id, false)} onLongPress={() => p.onEvent(e.id, true)} />
            )) : <Empty text="Здесь появятся ваши действия и изменения от участников группы." />}
            {p.hasGroups && p.tomorrow.length ? (
              <>
                <Head title="Завтра" extra={p.tomorrowLabel} link="Все дела" linkLabel={`Все дела на завтра, ${p.tomorrowLabel}`}
                  onLink={() => p.onAllTasks(true)} />
                {p.tomorrow.slice(0, 2).map((h, index) => <Row key={h.key} separator={index > 0} hit={h} h={h.sub ? rowH : shortH} onOpen={p.onOpen} onToggle={p.onToggle} />)}
              </>
            ) : null}
            {!sync && p.pending ? <Empty text={`Ожидают отправки · ${p.pending}`} /> : null}
          </>
        )}
      </ScrollView>

      <Sheet visible={scoping} onClose={() => setScoping(false)} compact>
        <Text style={[s.headT, { color: c.text }]} accessibilityRole="header">Где искать</Text>
        {[{ id: null, name: 'Везде' }, ...p.scopes].map((x) => (
          <Pressable key={x.id ?? 'all'} onPress={() => { setScope(x.id); setScoping(false); }} style={(st) => [s.scopeRow, { borderBottomColor: c.hair }, dim(st)]}
            accessibilityRole="radio" accessibilityState={{ checked: scope === x.id }} aria-checked={scope === x.id}>
            <Text style={[s.title, s.grow, { color: c.text }]} numberOfLines={1}>{x.name}</Text>
            {scope === x.id ? <Icon name="check" size={18} color={c.accent} /> : null}
          </Pressable>
        ))}
      </Sheet>
      {!searchPage && !searching && <BottomNav active="home" onSelect={(tab) => {
        if (searching) setQuery(null);
        if (tab !== 'home') p.onNavigate(tab);
      }} onAdd={() => setAdding(true)} onRec={p.onRec}
        style={{ position: 'absolute', left: 0, right: 0, bottom: p.insets.bottom }} />}
      <AddSheet visible={adding} onClose={closeAdd} onCreate={createItem} />
      <InviteSheet visible={inviting} reason={inviteReason} side={side} narrow={narrow} onClose={closeInvite}
        onCreateGroup={p.onCreateGroup} onJoinGroup={p.onJoinGroup} />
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
  dot: { position: 'absolute', top: 10, right: 10, width: 7, height: 7, borderRadius: 3.5 },
  me: { width: px(34), height: px(34), borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  meT: { fontFamily: fonts.sans600, fontSize: 16 },
  h1Row: { flexDirection: 'row', alignItems: 'center', gap: px(8) },
  h1Base: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(12) },
  snowman: { flexShrink: 0 },
  h1: T.h1,
  date: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19, flexShrink: 1, textAlign: 'right', marginRight: px(8) },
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
  unsent: { minHeight: hit(44), borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: px(8), paddingHorizontal: px(12), marginVertical: px(6) },
  unsentT: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  syncDot: { width: 6, height: 6, borderRadius: 3 },
  syncT: { flex: 1, fontFamily: fonts.sans500, fontSize: 12, lineHeight: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: px(8), minHeight: px(40), marginTop: px(11) },
  headFirst: { marginTop: px(2) },
  headToday: { minHeight: px(44) },
  headT: { ...T.sectionTitle, flexShrink: 1 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: px(4), flexShrink: 1, minWidth: 0 },
  count: { ...T.rowMeta, flexShrink: 1 },
  link: { marginLeft: 'auto', minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: px(3), flexShrink: 0 },
  headLinkT: { fontFamily: fonts.sans500, fontSize: 14 },
  linkT: { fontFamily: fonts.sans500, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: HAIR },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: px(10), paddingVertical: px(7) },
  stripe: { width: 2, alignSelf: 'stretch', borderRadius: 1, marginVertical: px(2) },
  time: { ...T.rowMeta, minWidth: px(44), flexShrink: 0, textAlign: 'left', fontVariant: ['tabular-nums'] },
  timeN: { minWidth: px(38) },
  taskRow: { borderBottomWidth: 0 },
  taskMain: { gap: px(11), paddingVertical: px(4) },
  taskTime: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16, minWidth: px(46) },
  taskStripe: { width: 3, height: px(38), alignSelf: 'center', borderRadius: 1.5, marginVertical: 0 },
  taskSub: { marginTop: 0 },
  title: T.rowTitle,
  sub: { ...T.rowMeta, marginTop: px(1) },
  // Квадрат по центру области нажатия и в 2px от правого края строки
  check: { width: hit(44), minHeight: hit(44), alignItems: 'center', justifyContent: 'center', marginRight: 2 - (hit(44) - px(21)) / 2 },
  box: { width: px(21), height: px(21), borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  empty: { ...T.secondary, paddingVertical: px(12) },
  more: { minHeight: hit(44), justifyContent: 'center' },
  nothing: { paddingTop: px(34), paddingHorizontal: px(24), alignItems: 'center', gap: px(10) },
  nothingT: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  back: { width: hit(44), height: hit(44), marginLeft: -px(12), alignItems: 'center', justifyContent: 'center' },
  searchT: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  scope: { minHeight: hit(44), maxWidth: '55%', flexDirection: 'row', alignItems: 'center', gap: px(3) },
  scopeT: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  scopeRow: { minHeight: hit(48), flexDirection: 'row', alignItems: 'center', gap: px(8), borderBottomWidth: HAIR },
  invite: { paddingTop: px(8) },
  inviteHead: { marginBottom: px(4) },
  inviteText: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  inviteLead: { marginTop: px(8) },
  inviteActions: { marginTop: px(9) },
}));
