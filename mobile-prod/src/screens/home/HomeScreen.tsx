/** Домой: добавить запись, дела на сегодня и завтра, последние события */
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Sheet } from '@/components/Sheet';
import { BottomNav, Checkbox, fonts, Glyph, Icon, SectionBox, SheetHead, size as S, SnowCap, Snowfall, space, TopBar, type as T, useTheme, WIN, WINTER } from '@/ui';
import { createDensityStyles, useDensity } from '@/ui/density';
import { Text, useRowHeight } from '@/ui/ScaledText';
import { personTile } from '@/ui/useTheme';
import { GroupInvitation } from '../account/GroupInvitation';
import { FeedRow } from '../lists/components/FeedRow';
import { ADD_KINDS, AddSheet } from './AddSheet';
import { SearchScreen } from './SearchScreen';
import type { HomeHit, HomeKind, HomeProps } from './types';
import { spacing, radius, controlSize } from '@/ui/tokens';

const HOLD = 360;
/** Дел на сегодня без «Ещё» */
const SHORT = 4;
const dim = ({ pressed }: { pressed: boolean }) => (pressed ? { opacity: 0.55 } : null);

function TaskLine({ hit, first, onOpen, onToggle }: { hit: HomeHit; first: boolean; onOpen: HomeProps['onOpen']; onToggle: HomeProps['onToggle'] }) {
  const s = useStyles();
  const { c, person } = useTheme();
  const minHeight = useRowHeight(S.row);
  const [top, bottom = top] = hit.colors?.length ? hit.colors : hit.color ? [hit.color] : [];
  return (
    <View style={[s.row, { minHeight: first ? minHeight : minHeight + S.hairline, borderTopWidth: first ? 0 : S.hairline, borderTopColor: c.hair }]}>
      <View style={s.strip}>
        <View style={[s.half, { backgroundColor: top ? person(top) : c.hairStrong }]} />
        <View style={[s.half, { backgroundColor: bottom ? person(bottom) : c.hairStrong }]} />
      </View>
      <Checkbox checked={!!hit.done} onPress={() => onToggle(hit)} accessibilityLabel={`Выполнено: ${hit.title}`} tapWidth={44} tapHeight={44} />
      <Pressable
        style={(st) => [s.main, dim(st)]}
        onPress={() => onOpen(hit, false)}
        onLongPress={() => onOpen(hit, true)}
        delayLongPress={HOLD}
        accessibilityRole="button"
        accessibilityLabel={[hit.time, hit.title, hit.sub].filter(Boolean).join(', ')}
        accessibilityHint="Удерживайте, чтобы изменить"
      >
        <View style={s.copy}>
          <Text style={[T.rowTitle, hit.done && s.done, { color: hit.done ? c.muted : c.text }]} numberOfLines={2}>{hit.title}</Text>
          {hit.sub ? <Text style={[T.rowMeta, { color: c.muted }]} numberOfLines={1}>{hit.sub}</Text> : null}
        </View>
        {hit.time ? <Text style={[T.rowValue, { color: hit.done ? c.muted : c.text }]} numberOfLines={1}>{hit.time}</Text> : null}
      </Pressable>
    </View>
  );
}

/** Строка-действие в секции: «Дел нет», «Ещё 3» */
function LineButton({ label, name = label, first, onPress }: { label: string; name?: string; first?: boolean; onPress?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const minHeight = useRowHeight(S.row);
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={name}
      style={(st) => [s.line, { minHeight, borderTopWidth: first ? 0 : S.hairline, borderTopColor: c.hair }, dim(st)]}>
      <Text style={[s.lineText, { color: c.muted }]}>{label}</Text>
    </Pressable>
  );
}

/** Полоска состояния: нет сети, правка не отправлена */
function Notice({ text, action, danger, onPress }: { text: string; action?: string; danger?: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const ink = danger ? c.red : c.text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={(st) => [s.notice, { borderColor: danger ? c.red : c.border, backgroundColor: c.panel }, dim(st)]}>
      <Text style={[s.noticeText, { color: ink }]} numberOfLines={2}>{text}</Text>
      {action ? <Text style={[T.small, { color: ink }]}>{action}</Text> : null}
      <Icon name="chevronRight" size={12} strokeWidth={2.2} color={ink} />
    </Pressable>
  );
}

