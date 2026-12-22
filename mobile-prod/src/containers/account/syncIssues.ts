// Синхронизация и работа без сети: что ждёт отправки, что сервер отклонил, разбор конфликтов правок дела
import type { Op, TaskOp } from '@/lib/ops';
import { supersedeKey, type Quarantined } from '@/lib/quarantine';
import { flushStorage } from '@/lib/storage';
import { useStore } from '@/lib/store';
import { syncNow } from '@/lib/sync';
import type { Task } from '@/lib/types';
import { canEditTask } from '@/lib/visibility';

type Action = { label: string; onPress: () => void; danger?: true };
type Put = Extract<Op, { op: 'task.put' }>;
type Ctx = { live: Task; op: Put; base: TaskOp };
/** Подпись и поля, которые сравниваются и переносятся вместе */
type Field = [string, string[]];

const PAGE = 3;
const GONE = 'Дело недоступно или изменилось — разбор невозможен';
const CODES: Record<string, string> = { task_missing: 'дело удалено или недоступно', task_conflict: 'конфликт правок', forbidden: 'нет доступа', not_member: 'нет доступа', bad_member: 'участник не найден', not_found: 'запись не найдена' };
const KINDS: Record<string, string> = { 'watch.put': 'Фильм или сериал', 'item.delete': 'Удаление записи', 'wish.delete': 'Удаление хотелки', 'wish.gift': 'Отметка подарка', 'topic.delete': 'Удаление заметки', 'idea.delete': 'Удаление идеи', 'link.put': 'Связь записей', 'link.delete': 'Удаление связи', 'group.join': 'Вступление в группу', 'group.leave': 'Выход из группы', profile: 'Профиль', prefs: 'Напоминания' };
/** Разрешённые поля дела: без id, групп, автора и видимости */
const FIELDS: Field[] = [['Название', ['title']], ['Описание', ['note']], ['Время', ['date', 'time', 'endDate', 'endTime']], ['Выполнение', ['doneAt']], ['Повтор', ['repeat']], ['Отметки повторов', ['doneDates', 'skipDates']], ['Напоминания', ['reminders']], ['Участники', ['people']], ['План', ['parentId']], ['Тип', ['kind', 'celebrant']]];
const DEF: Record<string, unknown> = { note: '', kind: 'task', doneDates: [], skipDates: [], people: [] };

const st = () => useStore.getState();
const notice = (label: string) => st().notice(label);

