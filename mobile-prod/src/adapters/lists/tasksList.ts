/**
 * C-List: дела текущей группы списком по разделам ПРОШЛО / СЕГОДНЯ / БЕЗ ДАТЫ / ЗАВТРА / НЕДЕЛЯ / ПОЗЖЕ.
 * Все дела вида, сделанные — с галочкой. У серии — все отмеченные разы и ближайший неотмеченный, план — строкой с подзадачами.
 */
import { isFreshEvent } from '@/lib/activity';
import { PERSONAL, PERSONAL_NAME, scopeTasks } from '@/lib/visibility';
import { dayNo, isoOf, type IsoDate } from '@/lib/calendarLayout';
import { sortKey } from '@/lib/dates';
import { instance, listInstances, taskKey } from '@/lib/recur';
import { lastDay, peopleOf } from '@/lib/span';
import type { PersonColor, Task } from '@/lib/types';
import { pad2, weekday } from '@/screens/calendar/format';
import type { Owners, PlanItem, PlanStep, TaskItem, TaskListEntry, TaskSection, TasksListScreenProps } from '@/screens/lists/TasksListScreen';
import { colorOf, meBadge, type ColorMap } from '../common/people';
import { visibleFor } from '../calendar/events';
import { kidsOf, parseKey, planIds } from '../common/tasks';
import { dayMonthShort, dayShort, rangeDays } from '../common/when';
import type { Clock, DataOf, Snapshot } from '../snapshot';

export type ListSection = 'past' | 'today' | 'none' | 'tomorrow' | 'week' | 'later' | 'done';

export const LIST_SECTIONS: readonly ListSection[] = ['past', 'today', 'none', 'tomorrow', 'week', 'later', 'done'];

/** Свёрнуты, пока их не раскрыли (хранилище: collapsedSections) */
export const COLLAPSED_BY_DEFAULT: readonly ListSection[] = ['past', 'done'];

const LABEL: Record<ListSection, string> = {
  past: 'Прошло',
  today: 'Сегодня',
  none: 'Без даты',
  tomorrow: 'Завтра',
  week: 'Неделя',
  later: 'Позже',
  done: 'Сделано',
};

type Span = Pick<Task, 'date' | 'time' | 'endDate' | 'endTime'>;

/**
 * Раздел дела относительно сегодня. Сегодняшние дела остаются в СЕГОДНЯ и после своего времени (как в макете C-List),
 * многодневное, которое идёт сегодня, — тоже. НЕДЕЛЯ — до воскресенья этой недели
 */
export function sectionOf(t: Span, today: IsoDate): ListSection {
  if (!t.date) return 'none';
  const diff = dayNo(t.date) - dayNo(today);
  if (diff < 0) return (lastDay(t) ?? t.date) >= today ? 'today' : 'past';
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return diff <= 6 - weekday(today) ? 'week' : 'later';
}

/** Подпись справа в шапке раздела: «ПН 05», «ВТ 06», «07—11»; у разделов без своих дат — число дел */
function sectionDate(section: ListSection, today: IsoDate, count: number): string {
  const t = dayNo(today);
  switch (section) {
    case 'today':
      return dayShort(today);
    case 'tomorrow':
      return dayShort(isoOf(t + 1));
    case 'week':
      return rangeDays(isoOf(t + 2), isoOf(t + 6 - weekday(today)), { pad: true });
    default:
      return pad2(count);
  }
}

/** Время в строке: в СЕГОДНЯ и ЗАВТРА — «09:30» / «—», в НЕДЕЛЕ — день «СБ 10», дальше и раньше — «17 ОКТ» */
function timeCell(t: Task, section: ListSection): string {
  if (!t.date) return '—';
  if (section === 'today' || section === 'tomorrow') return t.time ?? '—';
  return section === 'week' ? dayShort(t.date) : dayMonthShort(t.date);
}

const ownersOf = (t: Task, colors: ColorMap): Owners => {
  const [a = t.createdBy, b] = peopleOf(t);
  const first: PersonColor = colorOf(colors, a);
  return b ? [first, colorOf(colors, b)] : [first];
};


function planItem(plan: Task, kids: Task[], colors: ColorMap): PlanItem {
  const steps: PlanStep[] = kids.map((k) => ({ id: k.id, title: k.title, when: k.date ? dayShort(k.date) : '—', done: !!k.doneAt }));
  const done = steps.filter((st) => st.done).length;
  const [owner = plan.createdBy] = peopleOf(plan);
  return {
    kind: 'plan',
    id: plan.id,
    title: plan.title,
    progress: steps.length ? `${done}/${steps.length}` : undefined,
    range: plan.date ? rangeDays(plan.date, lastDay(plan) ?? plan.date) : '—',
    color: colorOf(colors, owner),
    ...(plan.doneAt && { done: true }),
    steps,
  };
}

