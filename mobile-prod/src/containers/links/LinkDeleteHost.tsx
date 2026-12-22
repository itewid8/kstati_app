/** Окно «удалить вместе со связанным» (хранилище: linkAsk). Кладётся в корень приложения рядом с UndoToast */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { describeRef, type LinkRow } from '@/adapters/links';
import { LINK_TYPE_LABEL, canDeleteLinked, refKey } from '@/lib/linked';
import { useStore } from '@/lib/store';
import { LinkDeleteSheet } from '@/screens/links';
import { useInsets } from '../common';
import { useLinkData } from './LinksContainer';

export function LinkDeleteHost() {
  const ask = useStore((s) => s.linkAsk);
  const meId = useStore((s) => s.me?.id);
  const groups = useStore((s) => s.groups);
  const data = useLinkData();
  const insets = useInsets();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setChosen(new Set()), [ask]);

  const rows = useMemo<LinkRow[]>(() => {
    if (!ask) return [];
    return ask.linked.flatMap((r) => {
      const d = describeRef(r, data);
      return d ? [{ key: refKey(r), ref: r, kind: LINK_TYPE_LABEL[r.type], ...d }] : [];
    });
  }, [ask, data]);
  const what = useMemo(() => {
    if (!ask) return '';
    if (ask.refs.length !== 1) return `Удалить записи: ${ask.refs.length}`;
    const r = ask.refs[0]!;
    const d = describeRef(r, data);
    return `Удалить: ${LINK_TYPE_LABEL[r.type].toLowerCase()} «${d?.title ?? ''}»`;
  }, [ask, data]);

  const readOnly = useMemo<ReadonlySet<string>>(() => new Set(rows.filter((r) => !canDeleteLinked(r.ref, meId, groups)).map((r) => r.key)), [rows, meId, groups]);
  // доступ пропал (вышли из группы, сменился аккаунт) — снимаем выбор со строк, ставших серыми
  useEffect(() => {
    setChosen((cur) => ([...cur].some((k) => readOnly.has(k)) ? new Set([...cur].filter((k) => !readOnly.has(k))) : cur));
  }, [readOnly]);
  const picked = useMemo(() => rows.filter((r) => chosen.has(r.key) && !readOnly.has(r.key)), [rows, chosen, readOnly]);
  const warning = picked.some((r) => r.ref.type === 'watch') ? 'Отмеченный фильм группы исчезнет у всех участников' : null;

  const onToggle = useCallback(
    (r: LinkRow) => {
      if (readOnly.has(r.key)) return;
      setChosen((cur) => {
        const next = new Set(cur);
        if (next.has(r.key)) next.delete(r.key);
        else next.add(r.key);
        return next;
      });
    },
    [readOnly],
  );
  const onConfirm = useCallback(() => {
    useStore.getState().resolveLinkAsk(picked.map((r) => r.ref));
  }, [picked]);
  const onClose = useCallback(() => useStore.getState().resolveLinkAsk(null), []);

  if (!ask) return null;
  return <LinkDeleteSheet visible what={what} rows={rows} chosen={chosen} readOnly={readOnly} warning={warning} baseCount={ask.refs.length} bottomInset={insets.bottom} onToggle={onToggle} onConfirm={onConfirm} onClose={onClose} />;
}