export function openSyncIssues(): void {
  const sess = st().session;
  if (!sess) return;
  const alive = () => st().session === sess;

  function menu(title: string, actions: Action[]): void {
    st().setMenu({ title, actions: actions.map((a) => ({ ...a, onPress: () => { if (alive()) a.onPress(); } })) });
  }

  const clip = (t: unknown) => {
    const x = String(t ?? '').replace(/\s+/g, ' ').trim();
    return x.length > 30 ? `${x.slice(0, 29)}…` : x || 'без названия';
  };

  /** Название только у своих записей; чужие — общей подписью */
  function nameOf(o: Op, me: string | undefined): string {
    switch (o.op) {
      case 'task.put':
        return !o.task.ownerId || o.task.ownerId === me ? `Дело «${clip(o.task.title)}»` : 'Чужое дело';
      case 'wish.put':
        return `Хотелка «${clip(o.wish.title)}»`;
      case 'topic.put':
        return `Заметка «${clip(o.topic.title)}»`;
      case 'idea.put':
        return `Идея «${clip(o.idea.text)}»`;
      case 'group.create':
        return `Группа «${clip(o.group.name)}»`;
      default:
        return KINDS[o.op] ?? 'Изменение группы';
    }
  }

  const row = (q: Quarantined, me: string | undefined) => `${nameOf(q.op, me)} — ${CODES[q.code] ?? 'отказ сервера'}${q.state === 'done' ? '' : ' · повторим'}`;

  const val = (o: object, f: string) => (o as Record<string, unknown>)[f] ?? DEF[f] ?? null;
  const stable = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(stable).join(',')}]`
      : v && typeof v === 'object'
        ? `{${Object.entries(v).filter(([, x]) => x != null).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join(',')}}`
        : JSON.stringify(v ?? null);
  const same = (a: object, b: object, fs: string[]) => fs.every((f) => stable(val(a, f)) === stable(val(b, f)));

  function show(f: Field, t: object): string {
    if (f[1][0] === 'title' || f[1][0] === 'note') return clip(val(t, f[1][0]));
    if (f[1][0] !== 'date') return '';
    const [d, tm, ed, et] = f[1].map((k) => val(t, k) as string | null);
    return [d ?? 'без даты', tm, (ed || et) && '–', ed, et].filter(Boolean).join(' ');
  }

  /** Можно ли разбирать: сессия, доступ к живому делу, base, нет новых правок и более поздних отказов */
  function check(q: Quarantined): Ctx | null {
    const s = st(), o = q.op, me = s.me?.id;
    if (!alive() || !me || o.op !== 'task.put' || q.code !== 'task_conflict' || !o.base || typeof o.base !== 'object') return null;
    const k = supersedeKey(o);
    const live = s.tasks.find((t: Task) => t.id === o.task.id);
    if (!live || (o.task.ownerId && live.createdBy !== o.task.ownerId) || !canEditTask(live, s.groups, me) || s.outbox.some((x: Op) => supersedeKey(x) === k)) return null;
    return s.quarantine.filter((x: Quarantined) => supersedeKey(x.op) === k).pop() === q ? { live, op: o, base: o.base } : null;
  }
  const fresh = (c: Ctx, q: Quarantined) => check(q)?.live === c.live;

  async function resolve(q: Quarantined): Promise<void> {
    if (!check(q)) return void notice(GONE);
    if (st().undo?.restore || st().outbox.length) return void notice('Сначала дождитесь отправки текущих правок');
    try {
      await syncNow();
    } catch {
      if (alive()) notice('Не удалось загрузить свежую версию дела');
      return;
    }
    if (!alive()) return;
    if (st().net !== 'ok' || st().outbox.length) return void notice('Не удалось загрузить свежую версию дела');
    const c = check(q);
    if (!c) return void notice(GONE);
    const take: Field[] = [], clash: Field[] = [];
    for (const f of FIELDS) {
      if (same(c.op.task, c.base, f[1]) || same(c.op.task, c.live, f[1])) continue;
      (same(c.live, c.base, f[1]) ? take : clash).push(f);
    }
    if (!take.length && !clash.length) return void notice('Ваши изменения уже есть в деле — отказ можно убрать');
    choose(c, q, take, clash, 0);
  }

  function choose(c: Ctx, q: Quarantined, take: Field[], clash: Field[], i: number): void {
    if (i >= clash.length) return confirm(c, q, take);
    if (!fresh(c, q)) return void notice(GONE);
    const f = clash[i]!, m = show(f, c.op.task), g = show(f, c.live);
    menu(`Конфликт: ${f[0]}${m ? `\nМой: ${m}\nГруппы: ${g}` : ''}`, [
      { label: 'Мой вариант', onPress: () => choose(c, q, [...take, f], clash, i + 1) },
      { label: 'Вариант группы', onPress: () => choose(c, q, take, clash, i + 1) },
    ]);
  }

  function confirm(c: Ctx, q: Quarantined, take: Field[]): void {
    if (!fresh(c, q)) return void notice(GONE);
    menu(take.length ? `Сохранить в деле: ${take.map((f) => f[0]).join(', ')}?` : 'Оставить вариант группы и убрать отказ?', [
      {
        label: 'Применить',
        onPress: () => {
          if (!fresh(c, q)) return void notice(GONE);
          const s = st(), next: Task = { ...c.live };
          for (const f of take) for (const k of f[1]) (next as Record<string, unknown>)[k] = val(c.op.task, k);
          useStore.setState({
            ...(take.length ? { tasks: s.tasks.map((t: Task) => (t === c.live ? next : t)) } : {}),
            quarantine: s.quarantine.filter((x: Quarantined) => x !== q),
          });
          void flushStorage();
          notice(take.length ? 'Правки в очереди на отправку' : 'Сохранён вариант группы');
        },
      },
    ]);
  }

  function drop(q: Quarantined): void {
    menu('Убрать отказ из списка? Это изменение не будет отправлено', [
      {
        label: 'Убрать',
        danger: true,
        onPress: () => {
          const s = st();
          if (q.state !== 'done' || !s.quarantine.includes(q)) return;
          useStore.setState({ quarantine: s.quarantine.filter((x: Quarantined) => x !== q) });
          void flushStorage();
          notice('Убрано');
        },
      },
    ]);
  }

  async function retry(): Promise<void> {
    try {
      await syncNow();
    } catch {
      if (alive()) notice('Не удалось отправить');
      return;
    }
    if (alive()) main();
  }

  function entry(q: Quarantined): void {
    const s = st();
    if (!s.quarantine.includes(q)) return void notice('Этой записи уже нет');
    const acts: Action[] = [];
    if (check(q)) acts.push({ label: 'Разобрать конфликт', onPress: () => void resolve(q) });
    acts.push(q.state === 'done' ? { label: 'Убрать из списка', danger: true, onPress: () => drop(q) } : { label: 'Повторить отправку', onPress: () => void retry() });
    menu(row(q, s.me?.id), acts);
  }

  function list(title: string, rows: Action[], from = 0): void {
    if (!rows.length) return void notice(`${title}: пусто`);
    const to = Math.min(from + PAGE, rows.length);
    menu(`${title}: ${from + 1}–${to} из ${rows.length}`, [
      ...rows.slice(from, to),
      ...(to < rows.length ? [{ label: 'Дальше', onPress: () => list(title, rows, to) }] : []),
      { label: 'Назад', onPress: () => (from ? list(title, rows, from - PAGE) : main()) },
    ]);
  }

  function main(): void {
    const s = st(), me = s.me?.id;
    const pend = [...new Map(s.outbox.map((o: Op): [string, Op] => [supersedeKey(o), o])).values()];
    menu(`${s.net === 'ok' ? 'В сети' : 'Нет связи'} · ждут отправки: ${pend.length} · отклонено: ${s.quarantine.length}`, [
      { label: `Ожидают отправки (${pend.length})`, onPress: () => list('Ожидают отправки', pend.map((o) => ({ label: nameOf(o, me), onPress: () => notice('Отправится при синхронизации') }))) },
      { label: `Отклонённые (${s.quarantine.length})`, onPress: () => list('Отклонённые', [...st().quarantine].reverse().map((q: Quarantined) => ({ label: row(q, me), onPress: () => entry(q) }))) },
      { label: 'Повторить отправку', onPress: () => void retry() },
    ]);
  }

  main();
}