const taskItem = (t: Task, section: ListSection, colors: ColorMap): TaskItem => ({
  kind: 'task',
  id: taskKey(t),
  title: t.title,
  time: timeCell(t, section),
  owners: ownersOf(t, colors),
  done: !!t.doneAt,
  ...(t.hidden && { hidden: true }),
  ...(t.kind && t.kind !== 'task' && { taskType: t.kind }),
  ...(t.repeat && { repeat: true }),
});

/** Подпись строки для экрана: «18:30 · Я и Участник». Я — первым и по id; единственный исполнитель я — без имени */
function captionOf(t: Task, shownTime: string | undefined, meId: string, names: ReadonlyMap<string, string>): string | undefined {
  const assigned = peopleOf(t);
  const ids = [...new Set<string>(assigned.length ? assigned : [t.createdBy])];
  const others = ids.flatMap((id) => (id === meId ? [] : [names.get(id) ?? ''])).filter(Boolean);
  const people = others.length && ids.includes(meId) ? ['Я', ...others] : others;
  const who = people.length > 1 ? `${people.slice(0, -1).join(', ')} и ${people[people.length - 1]}` : people[0];
  const time = t.date && t.time && t.time !== shownTime ? t.time : undefined;
  return [time, who].filter(Boolean).join(' · ') || undefined;
}

type ListScope = Pick<Snapshot, 'tasks' | 'currentGroupId' | 'groups' | 'me'>;

const scoped = (s: ListScope) => scopeTasks(s.tasks, { viewId: s.currentGroupId, groups: s.groups, meId: s.me.id });

/**
 * Якорь входа в список: разделы и порядок строк, какими их увидели при входе.
 * Пока список открыт (та же группа, день и пользователь), отметка и снятие не перекладывают строки
 */
export type ListAnchor = {
  readonly groupId: Snapshot['currentGroupId'];
  readonly meId: Snapshot['me']['id'];
  readonly today: IsoDate;
  /** Строки по порядку: ключ (taskKey) и раздел */
  readonly rows: readonly { readonly key: string; readonly section: ListSection }[];
  /** Подпись дела при входе: поменялись даты, время, серия или план — дело раскладывается заново */
  readonly sigs: ReadonlyMap<string, string>;
};

/** Что определяет место дела в списке (кроме отметок) */
const sigOf = (t: Task) =>
  JSON.stringify([t.date ?? null, t.time ?? null, t.endDate ?? null, t.endTime ?? null, t.repeat ?? null, t.skipDates ?? [], t.parentId ?? null]);

/** Порядок в разделе: БЕЗ ДАТЫ — новые сверху; СДЕЛАНО — свежие сверху (без даты — по отметке); остальные — по дате и времени */
const compareIn =
  (section: ListSection) =>
  (a: Task, b: Task): number =>
    section === 'none'
      ? b.createdAt.localeCompare(a.createdAt)
      : section === 'done'
        ? (b.date ?? b.doneAt ?? '').localeCompare(a.date ?? a.doneAt ?? '')
        : sortKey(a.date, a.time).localeCompare(sortKey(b.date, b.time));

/** Слияние: закреплённые строки не меняют порядок, новые встают по правилу раздела */
function merge(a: Task[], b: Task[], cmp: (x: Task, y: Task) => number): Task[] {
  const out: Task[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && cmp(a[i], b[j]) <= 0)) out.push(a[i++]);
    else out.push(b[j++]);
  }
  return out;
}

/**
 * Раскладка дел вида по разделам (только непустые, в порядке LIST_SECTIONS).
 * Без якоря: все дела, сделанные — зачёркнутыми; у серии — все отмеченные разы и ближайший неотмеченный;
 * сделанное из прошлого и без даты — в СДЕЛАНО. С якорем: дела, чьи даты и серия не менялись, остаются
 * своими строками в своих разделах и порядке, статус — живой; изменённые и новые раскладываются заново
 */
export function listLayout(tasks: Task[], today: IsoDate, anchor?: Pick<ListAnchor, 'rows' | 'sigs'> | null): [ListSection, Task[]][] {
  const own = new Set(tasks.map((t) => t.id));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  // Подзадачи — под своим планом
  const isKid = (t: Task) => !!t.parentId && own.has(t.parentId);
  const pinned = (t: Task) => !!anchor && !isKid(t) && anchor.sigs.get(t.id) === sigOf(t);
  const rows: { task: Task; section: ListSection; pin: boolean }[] = [];
  for (const { key, section } of anchor?.rows ?? []) {
    const { id, occ } = parseKey(key);
    const t = byId.get(id);
    if (t && pinned(t)) rows.push({ task: occ ? instance(t, occ) : t, section, pin: true });
  }
  for (const t of listInstances(tasks.filter((x) => !pinned(x)), today, '')) {
    if (isKid(t)) continue;
    // Сделанное из прошлого и без даты — в СДЕЛАНО (свёрнуто); сегодняшнее и будущее — на месте зачёркнутым
    const at = sectionOf(t, today);
    rows.push({ task: t, section: t.doneAt && (at === 'past' || at === 'none') ? 'done' : at, pin: false });
  }
  return LIST_SECTIONS.flatMap((section): [ListSection, Task[]][] => {
    const cmp = compareIn(section);
    const here = rows.filter((r) => r.section === section);
    const list = merge(
      here.filter((r) => r.pin).map((r) => r.task),
      here.filter((r) => !r.pin).map((r) => r.task).sort(cmp),
      cmp,
    );
    return list.length ? [[section, list]] : [];
  });
}

