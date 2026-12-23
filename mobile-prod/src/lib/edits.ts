/**
 * Правки данных из карточки и голоса: сохранение черновиков (saveDraftItems) и голосовые правки (applyChangeList).
 * Чистый модуль: без Expo и хранилища — хранилище только применяет результат.
 * Перенос плана подзадачи не двигает: вышедшие за период подсвечиваются «вне периода» (docs/redesign/DECISIONS.md)
 */
import { toISODate } from './dates';
import { normTitle } from './dupes';
import { uid } from './ids';
import { newTaskShare } from './visibility';
import { dayNo, instance, isoOf, nextOpen, occurrences } from './recur';
import { same } from './merge';
import { daysBetween, hhmm, normalizeEnd, peopleOf, shiftIso, toMin } from './span';
import type { ChangeDraft, ChangePatch, DraftItem, ID, Idea, Task, TaskReminderOverride, Topic, WatchItem, Wish } from './types';

/** При изменении названия или года очищаем данные предыдущего совпадения до повторного поиска. */
export function withFilmTitle(item: WatchItem, title: string, year = item.year): WatchItem {
  if (title === item.title && year === item.year) return item;
  const next = { ...item, title };
  delete next.kpId;
  delete next.kpIsSeries;
  delete next.description;
  delete next.rating;
  delete next.poster;
  delete next.suggestion;
  return next;
}

/** Списки, которые меняют карточка и голос */
export type Lists = {
  tasks: Task[];
  wishes: Wish[];
  watch: WatchItem[];
  topics: Topic[];
  ideas: Idea[];
  overrides: Record<ID, TaskReminderOverride>;
};

/* ---------- общие помощники ---------- */

/** Отметить (или снять отметку) у одного повтора серии */
export function toggleOcc(t: Task, occ: string | null, done: boolean): Task {
  if (!occ) return t;
  const set = new Set(t.doneDates ?? []);
  if (done) set.add(occ);
  else set.delete(occ);
  // Храним только недавние отметки: старше года — не нужны
  const yearAgo = toISODate(new Date(Date.now() - 366 * 86400000));
  return { ...t, doneDates: [...set].filter((d) => d >= yearAgo).sort() };
}

/** Удалить один раз серии («только этот раз») */
export const skipOcc = (t: Task, occ: string): Task => ({ ...t, skipDates: [...new Set([...(t.skipDates ?? []), occ])].sort() });

/** Поля дела из голосовой правки (без повтора — его серия меняет отдельно) */
function taskPatch(p: ChangePatch): Partial<Task> {
  return {
    ...(p.title !== undefined && { title: p.title }),
    ...(p.date !== undefined && { date: p.date }),
    ...(p.time !== undefined && { time: p.time }),
    ...(p.endDate !== undefined && { endDate: p.endDate }),
    ...(p.endTime !== undefined && { endTime: p.endTime }),
    ...(p.people !== undefined && { people: p.people }),
  };
}

/** Перенос голосом меняет только начало — конец едет на столько же (длительность не теряется) */
function keepDuration(old: Task, next: Task, p: { date?: string | null; time?: string | null; endDate?: string | null; endTime?: string | null }): Task {
  const out = { ...next };
  if (p.date !== undefined && p.endDate === undefined && old.date && old.endDate && next.date) out.endDate = shiftIso(old.endDate, daysBetween(old.date, next.date));
  const multi = !!old.endDate && !!old.date && old.endDate > old.date;
  if (p.time !== undefined && p.endTime === undefined && !multi && old.time && old.endTime && next.time) {
    const e = toMin(old.endTime) - toMin(old.time) + toMin(next.time);
    out.endTime = e < 24 * 60 ? hhmm(e) : null;
  }
  return out;
}

/** План сам не закрывается, даже когда все подзадачи сделаны; подзадачу вернули — закрытый план снова открыт */
export function syncParent(tasks: Task[], parentId: ID | null | undefined): Task[] {
  if (!parentId) return tasks;
  const kids = tasks.filter((t) => t.parentId === parentId);
  if (!kids.length) return tasks;
  // Все подзадачи сделаны — общее дело само не закрывается (закрывают его вручную);
  // подзадачу вернули в работу — закрытое общее дело снова открыто
  const all = kids.every((t) => t.doneAt);
  return tasks.map((t) => {
    if (t.id !== parentId || t.repeat) return t;
    if (!all && t.doneAt) return { ...t, doneAt: null };
    return t;
  });
}

