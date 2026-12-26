import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { PERSONAL } from '@/lib/visibility';
import { useSelection } from '../common/useSelection';
import type { SelectAction } from '@/ui';
import { setReceivedMany, wishStates } from './bulk';
import { emptyDraft } from '@/components/CardSheet';
import { ALL_PEOPLE, parseWishKey, pinSections, linkDomain, wishKey, wishRow, wishesProps, giftedFrom, wishAction, type Pinned, type WishesSnapshot } from '@/adapters/lists/wishes';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { WishesScreen, type WishRow, type WishSection } from '@/screens/WishesScreen';
import { NO_ME, signedInOnly, useChrome, useInsets, usePersonColors, type StoreState } from '../common';
import { holdWish } from '../quick/quickStore';

/**
 * Отметка в строке — только своя: «получил» (receivedAt). Бронь чужой меняется внутри карточки
 */
function toggleGift(key: string, gifted: boolean) {
  const ref = parseWishKey(key);
  const st = useStore.getState();
  const meId = st.me?.id;
  if (!ref || !meId) return;
  if (ref.ownerId === meId) st.setReceived(ref.id, gifted);
}

/** links уже проверены адаптером (только http(s)); если их несколько — выбор в меню */
function openLink(wish: WishRow) {
  const links = wish.links ?? [];
  const open = (url: string) => void Linking.openURL(url).catch(() => {});
  if (links.length > 1) {
    useStore.getState().setMenu({
      title: 'Ссылки',
      actions: links.map((url, i) => ({ label: `${i + 1}. ${linkDomain(url)}`, onPress: () => open(url) })),
    });
  } else if (links[0]) open(links[0]);
}

/** Своя хотелка — старая карточка правки; чужую не меняем (и из быстрых действий — ИЗМЕНИТЬ) */
export function openWish(key: string) {
  const ref = parseWishKey(key);
  const st = useStore.getState();
  if (!ref || ref.ownerId !== st.me?.id) return;
  const w = st.wishes.find((x) => x.ownerId === ref.ownerId && x.id === ref.id);
  if (!w) return;
  st.setCard({ source: 'edit', editing: true, items: [{ key: w.id, id: w.id, type: 'wish', data: { title: w.title, note: w.note, link: w.link } }] });
}


/** Только то, что нужно вишлистам (и цветам людей): дела, идеи и «Смотреть» экран не перерисовывают */
const pickWishes = (s: StoreState): WishesSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  wishes: s.wishes,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

/**
 * Закреплённая раскладка (только id и порядок). Без historyOpen — заново при новом фокусе экрана и смене ctx.
 * С historyOpen — своя на каждый ctx, переживает смену фокуса и сбрасывается при открытии/сворачивании истории;
 * низ свёрнутой истории не закрепляем: возвращённая запись сразу видна в списке.
 * single — помнить только текущий ctx: его смена сбрасывает раскладку.
 * topOpen — открыт ли верх: переключение тоже сбрасывает раскладку, скрытый верх не закрепляем
 */
export function usePin(ctx: string, top: readonly { id: ID }[], bottom: readonly { id: ID }[], historyOpen?: boolean, single = false, topOpen = true): Pinned | null {
  const [focus, setFocus] = useState(0);
  useFocusEffect(useCallback(() => setFocus((n) => n + 1), []));
  const era = historyOpen === undefined ? `${focus}|${ctx}` : `${topOpen}|${historyOpen}`;
  const [pins, setPins] = useState<{ era: string; by: Record<string, Pinned> }>({ era: '', by: {} });
  const live = pins.era === era ? pins.by[ctx] ?? null : null;
  useEffect(() => {
    const save = (pin: Pinned) => setPins((p) => ({ era, by: { ...(p.era === era && !single ? p.by : {}), [ctx]: pin } }));
    const low = (rows: readonly { id: ID }[]) => (historyOpen === false ? [] : rows.map((r) => r.id));
    const high = (rows: readonly { id: ID }[]) => (topOpen ? rows.map((r) => r.id) : []);
    if (!live) return save({ top: high(top), bottom: low(bottom) });
    // Состав изменился: новые id — туда, где их уже показывает pinSections, удалённые — прочь, остальное на местах
    const next = pinSections([...top], [...bottom], live, asId, asId);
    const t = high(next.top);
    const b = low(next.bottom);
    if (!sameIds(t, live.top) || !sameIds(b, live.bottom)) save({ top: t, bottom: b });
  }, [live, era, ctx, historyOpen, topOpen, single, top, bottom]);
  return live;
}

