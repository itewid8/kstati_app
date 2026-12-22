import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useSelection } from '../common/useSelection';
import type { SelectAction } from '@/ui';
import { giftMany, setReceivedMany, wishStates } from './bulk';
import { emptyDraft } from '@/components/CardSheet';
import { ALL_PEOPLE, WISH_SECTIONS, parseWishKey, pinSections, safeLink, wishKey, wishRow, wishesProps, giftedFrom, wishAction, type Pinned, type WishesSnapshot } from '@/adapters/lists/wishes';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { WishesScreen, type WishRow, type WishSection } from '@/screens/WishesScreen';
import { NO_ME, signedInOnly, useChrome, useInsets, usePersonColors, type StoreState } from '../common';
import { holdWish } from '../quick/quickStore';

/**
 * Отметка в строке. Своя: «получил» (receivedAt). Чужая: «подарю» — сразу на сервер (отказ надо показать);
 * снять чужой подарок может только подаривший, остальное — без действия
 */
function toggleGift(key: string, gifted: boolean) {
  const ref = parseWishKey(key);
  const st = useStore.getState();
  const meId = st.me?.id;
  if (!ref || !meId) return;
  if (ref.ownerId === meId) return st.setReceived(ref.id, gifted);
  const w = st.wishes.find((x) => x.ownerId === ref.ownerId && x.id === ref.id);
  if (!w) return;
  if (w.receivedAt) return st.notice('Желание уже получено');
  if (w.giftedBy && w.giftedBy !== meId) return st.notice('Уже дарит другой человек. Отменить может только он');
  if (gifted === !!w.giftedBy) return;
  void st.giftWish(ref.ownerId, ref.id, gifted).then((err) => {
    if (err) useStore.getState().notice(err);
  });
}

/** Ссылка чужой хотелки может быть любой строкой — открываем только http(s) */
function openLink(wish: WishRow) {
  const url = safeLink(wish.link);
  if (url) Linking.openURL(url).catch(() => {});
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

/** Удержание: своя — правка, чужая — просмотр (в том числе на вкладке «Все») */
function longPressWish(key: string) {
  if (parseWishKey(key)?.ownerId === useStore.getState().me?.id) openWish(key);
  else holdWish(key);
}

const toggleSection = (section: WishSection) => useStore.getState().toggleSection(WISH_SECTIONS[section]);

/** Только то, что нужно вишлистам (и цветам людей): дела, идеи и «Смотреть» экран не перерисовывают */
const pickWishes = (s: StoreState): WishesSnapshot => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  wishes: s.wishes,
  activity: s.activity,
  activitySeen: s.activitySeen,
});