/** Моя тема с таким названием (без учёта регистра и знаков) */
export const ownTopic = (topics: Topic[], meId: ID, title: string) => topics.find((t) => t.ownerId === meId && normTitle(t.title) === normTitle(title));

const lastDone = (t: Task): string | null => t.doneDates?.[t.doneDates.length - 1] ?? null;

/* ---------- выделенный раз серии ---------- */

/**
 * Значимые поля раза — с серией сравниваются только они (через same). Пустое описание — как без него, люди — как peopleOf,
 * kind по умолчанию task, only — false; false в share — явное скрытие от группы; у напоминаний [] ≠ «нет».
 * Не сравниваются: служебные поля, повтор и отметки (отметку раз уносит в серию), seriesOrigin, вычисляемые in/hidden/occ
 */
function occFields(t: Task) {
  const n = normalizeEnd(t);
  return {
    groupId: n.groupId,
    createdBy: n.createdBy,
    title: n.title,
    note: n.note || '',
    date: n.date ?? null,
    time: n.time ?? null,
    endDate: n.endDate ?? null,
    endTime: n.endTime ?? null,
    people: [...peopleOf(t)].sort(),
    parentId: n.parentId ?? null,
    kind: n.kind ?? 'task',
    celebrant: n.celebrant ?? null,
    only: !!n.only,
    share: n.share ?? {},
    reminders: n.reminders ?? null,
    ext: n.ext ?? null,
  };
}

/**
 * Выделенный раз (seriesOrigin) снова такой же, как актуальный раз серии, — вернуть его в серию: убрать свой пропуск
 * и отдельное дело, отметку — в doneDates, его напоминания — убрать. Не склеиваем: серии нет, нет пропуска,
 * дата не из серии, на дату несколько исключений, дело не моё (meId) или серия другого владельца, есть подзадачи или связи (linked)
 */
function rejoinSeries(
  tasks: Task[],
  overrides: Record<ID, TaskReminderOverride>,
  eid: ID,
  meId: ID | undefined,
  linked?: ReadonlySet<ID>,
): { tasks: Task[]; overrides: Record<ID, TaskReminderOverride>; id: ID } | null {
  const e = tasks.find((t) => t.id === eid);
  const o = e?.seriesOrigin;
  if (!e || !o || e.repeat || e.createdBy !== meId || linked?.has(eid) || tasks.some((t) => t.parentId === eid)) return null;
  const s = tasks.find((t) => t.id === o.id && t.id !== eid);
  const skips = s?.skipDates ?? [];
  if (!s?.repeat || !s.date || s.createdBy !== e.createdBy || !skips.includes(o.date)) return null;
  if (tasks.some((t) => t.id !== eid && t.seriesOrigin?.id === o.id && t.seriesOrigin?.date === o.date)) return null;
  if (!occurrences({ ...s, skipDates: [] }, o.date, o.date).includes(o.date)) return null;
  if (!same(occFields(e), occFields(instance(s, o.date))) || !same(overrides[eid], overrides[s.id])) return null;
  const done = new Set(s.doneDates ?? []);
  if (e.doneAt) done.add(o.date);
  else done.delete(o.date);
  const back: Task = { ...s, skipDates: skips.filter((d) => d !== o.date), doneDates: [...done].sort() };
  const rest = { ...overrides };
  delete rest[eid];
  return { tasks: syncParent(tasks.filter((t) => t.id !== eid).map((t) => (t.id === s.id ? back : t)), e.parentId), overrides: rest, id: s.id };
}

/* ---------- сохранение карточки ---------- */

/** id сохранённых записей (новых и изменённых) по порядку карточки; ideaTopicId — тема первой идеи */
export type SavedIds = ID[] & { ideaTopicId?: ID | null };

export type SaveCtx = { meId: ID; currentGroupId: ID | null; now: string; linkedTaskIds?: ReadonlySet<ID> };