/** Четыре вида записей: значок с маленьким плюсом в рамке */
function QuickAdd({ onCreate }: { onCreate: (kind: HomeKind) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.quick, { borderColor: c.border, backgroundColor: c.panel }]}>
      {ADD_KINDS.map(({ kind, glyph, label }, i) => (
        <Pressable key={kind} onPress={() => onCreate(kind)} accessibilityRole="button"
          accessibilityLabel={kind === 'watch' ? 'Смотреть: добавить фильм' : `Создать: ${label}`}
          style={(st) => [s.cell, i > 0 && [s.cellNext, { borderLeftColor: c.border }], dim(st)]}>
          <View>
            <Glyph name={glyph} color={c.text} />
            <View style={[s.plus, { borderColor: c.border, backgroundColor: c.panel, boxShadow: `0 0 0 1px ${c.panel}` }]}>
              <Svg width={6} height={6} viewBox="0 0 6 6"><Path d="M3 0v6M0 3h6" stroke={c.text} strokeWidth={1.2} /></Svg>
            </View>
          </View>
          <Text style={[T.small, { color: c.text }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
        </Pressable>
      ))}
      {WINTER ? <SnowCap seed={12} inset={S.border} /> : null}
    </View>
  );
}

type InviteReason = 'group' | 'task' | 'watch';
const INVITE_TITLE: Record<InviteReason, string> = { group: 'Группа', task: 'Дела и календарь', watch: 'Фильмы' };

/** Приглашение в группу. Следующий экран открывается, только когда шторка снята */
function InviteSheet({ visible, reason, onClose, onCreateGroup, onJoinGroup }: {
  visible: boolean; reason: InviteReason; onClose: () => void; onCreateGroup: () => void; onJoinGroup: () => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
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
      <View style={s.sheet}>
        <SheetHead title={INVITE_TITLE[reason]} onClose={onClose} />
        <View style={[s.box, { borderColor: c.border, backgroundColor: c.panel }]}>
          <GroupInvitation onCreate={() => pick('create')} onJoin={() => pick('join')} />
        </View>
      </View>
    </Sheet>
  );
}

export function HomeScreen(p: HomeProps) {
  // Скрытый под поиском «Домой» видит тот же адрес: вид решается один раз, при открытии
  const pathname = usePathname();
  const [searchPage] = useState(() => pathname === '/search');
  return searchPage
    ? <SearchScreen insets={p.insets} search={p.search} scopes={p.scopes} recall={p.recall} onOpen={p.onOpen} onToggle={p.onToggle} />
    : <Home {...p} />;
}

