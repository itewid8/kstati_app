import { useCallback, useContext, useEffect, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import { scheduleOffset } from '../../../lib/calendarLayout/hourRange';
import { DragScroll } from './useDragMove';

/** При входе показываем текущее время в верхней трети окна.
 * morningY — начало утра под хвостом ночного дела: без текущего времени открываем с него.
 * resetKey — сигнал входа: его смена заново открывает сетку на текущем времени, даже если период прежний.
 * Обновление часов и отметка дела не сбивают ручную прокрутку. */
export function useScheduleScroll(period: string, top: number, height: number, content: number, nowY?: number, morningY = 0, resetKey?: number) {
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
  start.current = scheduleOffset(height, content, nowY, morningY);
  const lastReset = useRef(resetKey);
  const ready = height > 0;
  useEffect(() => {
    if (!ready) return;
    // Перелистывание при переносе и его отмена сохраняют позицию вместо перехода к текущему часу
    const l = link?.current;
    // Новый вход важнее позиции, оставшейся от прошлого переноса
    const entered = lastReset.current !== resetKey;
    lastReset.current = resetKey;
    const hold = entered ? null : l?.hold;
    const y = Math.max(0, Math.min(limit.current, hold ?? start.current));
    if (l) l.hold = null;
    offset.current = y;
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [period, ready, link, resetKey]);
  useEffect(() => {
    const l = link?.current;
    if (!l || !ready) return;
    const port = { get: () => offset.current, to };
    l.port = port;
    return () => { if (l.port === port) l.port = null; };
  }, [link, ready, to]);
  return { scrollRef, originY, onScroll };
}