/**
 * Сохранить черновики. ids — по одному на каждую запись, которую удалось сохранить:
 * новый id у созданной, прежний у изменённой. Не сохраняется: новое дело или «Смотреть» без группы
 * (нет текущей группы и нет плана), правка записи, которой уже нет
 */
export function saveDraftItems(lists: Lists, items: readonly DraftItem[], ctx: SaveCtx): { lists: Lists; ids: SavedIds } {
  const { meId, currentGroupId, now } = ctx;
  let { tasks, wishes, watch, overrides, topics, ideas } = lists;
  const ids: ID[] = [];
  const touched: ID[] = [];
  let ideaTopicId: ID | null | undefined;
  // Новая тема из карточки создаётся один раз, даже если её назвали у нескольких идей
  const topicFor = (title: string): ID => {
    const name = title.trim();
    const found = ownTopic(topics, meId, name);
    if (found) return found.id;
    const t: Topic = { id: uid(), ownerId: meId, title: name, groupIds: [], createdAt: now };
    topics = [...topics, t];
    return t.id;
  };
  const has = <T extends { id: ID }>(arr: T[], id: ID) => arr.some((x) => x.id === id);
  for (const it of items) {
    if (it.type === 'task') {
      const { mine, shared, repeat, ...data } = it.data;
      // Повтор без даты не бывает; повторяющееся дело не отмечается целиком
      const rep = data.date ? (repeat ?? null) : null;
      const fields = normalizeEnd({ ...data, repeat: rep, ...(shared !== undefined && { reminders: shared }) });
      // Обычное дело типа не хранит
      if (fields.kind === 'task') fields.kind = undefined;
      // Подзадача живёт в группе своего плана
      const parent = fields.parentId ? tasks.find((t) => t.id === fields.parentId && !t.parentId) : null;
      if (!parent) fields.parentId = null;
      // Новое: подзадача — в группе плана и с его видимостью, иначе — по текущему виду (группа или личный календарь)
      const place: Pick<Task, 'groupId' | 'share' | 'only'> = parent
        ? { groupId: parent.groupId, ...(parent.share && { share: parent.share }), ...(parent.only && { only: true }) }
        : newTaskShare(currentGroupId);
      let id = it.id;
      // Подзадачу вынули из плана или перенесли в другой — прежний план пересчитываем
      const oldParent = id ? tasks.find((t) => t.id === id)?.parentId : null;
      if (id) {
        if (has(tasks, id)) {
          ids.push(id);
          touched.push(id);
        }
        // Выделенный раз стал своей серией — связь снята явным null (так уйдёт на сервер)
        tasks = tasks.map((t) => (t.id === id ? { ...t, ...fields, ...(rep && { doneAt: null }), ...(rep && t.seriesOrigin && { seriesOrigin: null }) } : t));
      } else {
        id = uid();
        tasks = [...tasks, { id, ...place, createdBy: meId, doneAt: null, createdAt: now, ...fields }];
        ids.push(id);
      }
      // Видимость плана — у его подзадач та же
      if (id && !parent && (data.only !== undefined || data.share !== undefined)) {
        const planId = id;
        tasks = tasks.map((k) => (k.parentId === planId ? { ...k, only: !!fields.only, share: fields.share ?? {} } : k));
      }
      if (parent) tasks = syncParent(tasks, parent.id);
      if (oldParent && oldParent !== parent?.id) tasks = syncParent(tasks, oldParent);
      if (id) {
        overrides = { ...overrides };
        if (mine) overrides[id] = mine;
        else delete overrides[id];
      }
    } else if (it.type === 'wish') {
      const wid = it.id;
      if (wid) {
        if (has(wishes, wid)) ids.push(wid);
        wishes = wishes.map((w) => (w.id === wid ? { ...w, ...it.data } : w));
      } else {
        const w: Wish = { id: uid(), ownerId: meId, receivedAt: null, createdAt: now, ...it.data };
        wishes = [w, ...wishes];
        ids.push(w.id);
      }
    } else if (it.type === 'watch') {
      const wid = it.id;
      if (wid) {
        if (has(watch, wid)) ids.push(wid);
        watch = watch.map((w) => (w.id === wid ? { ...withFilmTitle(w, it.data.title, it.data.year), ...it.data } : w));
      } else if (currentGroupId) {
        const w: WatchItem = { id: uid(), groupId: currentGroupId, addedBy: meId, watchedAt: null, createdAt: now, ...it.data };
        watch = [w, ...watch];
        ids.push(w.id);
      }
    } else if (it.type === 'topic') {
      const title = it.data.title.trim();
      const { body } = it.data;
      const tid = it.id;
      if (tid) {
        if (has(topics, tid)) ids.push(tid);
        topics = topics.map((t) => (t.id === tid ? { ...t, title, ...(body !== undefined && { body }) } : t));
      } else {
        const id = topicFor(title);
        // Новый список голосом: текст — в созданную (или найденную пустую) тему
        if (body !== undefined) topics = topics.map((t) => (t.id === id && !t.body?.trim() ? { ...t, body } : t));
        ids.push(id);
      }
    } else {
      const topicId = it.data.newTopic?.trim() ? topicFor(it.data.newTopic) : it.data.topicId;
      const text = it.data.title.trim();
      const iid = it.id;
      if (iid) {
        if (has(ideas, iid)) ids.push(iid);
        ideas = ideas.map((x) => (x.id === iid ? { ...x, text, topicId, updatedAt: now } : x));
      } else {
        const x: Idea = { id: uid(), ownerId: meId, topicId, text, createdAt: now, updatedAt: now };
        ideas = [x, ...ideas];
        ids.push(x.id);
      }
      if (ideaTopicId === undefined) ideaTopicId = topicId;
    }
  }
  // Выделенный раз вернули как в серии — он снова раз серии; вместо его id — id серии
  for (const eid of touched) {
    const back = rejoinSeries(tasks, overrides, eid, meId, ctx.linkedTaskIds);
    if (!back) continue;
    tasks = back.tasks;
    overrides = back.overrides;
    for (let i = 0; i < ids.length; i++) if (ids[i] === eid) ids[i] = back.id;
  }
  const saved: SavedIds = ideaTopicId === undefined ? ids : Object.assign(ids, { ideaTopicId });
  return { lists: { tasks, wishes, watch, overrides, topics, ideas }, ids: saved };
}