function Home(p: HomeProps) {
  const s = useStyles();
  const theme = useTheme(), { c } = theme;
  const density = useDensity();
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
  const done = p.today.filter((h) => h.done).length;
  const shown = more ? p.today : p.today.slice(0, SHORT);
  const me = personTile(p.me.color, theme);
  const barTop = p.insets.top + S.topBarTop + WIN.bar;
  const contentTop = p.insets.top + density.listTabs + WIN.tabs;

  return (
    <View style={[s.root, { backgroundColor: c.bg }]}>
      {WINTER ? <Snowfall /> : null}
      <ScrollView showsVerticalScrollIndicator={false}
        style={{ marginTop: barTop + S.topBarHeight, marginBottom: p.insets.bottom + density.bottom + WIN.bottom }}
        contentContainerStyle={[s.content, { paddingTop: contentTop - barTop - S.topBarHeight, paddingBottom: density.px(spacing[8]) }]}>
        <QuickAdd onCreate={createItem} />
        {p.offline ? <Notice text="Нет сети" action={p.pending ? `Ждут ${p.pending}` : undefined} onPress={p.onSync} />
          : p.rejected ? <Notice danger text={p.rejected === 1 ? 'Правка не отправлена' : `Не отправлено правок: ${p.rejected}`} onPress={p.onSync} /> : null}

        {p.hasGroups ? null : (
          <SectionBox title="Группа" snow={WINTER ? 5 : undefined}>
            <GroupInvitation onCreate={p.onCreateGroup} onJoin={p.onJoinGroup} />
          </SectionBox>
        )}

        <SectionBox title="Сегодня" snow={WINTER && p.hasGroups ? 5 : undefined}
          action={{ label: 'Все дела', accessibilityLabel: 'Все дела на сегодня', onPress: () => p.onAllTasks() }}
          count={p.today.length ? `${done}/${p.today.length}` : '00'}>
          {shown.map((h, i) => <TaskLine key={h.key} first={i === 0} hit={h} onOpen={p.onOpen} onToggle={p.onToggle} />)}
          {p.today.length ? null : <LineButton first label="Дел нет" name="Дел нет. Добавить дело" onPress={() => createItem('task')} />}
          {p.today.length > SHORT ? <LineButton label={more ? 'Свернуть' : `Ещё ${p.today.length - SHORT}`} onPress={() => setMore(!more)} /> : null}
        </SectionBox>

        {p.hasGroups && p.tomorrow.length ? (
          <SectionBox title={`Завтра, ${p.tomorrowLabel}`} count={String(p.tomorrow.length)}
            action={{ label: 'Все дела', accessibilityLabel: `Все дела на завтра, ${p.tomorrowLabel}`, onPress: () => p.onAllTasks(true) }}>
            {p.tomorrow.slice(0, 2).map((h, i) => <TaskLine key={h.key} first={i === 0} hit={h} onOpen={p.onOpen} onToggle={p.onToggle} />)}
          </SectionBox>
        ) : null}

        <SectionBox title="Активность" action={{ label: 'Вся лента', onPress: p.onOpenFeed }}>
          {p.activity.length ? p.activity.slice(0, 3).map((e, i) => (
            <FeedRow key={e.id} compact separator={i > 0} letter={e.letter} {...personTile(e.color, theme)}
              name={e.title} text={e.detail} target={e.target} info={e.info} meta={e.time}
              fresh={e.fresh} gone={e.gone} blocked={e.blocked}
              onPress={() => p.onEvent(e.id, false)} onLongPress={() => p.onEvent(e.id, true)} />
          )) : <LineButton first label="Событий нет" />}
        </SectionBox>
        {/* Внизу: появление строки не сдвигает дела под пальцем */}
        {!p.offline && !p.rejected && p.pending ? <Notice text={`Ожидают отправки: ${p.pending}`} onPress={p.onSync} /> : null}
      </ScrollView>

      <TopBar
        style={[s.bar, { top: barTop }]}
        snow="full"
        lead={{ kind: 'group', label: groupLabel, name: `Группа: ${groupLabel}`, onPress: () => (p.hasGroups ? p.onPickGroup() : openInvite('group')) }}
        actions={[
          { key: 'feed', icon: 'bell', badge: p.hasNews, accessibilityLabel: p.hasNews ? 'Уведомления, есть новые' : 'Уведомления', onPress: p.onOpenNews ?? p.onOpenFeed },
          { key: 'me', letter: p.me.letter, fill: me.color, ink: me.ink, accessibilityLabel: 'Профиль и настройки', onPress: p.onOpenSettings },
        ]}
      />
      <BottomNav active="home" onSelect={(tab) => { if (tab !== 'home') p.onNavigate(tab); }} onAdd={() => setAdding(true)} onRec={p.onRec}
        man trees={p.hasGroups ? undefined : FIRST_TREES} style={[s.nav, { bottom: p.insets.bottom + S.navBottom }]} />
      <AddSheet visible={adding} onClose={closeAdd} onCreate={createItem} />
      <InviteSheet visible={inviting} reason={inviteReason} onClose={closeInvite} onCreateGroup={p.onCreateGroup} onJoinGroup={p.onJoinGroup} />
    </View>
  );
}

const FIRST_TREES = [20, 234];

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  root: { flex: 1 },
  bar: { position: 'absolute', left: space.side, right: space.side },
  nav: { position: 'absolute', left: space.side, right: space.side },
  content: { paddingHorizontal: space.side, gap: px(spacing[15]) },
  quick: { height: px(66), marginBottom: px(spacing[13]), flexDirection: 'row', borderRadius: radius.section, borderWidth: S.border },
  cell: { flex: 1, minWidth: 0, paddingTop: px(spacing[4]), alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, gap: px(spacing[6]) },
  cellNext: { borderLeftWidth: S.border },
  plus: { position: 'absolute', left: px(11) + 6, top: -4, width: controlSize[12], height: controlSize[12], borderRadius: radius.mark, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  half: { flex: 1 },
  main: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingVertical: px(spacing[5]), paddingRight: px(spacing[10]) },
  copy: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  done: { textDecorationLine: 'line-through' },
  line: { justifyContent: 'center', paddingHorizontal: px(spacing[12]) },
  lineText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  notice: { minHeight: px(controlSize[40]), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  noticeText: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  sheet: { paddingHorizontal: space.side, paddingBottom: spacing[18], gap: px(spacing[12]) },
  box: { borderRadius: radius.section, borderWidth: S.border },
}));
