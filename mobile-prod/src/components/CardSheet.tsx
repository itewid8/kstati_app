/**
 * Окно записей поверх всего (без макета; собрано из блоков C-Voice / C-Ask* / C-Quick*):
 *  — голосовой ответ из нескольких записей: фраза, записи полями, «ОТМЕНА / ИЗМЕНИТЬ / СОХРАНИТЬ»;
 *  — правка в окне («ИЗМЕНИТЬ», ручное добавление, правка хотелки / «Смотреть» / идеи / темы): карточка с полем названия,
 *    поля и плитки, «ОТМЕНА / СОХРАНИТЬ»; дело — в полном окне дела поверх (CardTaskEditor);
 *  — несколько голосовых правок: карточки «было → стало», «ОТМЕНА / ПРИМЕНИТЬ» (только удаления — «УДАЛИТЬ», красная рамка).
 * Одну запись, одну правку, ответ о планах и ошибки рисует VoiceHost.
 */
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { candidateOptions, changesConfirm, changeView, duplicates, savable } from '@/adapters/lists/cardSheet';
import { matches } from '@/adapters/lists/watch';
import type { Snapshot } from '@/adapters/snapshot';
import { voiceView } from '@/adapters/voice/view';
import { toPlanGrid, toTabRoute, toTopic } from '@/containers/common/go';
import { useClock } from '@/containers/common/useClock';
import { usePersonColors } from '@/containers/common/usePersonColors';
import { pickSnapshot } from '@/containers/common/useSnapshot';
import { track } from '@/lib/analytics';
import { withFilmTitle } from '@/lib/edits';
import { makeWatchMove, moveFilmLinks, undoFilmLinks } from '@/lib/film';
import { uid } from '@/lib/ids';
import { flushStorage } from '@/lib/storage';
import { applyRemote, undoHoldLeft, useStore, type Card } from '@/lib/store';
import { INBOX, type ChangeDraft, type DraftItem, type ItemType, type TaskDraft, type WatchItem } from '@/lib/types';
import { TAB_FOR, handleTranscript } from '@/lib/voice';
import { ChangeBlock, Phrase, SheetButtons, type DraftDuplicate, type SheetButton } from '@/screens/sheets';
import { CardTaskEditor } from './CardTaskEditor';
import { DraftItemView } from './editors';
import { Sheet } from './Sheet';
import { LinksContainer, refById } from '@/containers/links';
import { watchRef, wishRef } from '@/lib/linked';
import type { LinkRef } from '@/lib/types';
import { Icon, fonts, useDesktop, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { controlSize, spacing, radius } from '@/ui/tokens';

type ItemsCard = Extract<Card, { items: DraftItem[] }>;
type ChangesCard = Extract<Card, { changes: ChangeDraft[] }>;

/** Пустой черновик нужного типа — для «+» и для «добавить как…» */
export const emptyDraft = (type: ItemType, title = ''): DraftItem => {
  if (type === 'task') return { key: uid(), type, data: { title, date: null, time: null } };
  if (type === 'wish') return { key: uid(), type, data: { title, note: '', link: '' } };
  if (type === 'idea') return { key: uid(), type, data: { title, topicId: null, newTopic: null } };
  if (type === 'topic') return { key: uid(), type, data: { title } };
  return { key: uid(), type: 'watch', data: { title, kind: null, genres: [], origin: null, year: null } };
};

const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
const reparse = (text: string) => void handleTranscript(text);
const close = () => useStore.getState().setCard(null);

/** Карточка подтверждения: голос, ручное добавление и правка */
export const CardSheet = () => {
  const clock = useClock();
  const raw = useStore((s) => s.card);
  const snap = useStore(useShallow((s) => (s.card ? pickSnapshot(s) : null)));
  // Одну запись, одну правку, ответ о планах и ошибки рисует VoiceHost (новые окна) — здесь только остальное
  const card = useMemo(() => {
    if (!raw || !snap || 'problem' in raw || 'plans' in raw) return null;
    return raw.source === 'voice' && snap.me.id && voiceView(raw, snap, clock) ? null : raw;
  }, [raw, snap, clock]);
  // Держим последнее содержимое, чтобы окно не «пустело» во время закрытия
  const [shown, setShown] = useState<ItemsCard | ChangesCard | null>(card);
  const [lastSnap, setLastSnap] = useState<Snapshot | null>(snap);
  useEffect(() => {
    if (card) setShown(card);
    if (snap) setLastSnap(snap);
  }, [card, snap]);
  // Дело, открытое в полном окне дела (ключ записи)
  const [taskKey, setTaskKey] = useState<string | null>(null);
  useEffect(() => {
    if (!card) setTaskKey(null);
  }, [card]);

  const s = snap ?? lastSnap;
  if (!shown || !s) return null;
  return 'changes' in shown ? (
    <ChangesSheet visible={!!card} card={shown} snapshot={s} />
  ) : (
    <ItemsSheet visible={!!card} card={shown} snapshot={s} taskKey={taskKey} onTask={setTaskKey} />
  );
};

/* ---------- Записи ---------- */

type FilmData = Extract<DraftItem, { type: 'watch' }>['data'];

/** Запись на месте, и я состою и в её группе, и в выбранной */
const canPlace = (s: Pick<Snapshot, 'me' | 'groups'>, old: WatchItem | undefined, groupId: string | null): boolean =>
  !!old && [old.groupId, groupId].every((id) => s.groups.some((g) => g.id === id && g.memberIds.includes(s.me.id)));

/** Перенос фильма в другую группу одной операцией, с «Вернуть»; отдаёт id записи */
const moveFilm = (old: WatchItem, data: FilmData, groupId: string): string => {
  const st = useStore.getState();
  const title = data.title.trim();
  const { year, kind, origin, genres } = data;
  const next: WatchItem = { ...withFilmTitle(old, title, year), title, year, kind, origin, genres, groupId };
  const op = makeWatchMove(old, next, uid(), st.outbox);
  const links = moveFilmLinks(st.links, old, next, st.groups);
  const hidden = !matches(next, st.watchFilters, new Date().getFullYear());

  const restore = (): void => {
    const cur = useStore.getState();
    if (cur.undo?.restore !== restore || undoHoldLeft(cur.undo) <= 0) return;
    if (cur.session !== st.session || cur.me?.id !== st.me?.id) return;
    const safe =
      cur.groups.some((g) => g.id === old.groupId && cur.me && g.memberIds.includes(cur.me.id)) &&
      cur.watch.includes(next) &&
      (!cur.session || cur.outbox.includes(op)) &&
      // Новые связи с фильмом, появившиеся после переноса, откатом не ломаем
      !cur.links.some((l) => !links.includes(l) && [l.a, l.b].some((r) => r.type === 'watch' && r.id === next.id && r.owner === groupId));
    if (!safe) {
      cur.notice('Уже нельзя вернуть');
      return;
    }
    const back = cur.currentGroupId === groupId && cur.groups.some((g) => g.id === st.currentGroupId);
    applyRemote(() =>
      useStore.setState({
        watch: cur.watch.map((x) => (x === next ? old : x)),
        links: undoFilmLinks(cur.links, st.links, links),
        ...(back ? { currentGroupId: st.currentGroupId } : {}),
      }),
    );
    cur.outboxSent([op]);
    cur.clearUndo();
    void flushStorage();
  };

  applyRemote(() =>
    useStore.setState({
      watch: st.watch.map((x) => (x.id === old.id ? next : x)),
      links,
      currentGroupId: groupId,
      undo: {
        label: hidden ? 'Сохранено вне фильтра' : 'Изменения сохранены',
        filmEdit: true,
        at: Date.now(),
        restore,
        ...(hidden ? { watchId: next.id } : {}),
      },
    }),
  );
  st.queue([op]);
  return next.id;
};

type ItemsProps = {
  visible: boolean;
  card: ItemsCard;
  snapshot: Snapshot;
  taskKey: string | null;
  onTask: (key: string | null) => void;
};

const ItemsSheet = ({ visible, card, snapshot, taskKey, onTask }: ItemsProps) => {
  const colors = usePersonColors(snapshot);
  const setCard = useStore((st) => st.setCard);
  const update = useCallback((items: DraftItem[]) => setCard({ ...card, items }), [card, setCard]);
  // Один фильм на мобильном (ручное добавление или правка) — компактное окно с выбором группы
  const desktop = useDesktop();
  const single = card.items.length === 1 ? card.items[0] : undefined;
  const film = !desktop && card.editing && single?.type === 'watch' ? single : null;
  const previewed = card.editing && single && !single.id && (single.type === 'watch' || single.type === 'wish');
  const existing = film?.id ? snapshot.watch.find((x) => x.id === film.id) : undefined;
  // Выбор группы привязан к ключу записи; ключ может повториться, поэтому при закрытии сбрасываем
  const [picked, setPicked] = useState<{ key: string; groupId: string } | null>(null);
  const [yearError, setYearError] = useState(false);
  useEffect(() => {
    if (!visible) setPicked(null);
  }, [visible]);
  useEffect(() => setYearError(false), [visible, film?.data.year, film?.key]);
  const wanted = film && picked?.key === film.key ? picked.groupId : (existing?.groupId ?? snapshot.currentGroupId);
  const groupId = snapshot.groups.find((g) => g.id === wanted)?.id ?? null;
  const blocked = !!film && (!groupId || (!!film.id && !canPlace(snapshot, existing, groupId)));
  const dups = useMemo(
    () => duplicates(card.items, film ? { ...snapshot, currentGroupId: groupId } : snapshot),
    [card.items, snapshot, film, groupId],
  );
  const { save: toSave, ok } = savable(card.items, dups);
  const many = card.items.length > 1;

  const save = useCallback(() => {
    let moved: string | null = null;
    const year = film?.data.year;
    if (year != null && (!Number.isInteger(year) || year < 1880 || year > 2100)) {
      setYearError(true);
      return;
    }
    if (film?.id) {
      const st = useStore.getState();
      const fresh = pickSnapshot(st);
      const old = st.watch.find((x) => x.id === film.id);
      // Запись или группу могли изменить, пока окно открыто: черновик не теряем
      if (!old || !groupId || old.groupId !== existing?.groupId || !canPlace(fresh, old, groupId)) {
        st.notice('Запись или группа недоступна');
        return;
      }
      if (groupId !== old.groupId) {
        const now = savable(card.items, duplicates(card.items, { ...fresh, currentGroupId: groupId }));
        if (!now.ok || now.save.length === 0) {
          st.notice(now.save.length === 0 ? 'Уже есть' : 'Проверьте запись');
          return;
        }
        moved = moveFilm(old, film.data, groupId);
      }
    } else if (film) {
      const st = useStore.getState();
      const fresh = pickSnapshot(st);
      // Группу могли удалить, пока окно открыто: черновик не теряем
      if (!groupId || !fresh.groups.some((g) => g.id === groupId)) {
        st.notice(fresh.groups.length ? 'Выберите группу' : 'Нет группы');
        return;
      }
      if (groupId !== fresh.currentGroupId) st.selectGroup(groupId);
    }
    const created = moved ? [moved] : useStore.getState().saveItems(toSave.map((i): DraftItem => trimmed(i)));
    setCard(null);
    // saveItems возвращает id каждой сохранённой записи. Новые дела и «Смотреть» без группы не сохраняются — не молчим и никуда не уводим
    const missed = created.length < toSave.length;
    if (missed) useStore.getState().notice(created.length ? 'Сохранено не всё: нет группы' : 'Нет группы');
    if (!created.length) return;
    // Записи одной голосовой команды («ужин завтра и список продуктов») связываются между собой
    if (card.source === 'voice' && created.length > 1) useStore.getState().linkSaved([...created].flatMap(refById));
    for (const i of toSave) track('save', { type: i.type, source: card.source });
    success();
    // У переноса своё сообщение с отменой.
    if (film && !moved) {
      const st = useStore.getState();
      const w = st.watch.find((x) => x.id === created[0]);
      if (w && !matches(w, st.watchFilters, new Date().getFullYear())) {
        useStore.setState({ undo: { watchId: w.id, label: 'Сохранено вне фильтра', at: Date.now() } });
      }
    }
    const first = toSave[0];
    if (!first || card.source === 'edit' || missed) return;
    // Идея — сразу в её тему
    if (first.type === 'idea') toTopic(useStore.getState().ideas.find((x) => created.includes(x.id))?.topicId ?? INBOX);
    // Подзадача — в её план
    else if (first.type === 'task' && first.data.parentId) toPlanGrid(first.data.parentId);
    else toTabRoute(TAB_FOR[first.type]);
  }, [toSave, card.items, card.source, setCard, film, existing, groupId]);

  const buttons = useMemo<SheetButton[]>(
    () => [
      { key: 'cancel', label: 'Отмена', onPress: close },
      ...(card.editing ? [] : [{ key: 'edit', label: 'Изменить', onPress: () => setCard({ ...card, editing: true }) }]),
      { key: 'save', label: toSave.length === 0 ? 'Уже есть' : 'Сохранить', tone: 'primary', disabled: !ok, onPress: save },
    ],
    [card, toSave.length, ok, save, setCard],
  );

  const task = taskKey ? card.items.find((i): i is Extract<DraftItem, { type: 'task' }> => i.key === taskKey && i.type === 'task') ?? null : null;
  const saveTask = useCallback(
    (data: TaskDraft) => {
      update(card.items.map((x) => (x.key === taskKey && x.type === 'task' ? { ...x, data } : x)));
      onTask(null);
    },
    [card.items, taskKey, update, onTask],
  );
  const removeTask = useCallback(() => {
    onTask(null);
    const rest = card.items.filter((x) => x.key !== taskKey);
    if (rest.length) update(rest);
    else close();
  }, [card.items, taskKey, update, onTask]);
  const closeTask = useCallback(() => onTask(null), [onTask]);
  const openTask = useCallback((item: DraftItem) => onTask(item.key), [onTask]);
  // Связи — у одной уже сохранённой записи «Смотреть» или своей хотелки (окно правки)
  const only = card.items.length === 1 ? card.items[0] : undefined;
  const linkSelf = useMemo<LinkRef | null>(() => {
    if (!only?.id) return null;
    if (only.type === 'watch') {
      const w = snapshot.watch.find((x) => x.id === only.id);
      return w ? watchRef(w) : null;
    }
    if (only.type === 'wish') {
      const w = snapshot.wishes.find((x) => x.id === only.id && x.ownerId === snapshot.me.id);
      return w ? wishRef(w) : null;
    }
    return null;
  }, [only, snapshot.watch, snapshot.wishes, snapshot.me.id]);

  return (
    <Sheet
      visible={visible}
      onClose={close}
      inset
      compact={!!film}
      header={film ? <FilmHeader title={film.id ? 'Изменить запись' : 'Добавить запись'} removeId={existing?.id} /> : null}
      locked={!!task}
      footer={
        film ? (
          <FilmFooter label={toSave.length === 0 ? 'Уже есть' : 'Сохранить'} disabled={!ok || blocked} onPress={save} />
        ) : (
          <SheetButtons buttons={buttons} />
        )
      }
    >
      {card.source === 'voice' && card.transcript && !previewed ? (
        <Phrase text={card.transcript} onReparse={reparse} />
      ) : null}
      {card.items.map((item) => {
        const text = dups.get(item.key);
        const dup: DraftDuplicate | null = text
          ? { text, forced: !!item.force, onToggle: () => update(card.items.map((x) => (x.key === item.key ? { ...x, force: !x.force } : x))) }
          : null;
        return (
          <DraftItemView
            key={item.key}
            item={item}
            editing={card.editing}
            snapshot={snapshot}
            colors={colors}
            dup={dup}
            onChange={(next) => update(card.items.map((x) => (x.key === next.key ? next : x)))}
            onRemove={many ? () => update(card.items.filter((x) => x.key !== item.key)) : undefined}
            onOpenTask={openTask}
            watchOptions={
              film
                ? {
                    groups: snapshot.groups,
                    groupId,
                    yearError,
                    onGroup: (id: string) => setPicked({ key: film.key, groupId: id }),
                  }
                : undefined
            }
          />
        );
      })}
      {linkSelf ? <LinksContainer self={linkSelf} /> : null}
      {existing && film && <FilmTask title={film.data.title.trim()} />}
      <CardTaskEditor item={task} onSave={saveTask} onRemove={removeTask} onClose={closeTask} />
    </Sheet>
  );
};

function FilmTask({ title }: { title: string }) {
  const { c } = useTheme();
  const [added, setAdded] = useState('');
  const done = title !== '' && added === title;
  return (
    <Pressable accessibilityRole="button" disabled={!title || done}
      onPress={async () => {
        const { addWatchTask } = await import('@/containers/quick/actions');
        if (addWatchTask(title)) setAdded(title);
      }}
      style={{ minHeight: controlSize[44], justifyContent: 'center' }}>
      <Text style={[filmStyles.saveLabel, { color: done ? c.success : c.accent }]}>{done ? 'Добавлено в дела' : 'В дела'}</Text>
    </Pressable>
  );
}

/** Верх компактного окна фильма: заголовок, корзина (у существующей записи), крестик */
const FilmHeader = ({ title, removeId }: { title: string; removeId?: string | undefined }) => {
  const { c } = useTheme();
  return (
    <View style={filmStyles.header}>
      <Text style={[filmStyles.title, { color: c.text }]}>{title}</Text>
      {removeId ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Удалить"
          onPress={() => {
            close();
            useStore.getState().deleteWatch(removeId);
          }}
          style={filmStyles.icon}
        >
          <Icon name="filmTrash" size={22} color={c.red} />
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={close} style={filmStyles.icon}>
        <Icon name="close" size={22} strokeWidth={1.6} color={c.text} />
      </Pressable>
    </View>
  );
};

/** Единственная кнопка компактного окна фильма */
const FilmFooter = ({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) => {
  const { c } = useTheme();
  return (
    <View style={[filmStyles.footer, { borderTopColor: c.hair }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        aria-disabled={disabled}
        disabled={disabled}
        onPress={onPress}
        style={[filmStyles.save, { backgroundColor: c.text, opacity: disabled ? 0.4 : 1 }]}
      >
        <Text style={[filmStyles.saveLabel, { color: c.bg }]}>{label}</Text>
      </Pressable>
    </View>
  );
};

const filmStyles = StyleSheet.create({
  header: { minHeight: controlSize[44], marginLeft: spacing[1], marginRight: -spacing[8], marginTop: spacing[1], marginBottom: spacing[6], gap: spacing[2], flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 18, letterSpacing: -0.38, lineHeight: 22 },
  icon: { width: controlSize[44], height: controlSize[44], alignItems: 'center', justifyContent: 'center' },
  save: { minHeight: controlSize[46], marginBottom: spacing[10], alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
  footer: { borderTopWidth: 1, paddingTop: spacing[9], marginHorizontal: spacing[1] },
  saveLabel: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 18 },
});

/** Название без пробелов по краям */
const trimmed = (i: DraftItem): DraftItem => {
  switch (i.type) {
    case 'task':
      return { ...i, data: { ...i.data, title: i.data.title.trim() } };
    case 'wish':
      return { ...i, data: { ...i.data, title: i.data.title.trim() } };
    case 'watch':
      return { ...i, data: { ...i.data, title: i.data.title.trim() } };
    case 'idea':
      return { ...i, data: { ...i.data, title: i.data.title.trim() } };
    case 'topic':
      return { ...i, data: { ...i.data, title: i.data.title.trim() } };
  }
};

/* ---------- Правки ---------- */

const ChangesSheet = ({ visible, card, snapshot }: { visible: boolean; card: ChangesCard; snapshot: Snapshot }) => {
  const clock = useClock();
  const setCard = useStore((st) => st.setCard);
  const set = useCallback((changes: ChangeDraft[]) => setCard({ ...card, changes }), [card, setCard]);
  const confirm = changesConfirm(card.changes);

  const apply = useCallback(() => {
    useStore.getState().applyChanges(card.changes);
    success();
    setCard(null);
    const first = card.changes[0];
    if (first) toTabRoute(TAB_FOR[first.type]);
  }, [card.changes, setCard]);

  const buttons = useMemo<SheetButton[]>(
    () => [
      { key: 'cancel', label: 'Отмена', onPress: close },
      { key: 'apply', label: confirm.label, tone: confirm.danger ? 'danger' : 'primary', disabled: card.changes.length === 0, onPress: apply },
    ],
    [confirm.label, confirm.danger, card.changes.length, apply],
  );

  return (
    <Sheet visible={visible} onClose={close} inset footer={<SheetButtons buttons={buttons} />}>
      <Phrase text={card.transcript} onReparse={reparse} />
      {card.changes.map((ch) => {
        const view = changeView(ch, snapshot, clock);
        if (!view) return null;
        return (
          <ChangeBlock
            key={ch.key}
            card={view.card}
            badge={view.badge}
            struck={view.struck}
            rows={view.rows}
            conflicts={view.conflicts}
            candidates={candidateOptions(ch, snapshot)}
            onChoose={(id) => set(card.changes.map((x) => (x.key === ch.key ? { ...x, chosen: id } : x)))}
            onRemove={card.changes.length > 1 ? () => set(card.changes.filter((x) => x.key !== ch.key)) : undefined}
          />
        );
      })}
    </Sheet>
  );
};