/* ---------- правка повторяющегося дела из окна ---------- */

/** Что правим у серии: только этот раз или этот и все следующие («все повторы» — обычное сохранение) */
export type SeriesScope = 'one' | 'following';

/**
 * Правка раза серии из окна дела. item — черновик в датах этого раза (не начала серии).
 *  - one: раз выпадает из серии (skipDates), вместо него — отдельное дело без повтора с правками;
 *  - following: серия заканчивается накануне раза, с него начинается новая серия с правками; отметки и удалённые
 *    разы после раза переезжают в новую (со сдвигом, если раз перенесли), счётчик повторов становится датой конца.
 * С первого раза серии «этот и следующие» — это правка всей серии: вызывающий сохраняет обычным путём.
 * Новое дело — в той же группе и с той же видимостью, что и серия; свои напоминания — из черновика или как у серии.
 */
export function editSeriesOcc(lists: Lists, id: ID, occ: string, scope: SeriesScope, item: Extract<DraftItem, { type: 'task' }>, now: string): { lists: Lists; id: ID | null } {
  const t0 = lists.tasks.find((t) => t.id === id);
  if (!t0?.repeat || !t0.date) return { lists, id: null };
  const { mine, shared, repeat, ...data } = item.data;
  const fields = normalizeEnd({ ...data, repeat: null, ...(shared !== undefined && { reminders: shared }) });
  if (fields.kind === 'task') fields.kind = undefined;
  if (fields.parentId && !lists.tasks.some((t) => t.id === fields.parentId && !t.parentId)) fields.parentId = null;
  const { occ: _occ, ...once } = instance(t0, occ);
  const nid = uid();
  const delta = fields.date ? dayNo(fields.date) - dayNo(occ) : 0;
  const shift = (d: string) => isoOf(dayNo(d) + delta);
  let added: Task;
  let rest: Task[];
  if (scope === 'one') {
    const done = t0.doneDates?.includes(occ);
    added = { ...once, ...fields, id: nid, createdAt: now, repeat: null, doneDates: [], skipDates: [], doneAt: done ? now : null, seriesOrigin: { id, date: occ } };
    rest = lists.tasks.map((t) => (t.id === id ? skipOcc(t, occ) : t));
  } else {
    // Счётчик повторов → дата последнего раза прежней серии (со сдвигом)
    let rep = fields.date ? (repeat ?? t0.repeat) : null;
    if (rep?.count) {
      const all = occurrences({ ...t0, skipDates: [] }, t0.date, '2100-12-31');
      const last = all[Math.min(all.length, rep.count) - 1];
      rep = { ...rep, count: null, until: last ? shift(last) : rep.until ?? null };
    }
    added = {
      ...once,
      ...fields,
      id: nid,
      createdAt: now,
      repeat: rep,
      doneAt: null,
      doneDates: (t0.doneDates ?? []).filter((d) => d >= occ).map(shift),
      skipDates: (t0.skipDates ?? []).filter((d) => d > occ).map(shift),
    };
    const until = isoOf(dayNo(occ) - 1);
    rest = lists.tasks.map((t) =>
      t.id === id && t.repeat
        ? {
            ...t,
            repeat: { ...t.repeat, until, count: null },
            doneDates: (t.doneDates ?? []).filter((d) => d < occ),
            skipDates: (t.skipDates ?? []).filter((d) => d < occ),
          }
        : t,
    );
    // Связанные будущие исключения того же владельца, чей раз пропущен в серии, — теперь от новой серии (дата со сдвигом)
    rest = rest.map((t) => {
      const o = t.seriesOrigin;
      return o?.id === id && o.date > occ && t.createdBy === t0.createdBy && t0.skipDates?.includes(o.date) ? { ...t, seriesOrigin: { id: nid, date: shift(o.date) } } : t;
    });
  }
  const tasks = syncParent([...rest, added], added.parentId);
  const own = mine ?? lists.overrides[id];
  const overrides = own ? { ...lists.overrides, [nid]: own } : lists.overrides;
  return { lists: { ...lists, tasks, overrides }, id: nid };
}