const asId = (id: ID) => ({ id });
const sameIds = (a: readonly ID[], b: readonly ID[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** C-Wishes: вишлисты — я и люди всех моих групп */
export const WishesContainer = signedInOnly(function Wishes() {
  const s = useStore(useShallow(pickWishes));
  const insets = useInsets();
  const { groupLabel, onPickGroup, onOpenFeed, onOpenSettings, onNavigate, onRec } = useChrome('wishes');
  const personId = useStore((st) => st.wishPersonId);
  const colors = usePersonColors(s);
  const groupId = useStore((state) => state.currentGroupId);
  // Цвета людей едины для всех групп, во вкладках — участники выбранной.
  const data = useMemo(() => {
    const groups = !groupId || groupId === PERSONAL ? s.groups : s.groups.filter(g => g.id === groupId);
    return wishesProps({ ...s, groups }, colors, { personId, collapsed: [] });
  }, [s, colors, personId, groupId]);
  const meId = s.me.id;
  const selected = data.selectedPersonId;
  // Вкладка другого человека: открывать его хотелки нельзя
  const other = selected !== meId && selected !== ALL_PEOPLE;
  const ctx = `${meId}|${groupId}|${selected}`;
  // Секции независимы: можно открыть обе или свернуть обе
  const [listOpen, setListOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const toggleSection = useCallback((section: WishSection) => {
    if (section === 'gifted') setHistoryOpen((v) => !v);
    else setListOpen((v) => !v);
  }, []);
  // Другой человек или группа (вкладка, ссылка, голос) — снова только список, ещё до отрисовки
  const [shownCtx, setShownCtx] = useState(ctx);
  if (shownCtx !== ctx) {
    setShownCtx(ctx);
    setListOpen(true);
    setHistoryOpen(false);
  }
  // Отметки не двигают строки до переключения секции или смены человека, даже после ухода на другую вкладку
  const pin = usePin(ctx, data.wishes, data.gifted, historyOpen, true, listOpen);
  const layout = useMemo(() => {
    const find = (key: ID) => s.wishes.find((w) => wishKey(w) === key);
    return pinSections(
      data.wishes,
      data.gifted,
      pin,
      (key) => {
        const w = find(key);
        if (!w) return undefined;
        // Сюда попадают только полученные владельцем (receivedAt): имя дарителя уже можно показать
        const row = wishRow(w, colors, meId);
        return { ...row, note: [giftedFrom(w, s), row.note].filter(Boolean).join(' · ') };
      },
      (key) => {
        const w = find(key);
        // Возвращённая остаётся внизу без подписи: «от кого» своей хотелки не раскрываем
        const own = w?.ownerId === meId;
        return w && { id: key, title: w.title, from: '', own, action: own ? wishAction(w, meId) : 'Ещё не получено' };
      },
    );
  }, [data.wishes, data.gifted, pin, s, meId, colors]);

  // Выбор только своих и только из открытых секций, как они показаны: получено / вернуть / удалить
  const pickable = useMemo(
    () =>
      [...(listOpen ? layout.top.map((r) => r.id) : []), ...(historyOpen ? layout.bottom.map((r) => r.id) : [])]
        .filter((k) => parseWishKey(k)?.ownerId === meId),
    [layout, listOpen, historyOpen, meId],
  );
  const sel = useSelection(pickable);
  // Другой человек или переключение секции — выбор снимается
  const { cancel, start: startSelect } = sel;
  useLayoutEffect(() => cancel(), [ctx, listOpen, historyOpen, cancel]);
  const picked = useMemo(() => sel.selected ?? [], [sel.selected]);
  // Удержание: своя — выбор, чужая — просмотр (в том числе на вкладке «Все»)
  const onHoldWish = useCallback(
    (id: ID) => {
      if (parseWishKey(id)?.ownerId === meId) startSelect(id);
      else holdWish(id);
    },
    [meId, startSelect],
  );
  const deleteSelected = useCallback(() => {
    const ids = picked
      .map((k) => parseWishKey(k))
      .filter((r) => r?.ownerId === meId)
      .map((r) => r!.id);
    if (ids.length) useStore.getState().deleteWishesMany(ids);
    sel.cancel();
  }, [sel, picked, meId]);
  const wst = wishStates(picked);
  const own = picked.filter((k) => parseWishKey(k)?.ownerId === meId);
  const ownClosed = wst.closed.filter((k) => parseWishKey(k)?.ownerId === meId);
  const selectActions: SelectAction[] = [
    ...(wst.mineOpen.length || (!wst.othersOpen.length && !wst.closed.length)
      ? [{ label: 'Получено', n: wst.mineOpen.length, onPress: () => (setReceivedMany(wst.mineOpen, true), sel.cancel()) }]
      : []),
    ...(wst.closed.length
      ? [
          {
            label: 'Вернуть',
            n: ownClosed.length,
            onPress: () => {
              if (ownClosed.length) setReceivedMany(ownClosed, false);
              sel.cancel();
            },
          },
        ]
      : []),
    { label: 'Удалить', n: own.length, danger: true, onPress: deleteSelected },
  ];
  const onSelectPerson = useCallback((id: ID) => useStore.getState().setWishPerson(id === meId ? null : id), [meId]);
  const onAdd = useCallback(() => {
    const st = useStore.getState();
    if (other) st.setWishPerson(null);
    st.setCard({ source: 'manual', items: [emptyDraft('wish')], editing: true });
  }, [other]);

  return (
    <WishesScreen
      {...data}
      insets={insets}
      wishes={layout.top}
      gifted={layout.bottom}
      wishesOpen={listOpen}
      giftedOpen={historyOpen}
      wishesCount={data.wishes.length}
      giftedCount={data.gifted.length}
      onSelectPerson={onSelectPerson}
      onToggleGift={toggleGift}
      onOpenLink={openLink}
      onOpenWish={holdWish}
      onLongPressWish={onHoldWish}
      onToggleSection={toggleSection}
      onAdd={onAdd}
      groupLabel={groupLabel} onPickGroup={onPickGroup} onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
      selected={sel.selected}
      pickable={pickable}
      allSelected={sel.allSelected}
      onToggleSelect={sel.toggle}
      onSelectAll={sel.selectAll}
      onCancelSelect={sel.cancel}
      onDeleteSelected={deleteSelected}
      selectActions={selectActions}
    />
  );
});
