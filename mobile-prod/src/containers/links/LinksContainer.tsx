/**
 * Блок «Связи» для записи self: связанное, убрать связь, связать с другой записью (окно выбора с поиском).
 * Новой записи (ещё не сохранена) блока нет
 */
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import { BackHandler, type StyleProp, type ViewStyle } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { LINK_LIMIT, describeRef, linkCandidates, linkRows, type LinkData, type LinkFilter, type LinkRow } from '@/adapters/links';
import { useStore } from '@/lib/store';
import type { LinkRef } from '@/lib/types';
import { LinkPickerSheet, LinksSection } from '@/screens/links';
import { useClock, useInsets } from '../common';
import { openRef } from './open';

const KIND_NAME: Record<LinkRef['type'], string> = { task: 'Дело', watch: 'Фильм', wish: 'Желание', note: 'Заметка' };

/** Что нужно блоку из хранилища — те же ссылки на списки, лишних перерисовок нет */
export function useLinkData(): LinkData {
  return useStore(
    useShallow((s) => ({ tasks: s.tasks, watch: s.watch, wishes: s.wishes, topics: s.topics, ideas: s.ideas, links: s.links, users: s.users, groups: s.groups, meId: s.me?.id ?? '' })),
  );
}

/** Есть ли у записи видимые связи: у заметки и темы без связей блока нет, связать — в «Ещё» */
export function useHasLinks(self: LinkRef | null): boolean {
  const data = useLinkData();
  return useMemo(() => !!self && linkRows(self, data).length > 0, [self, data]);
}

/** pickRef — только окно выбора записи без блока, открывается вызовом; compact — блок внутри шторки дела; disabled запрещает добавлять и убирать связи */
type Props = { self: LinkRef; style?: StyleProp<ViewStyle>; compact?: boolean; disabled?: boolean; row?: boolean; pickRef?: RefObject<(() => void) | null> };

export function LinksContainer({ self, style, compact = false, disabled = false, row = false, pickRef }: Props) {
  const data = useLinkData();
  const clock = useClock();
  const insets = useInsets();
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LinkFilter>('all');
  const rows = useMemo(() => linkRows(self, data), [self, data]);
  const selfTitle = useMemo(() => describeRef(self, data)?.title, [self, data]);
  const candidates = useMemo(
    () => (picking ? linkCandidates(self, data, query, clock.today, LINK_LIMIT, filter) : []),
    [picking, self, data, query, clock.today, filter],
  );

  const onUnlink = useCallback((r: LinkRow) => r.linkId && useStore.getState().unlink(r.linkId), []);
  const onOpen = useCallback((r: LinkRow) => openRef(r.ref), []);
  const onAdd = useCallback(() => {
    setQuery('');
    setFilter('all');
    setPicking(true);
  }, []);
  useEffect(() => {
    if (!pickRef) return;
    pickRef.current = onAdd;
    return () => { pickRef.current = null; };
  }, [pickRef, onAdd]);
  const onPick = useCallback(
    (r: LinkRow) => {
      useStore.getState().linkItems(self, r.ref);
      setPicking(false);
    },
    [self],
  );
  const onClose = useCallback(() => setPicking(false), []);

  // Android «назад» поверх шторки дела: сначала закрыть выбор записи, а не саму шторку
  useEffect(() => {
    if (!(compact || pickRef) || !picking) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPicking(false);
      return true;
    });
    return () => sub.remove();
  }, [compact, pickRef, picking]);

  return (
    <>
      {pickRef ? null : <LinksSection rows={rows} onOpen={onOpen} onUnlink={onUnlink} onAdd={onAdd} disabled={disabled} row={row} style={style} />}
      <LinkPickerSheet
        visible={picking}
        selfTitle={selfTitle}
        selfType={self.type}
        query={query}
        filter={filter}
        rows={candidates}
        selfKind={KIND_NAME[self.type]}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onQuery={setQuery}
        onFilter={setFilter}
        onPick={onPick}
        onClose={onClose}
      />
    </>
  );
}