/**
 * Сохранить существующее дело из редактора и сразу выставить статус done (не переключить).
 * Со scope item — в датах раза occ; без него — обычное сохранение, у серии occ — раз до сдвига её начала.
 * В серии отмечается только один раз. id — где дело оказалось после выделения или возврата в серию.
 * null — сохранить нельзя (нет дела или такого раза), исходные списки не тронуты
 */
export function saveCompletedTask(
  lists: Lists,
  item: Extract<DraftItem, { type: 'task' }>,
  ctx: SaveCtx,
  done: boolean,
  occ?: string,
  scope?: SeriesScope,
): { lists: Lists; id: ID; occ?: string } | null {
  const old = lists.tasks.find((t) => t.id === item.id);
  if (!old) return null;
  const start = old.repeat ? old.date : null;
  if ((scope && !start) || (old.repeat && !occ)) return null;
  if (start && occ && !occurrences(old, occ, occ).includes(occ)) return null;

  let saved: Lists;
  let id: ID | null | undefined;
  if (scope && occ) {
    const res = editSeriesOcc(lists, old.id, occ, scope, item, ctx.now);
    saved = res.lists;
    id = res.id;
  } else {
    // Статус обычного дела — до сохранения: иначе план пересчитается по прежнему статусу
    const tasks = old.repeat ? lists.tasks : lists.tasks.map((t) => (t.id === old.id ? { ...t, doneAt: done ? (t.doneAt ?? ctx.now) : null } : t));
    const res = saveDraftItems({ ...lists, tasks }, [item], ctx);
    saved = res.lists;
    id = res.ids[0];
  }
  const target = saved.tasks.find((t) => t.id === id);
  if (!target) return null;

  let next: Task;
  let completedDate: string | undefined;
  if (target.repeat) {
    let date: string | null | undefined = target.date;
    if (!scope) {
      if (target.id !== old.id) date = old.seriesOrigin?.date;
      else if (start) date = occ && target.date ? isoOf(dayNo(occ) + dayNo(target.date) - dayNo(start)) : null;
    }
    if (!date || !occurrences(target, date, date).includes(date)) return null;
    next = toggleOcc(target, date, done);
    completedDate = date;
    // Отметки старше года не хранятся — не выдаём такую за сохранённую
    if ((next.doneDates ?? []).includes(date) !== done) return null;
  } else {
    next = { ...target, doneAt: done ? (target.doneAt ?? ctx.now) : null };
  }
  const tasks = syncParent(
    saved.tasks.map((t) => (t.id === next.id ? next : t)),
    next.parentId,
  );
  return { lists: { ...saved, tasks }, id: next.id, occ: completedDate };
}