/** Закреплённая раскладка (только id и порядок): заново при новом фокусе экрана и смене ctx */
export function usePin(ctx: string, top: readonly { id: ID }[], bottom: readonly { id: ID }[]): Pinned | null {
  const [focus, setFocus] = useState(0);
  useFocusEffect(useCallback(() => setFocus((n) => n + 1), []));
  const key = `${focus}|${ctx}`;
  const [pin, setPin] = useState<(Pinned & { key: string }) | null>(null);
  const live = pin?.key === key ? pin : null;
  useEffect(() => {
    if (!live) return setPin({ key, top: top.map((r) => r.id), bottom: bottom.map((r) => r.id) });
    // Состав изменился: новые id — туда, где их уже показывает pinSections, удалённые — прочь, остальное на местах
    const next = pinSections([...top], [...bottom], live, asId, asId);
    const t = next.top.map((r) => r.id);
    const b = next.bottom.map((r) => r.id);
    if (!sameIds(t, live.top) || !sameIds(b, live.bottom)) setPin({ key, top: t, bottom: b });
  }, [live, key, top, bottom]);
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
  const collapsed = useStore((st) => st.collapsedSections);
  const colors = usePersonColors(s);
  const data = useMemo(() => wishesProps(s, colors, { personId, collapsed }), [s, colors, personId, collapsed]);
  const meId = s.me.id;
  const selected = data.selectedPersonId;
  // Вкладка другого человека: открывать его хотелки нельзя
  const other = selected !== meId && selected !== ALL_PEOPLE;
  // Отметки не двигают строки до нового фокуса, смены пользователя или человека
  const pin = usePin(`${meId}|${selected}`, data.wishes, data.gifted);
  const layout = useMemo(() => {
    const find = (key: ID) => s.wishes.find((w) => wishKey(w) === key);
    return pinSections(
      data.wishes,
      data.gifted,
      pin,
      (key) => {
        const w = find(key);
        if (!w) return undefined;
        // Сюда попадают только закрытые: своя — уже после «Уже у меня», имя дарителя можно показать
        const row = wishRow(w, colors, meId);
        return { ...row, note: [giftedFrom(w, s), row.note].filter(Boolean).join(' · ') };
      },
      (key) => {
        const w = find(key);
        // Возвращённая остаётся внизу без подписи: «от кого» своей хотелки не раскрываем
        return w && { id: key, title: w.title, from: '', action: wishAction(w, meId) };
      },
    );
  }, [data.wishes, data.gifted, pin, s, meId, colors]);

  // Выбор: свои — получено / удалить; чужие — подарю (если сервер умеет); из «Подарено» — вернуть
  const pickable = useMemo(
    () => [...data.wishes.map((w) => w.id).filter((k) => !!parseWishKey(k)), ...data.gifted.map((g) => g.id)],
    [data.wishes, data.gifted],
  );
  const sel = useSelection(pickable);
  const deleteSelected = useCallback(() => {
    const ids = (sel.selected ?? [])
      .map((k) => parseWishKey(k))
      .filter((r) => r?.ownerId === meId)
      .map((r) => r!.id);
    if (ids.length) useStore.getState().deleteWishesMany(ids);
    sel.cancel();
  }, [sel, meId]);
  const picked = sel.selected ?? [];
  const wst = wishStates(picked);
  const own = picked.filter((k) => parseWishKey(k)?.ownerId === meId);
  const ownClosed = wst.closed.filter((k) => parseWishKey(k)?.ownerId === meId);
  // Из чужих возвращаем только свою бронь
  const otherClosed = wst.closed.filter((k) =>
    s.wishes.some((w) => wishKey(w) === k && w.ownerId !== meId && w.giftedBy === meId && !w.receivedAt),
  );
  const selectActions: SelectAction[] = [
    ...(wst.mineOpen.length || (!wst.othersOpen.length && !wst.closed.length)
      ? [{ label: 'Получено', n: wst.mineOpen.length, onPress: () => (setReceivedMany(wst.mineOpen, true), sel.cancel()) }]
      : []),
    ...(wst.othersOpen.length ? [{ label: 'Подарю', n: wst.othersOpen.length, onPress: () => (void giftMany(wst.othersOpen, true), sel.cancel()) }] : []),
    ...(wst.closed.length
      ? [
          {
            label: 'Вернуть',
            n: ownClosed.length + otherClosed.length,
            onPress: () => {
              if (ownClosed.length) setReceivedMany(ownClosed, false);
              if (otherClosed.length) void giftMany(otherClosed, false);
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
      wishesCount={data.wishes.length}
      giftedCount={data.gifted.length}
      onSelectPerson={onSelectPerson}
      onToggleGift={toggleGift}
      onOpenLink={openLink}
      onOpenWish={holdWish}
      onLongPressWish={longPressWish}
      onToggleSection={toggleSection}
      onAdd={onAdd}
      groupLabel={groupLabel} onPickGroup={onPickGroup} onOpenFeed={onOpenFeed}
      onOpenSettings={onOpenSettings}
      onNavigate={onNavigate}
      onRec={onRec}
      selected={sel.selected}
      pickable={pickable}
      allSelected={sel.allSelected}
      onStartSelect={sel.start}
      onToggleSelect={sel.toggle}
      onSelectAll={sel.selectAll}
      onCancelSelect={sel.cancel}
      onDeleteSelected={deleteSelected}
      selectActions={selectActions}
    />
  );
});