/**
 * Якорь списка. Без prev (вход) — обычная раскладка текущих дел. С prev той же группы, пользователя и дня —
 * закреплённые строки остаются на местах, новые и изменённые встают по правилам и закрепляются с новой подписью
 */
export function tasksListAnchor(s: ListScope, clock: Pick<Clock, 'today'>, prev?: ListAnchor | null): ListAnchor {
  const { today } = clock;
  const tasks = scoped(s);
  const base = prev && prev.groupId === s.currentGroupId && prev.meId === s.me.id && prev.today === today ? prev : null;
  const rows = listLayout(tasks, today, base).flatMap(([section, list]) => list.map((t) => ({ key: taskKey(t), section })));
  const ids = new Set(rows.map((r) => parseKey(r.key).id));
  const sigs = new Map(tasks.filter((t) => ids.has(t.id)).map((t) => [t.id, sigOf(t)] as const));
  return { groupId: s.currentGroupId, meId: s.me.id, today, rows, sigs };
}

/**
 * Разделы списка: пустые не показываются. id строки дела — taskKey («id@дата» у раза серии), шага плана — id подзадачи.
 * anchor — якорь входа (tasksListAnchor): учитывается, только если совпадают группа, пользователь и сегодня.
 * display — подписи для экрана (captionOf); без него names — реальные имена через запятую
 */
export function tasksListSections(
  s: ListScope,
  colors: ColorMap,
  clock: Pick<Clock, 'today'>,
  collapsed: readonly string[] = [],
  anchor?: ListAnchor | null,
  hidden: readonly string[] = [],
  names?: ReadonlyMap<string, string>,
  display = false,
): TaskSection[] {
  const { today } = clock;
  const tasks = scoped(s);
  const plans = planIds(tasks);
  const pin = anchor && anchor.groupId === s.currentGroupId && anchor.meId === s.me.id && anchor.today === today ? anchor : null;
  const visible = visibleFor(hidden);
  return listLayout(tasks, today, pin).flatMap(([section, sorted]) => {
    const items: TaskListEntry[] = [];
    for (const t of sorted) {
      if (plans.has(t.id)) {
        const children = kidsOf(tasks, t.id);
        const shown = children.filter(visible);
        if (!visible(t) && !shown.length) continue;
        const plan = planItem(t, children, colors);
        if (shown.length !== children.length) {
          const ids = new Set(shown.map((k) => k.id));
          plan.steps = plan.steps.filter((k) => ids.has(k.id));
        }
        items.push(plan);
      } else if (visible(t)) {
        const item = taskItem(t, section, colors);
        const ids = peopleOf(t);
        if (names && display) {
          const caption = captionOf(t, item.time, s.me.id, names);
          if (caption) item.names = caption;
        } else if (names && ids.length > 1) item.names = ids.map((id) => names.get(id)).filter(Boolean).join(', ');
        items.push(item);
      }
    }
    return items.length ? [{ id: section, label: LABEL[section], date: sectionDate(section, today, items.length), items, collapsed: collapsed.includes(section) }] : [];
  });
}

/** Срез хранилища списка дел: правки хотелок, идей и «Смотреть» список не пересчитывают */
export type TasksListSnapshot = Pick<Snapshot, 'me' | 'groups' | 'currentGroupId' | 'tasks' | 'activity' | 'activitySeen'> & { collapsedSections: readonly string[] };

export function tasksListProps(
  s: TasksListSnapshot,
  colors: ColorMap,
  clock: Pick<Clock, 'today'>,
  anchor?: ListAnchor | null,
  hidden?: readonly string[],
  names?: ReadonlyMap<string, string>,
  display = false,
): DataOf<TasksListScreenProps> {
  const group = s.groups.find((g) => g.id === s.currentGroupId);
  return {
    groupLabel: s.currentGroupId === PERSONAL ? PERSONAL_NAME : (group?.name ?? ''),
    me: meBadge(s, colors),
    hasNews: s.activity.some((e) => isFreshEvent(e, s.me.id, s.activitySeen) && e.scope !== `u:${s.me.id}`),
    sections: tasksListSections(s, colors, clock, s.collapsedSections, anchor, hidden, names, display),
  };
}