/* ---------- голосовые правки ---------- */

export type ChangeCtx = { meId: ID | undefined; now: string; linkedTaskIds?: ReadonlySet<ID> };

/** Рабочее состояние правок: списки меняются по ходу, single — дела, где правили отдельный раз серии */
type Work = Lists & { single: Set<ID> };

/** Раз серии из фразы (occ) — только у дела с повтором; «все повторы» — вызывающий убирает occ */
const occOf = (tasks: Task[], ch: ChangeDraft): string | null =>
  ch.type === 'task' && ch.occ && tasks.some((t) => t.id === ch.chosen && t.repeat && t.date) ? ch.occ : null;

const stampOf = (ch: ChangeDraft, now: string): string | null | undefined =>
  ch.action === 'mark' ? now : ch.action === 'unmark' ? null : undefined;

/** Дело: удалить (целиком или один раз), отметить, перенести один раз серии, править */
export function applyTaskChange(w: Work, ch: ChangeDraft, occ: string | null, ctx: ChangeCtx): void {
  const id = ch.chosen;
  if (ch.action === 'delete') {
    if (occ) w.tasks = w.tasks.map((t) => (t.id === id ? skipOcc(t, occ) : t));
    else {
      const parentId = w.tasks.find((t) => t.id === id)?.parentId;
      w.tasks = syncParent(w.tasks.filter((t) => t.id !== id && t.parentId !== id), parentId);
    }
    return;
  }
  const stamp = stampOf(ch, ctx.now);
  const p = ch.patch ?? {};
  if (occ) {
    const t0 = w.tasks.find((t) => t.id === id);
    if (!t0) return;
    if (stamp !== undefined) {
      w.tasks = w.tasks.map((t) => (t.id === id ? toggleOcc(t, occ, !!stamp) : t));
      return;
    }
    // Перенос одного раза: из серии он выпадает, вместо него — отдельное дело без повтора на новую дату
    const { occ: _occ, ...once } = instance(t0, occ);
    const moved: Task = normalizeEnd(
      keepDuration(once, { ...once, ...taskPatch(p), id: uid(), createdAt: ctx.now, repeat: null, doneDates: [], skipDates: [], seriesOrigin: { id, date: occ } }, p),
    );
    w.tasks = [...w.tasks.map((t) => (t.id === id ? skipOcc(t, occ) : t)), moved];
    const mine = w.overrides[id];
    if (mine) w.overrides = { ...w.overrides, [moved.id]: mine };
    w.tasks = syncParent(w.tasks, moved.parentId);
    return;
  }
  w.tasks = w.tasks.map((t) =>
    t.id !== id
      ? t
      : t.repeat && stamp !== undefined
        ? // Серия без названного раза: голосом отмечается ближайший раз
          toggleOcc(t, stamp ? nextOpen(t, toISODate(new Date())) : lastDone(t), !!stamp)
        : {
            ...t,
            ...taskPatch(p),
            ...(p.repeat !== undefined && { repeat: p.repeat, doneAt: null }),
            ...(p.repeat && t.seriesOrigin && { seriesOrigin: null }),
            ...(stamp !== undefined && { doneAt: stamp }),
          },
  );
}

