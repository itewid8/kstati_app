import { useCallback, useContext, useEffect, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import { DragScroll } from './useDragMove';

/** Запас под текущим временем (около часа), при котором прокрутка на старте не нужна */
const NOW_MARGIN = 60;

/** При входе показываем текущий час; если он и так виден с запасом, остаёмся вверху, где полосы и утро.
 * morningY — начало утра под хвостом ночного дела: без текущего времени открываем с него.
 * Обновление часов и отметка дела не сбивают ручную прокрутку. */
export function useScheduleScroll(period: string, top: number, height: number, content: number, nowY?: number, morningY = 0) {
  const scrollRef = useRef<ScrollView>(null);
  const offset = useRef(0);
  const link = useContext(DragScroll);
  const limit = useRef(0);
  limit.current = Math.max(0, content - height);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // При переносе позицию ведёт to: запоздалые события не должны её откатывать
    if (!link?.current.drag) offset.current = e.nativeEvent.contentOffset.y;
  }, [link]);
  const to = useCallback((y: number) => {
    const next = Math.max(0, Math.min(limit.current, y));
    if (Math.abs(next - offset.current) < 0.5) return false;
    offset.current = next;
    scrollRef.current?.scrollTo({ y: next, animated: false });
    return true;
  }, []);
  const originY = useCallback(() => top - offset.current, [top]);
  const start = useRef(0);
  const wanted = nowY == null ? morningY : nowY + NOW_MARGIN <= height ? 0 : nowY - height / 3;
  start.current = Math.max(0, Math.min(content - height, wanted));
  const ready = height > 0;
  useEffect(() => {
    if (!ready) return;
    // Перелистывание при переносе и его отмена сохраняют позицию вместо перехода к текущему часу
    const l = link?.current;
    const y = Math.max(0, Math.min(limit.current, l?.hold ?? start.current));
    if (l) l.hold = null;
    offset.current = y;
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [period, ready, link]);
  useEffect(() => {
    const l = link?.current;
    if (!l || !ready) return;
    const port = { get: () => offset.current, to };
    l.port = port;
    return () => { if (l.port === port) l.port = null; };
  }, [link, ready, to]);
  return { scrollRef, originY, onScroll };
}
