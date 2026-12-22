import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useSelection } from '../common/useSelection';
import type { SelectAction } from '@/ui';
import { setReceivedMany, wishStates } from './bulk';
import { emptyDraft } from '@/components/CardSheet';
import { ALL_PEOPLE, WISH_SECTIONS, parseWishKey, pinSections, linkDomain, wishKey, wishRow, wishesProps, giftedFrom, wishAction, type Pinned, type WishesSnapshot } from '@/adapters/lists/wishes';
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
  // Отметки не двигают строки до нового фокуса, смены человека или открытия/сворачивания «Подарено»
  const pin = usePin(`${meId}|${selected}|${data.giftedOpen}`, data.wishes, data.gifted);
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
        const own = w?.ownerId === meId;
        return w && { id: key, title: w.title, from: '', own, action: own ? wishAction(w, meId) : 'Ещё не получено' };
      },
    );
  }, [data.wishes, data.gifted, pin, s, meId, colors]);

  // Выбор только своих: получено / вернуть / удалить
  const pickable = useMemo(
    () => [...data.wishes, ...data.gifted].map((r) => r.id).filter((k) => parseWishKey(k)?.ownerId === meId),
    [data.wishes, data.gifted, meId],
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