/** Хотелка и «Смотреть»: удалить, отметить, переименовать (тема голосом не правится) */
export function applyItemChange(w: Work, ch: ChangeDraft, ctx: ChangeCtx): void {
  const id = ch.chosen;
  if (ch.action === 'delete') {
    if (ch.type === 'wish') w.wishes = w.wishes.filter((x) => x.id !== id);
    if (ch.type === 'watch') w.watch = w.watch.filter((x) => x.id !== id);
    return;
  }
  const stamp = stampOf(ch, ctx.now);
  const p = ch.patch ?? {};
  if (ch.type === 'wish')
    w.wishes = w.wishes.map((x) =>
      x.id !== id ? x : { ...x, ...(p.title !== undefined && { title: p.title }), ...(stamp !== undefined && { receivedAt: stamp }) },
    );
  if (ch.type === 'watch')
    w.watch = w.watch.map((x) =>
      x.id !== id ? x : { ...withFilmTitle(x, p.title ?? x.title), ...(stamp !== undefined && { watchedAt: stamp }) },
    );
}

/** Идея: удалить или перенести в другую тему (новая тема создаётся) */
export function applyIdeaChange(w: Work, ch: ChangeDraft, ctx: ChangeCtx): void {
  const id = ch.chosen;
  if (ch.action === 'delete') {
    w.ideas = w.ideas.filter((x) => x.id !== id);
    return;
  }
  const p = ch.patch ?? {};
  let topicId = p.topicId ?? null;
  if (p.newTopic?.trim() && ctx.meId) {
    const found = ownTopic(w.topics, ctx.meId, p.newTopic);
    if (found) topicId = found.id;
    else {
      const t: Topic = { id: uid(), ownerId: ctx.meId, title: p.newTopic.trim(), groupIds: [], createdAt: ctx.now };
      w.topics = [...w.topics, t];
      topicId = t.id;
    }
  }
  if (p.topicId !== undefined || p.newTopic) w.ideas = w.ideas.map((x) => (x.id === id ? { ...x, topicId, updatedAt: ctx.now } : x));
}

/**
 * После правок: у изменённых дел конец не раньше начала, перенос всей серии / дела везёт конец (keepDuration);
 * отметки подзадач пересчитывают план
 */
export function normalizeTasks(before: Task[], tasks: Task[], changes: readonly ChangeDraft[], single: Set<ID>): Task[] {
  const prev = new Map(before.map((t) => [t.id, t]));
  const patchOf = new Map(
    changes.filter((ch) => ch.type === 'task' && ch.action === 'update' && !single.has(ch.chosen)).map((ch) => [ch.chosen, ch.patch ?? {}]),
  );
  let out = tasks.map((t) => {
    const o = prev.get(t.id);
    if (!o || o === t) return t;
    const p = patchOf.get(t.id);
    return normalizeEnd(p ? keepDuration(o, t, p) : t);
  });
  for (const ch of changes) if (ch.type === 'task' && (ch.action === 'mark' || ch.action === 'unmark')) out = syncParent(out, out.find((t) => t.id === ch.chosen)?.parentId);
  return out;
}

/** Применить голосовые правки. deleted — сколько удалений (для «Удалено · ОТМЕНИТЬ») */
export function applyChangeList(lists: Lists, changes: readonly ChangeDraft[], ctx: ChangeCtx): { lists: Lists; deleted: number } {
  const w: Work = { ...lists, single: new Set<ID>() };
  let deleted = 0;
  for (const ch of changes) {
    const occ = occOf(w.tasks, ch);
    if (occ) w.single.add(ch.chosen);
    if (ch.action === 'delete') deleted++;
    if (ch.type === 'task') applyTaskChange(w, ch, occ, ctx);
    else if (ch.type === 'idea') applyIdeaChange(w, ch, ctx);
    else applyItemChange(w, ch, ctx);
  }
  const { single, ...rest } = w;
  let tasks = normalizeTasks(lists.tasks, w.tasks, changes, single);
  let overrides = rest.overrides;
  // Выделенный раз после правки снова как в серии — возвращаем в серию
  for (const eid of new Set(changes.filter((ch) => ch.type === 'task' && ch.action !== 'delete').map((ch) => ch.chosen))) {
    const back = rejoinSeries(tasks, overrides, eid, ctx.meId, ctx.linkedTaskIds);
    if (!back) continue;
    tasks = back.tasks;
    overrides = back.overrides;
  }
  return { lists: { ...rest, tasks, overrides }, deleted };
}
