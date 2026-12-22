/**
 * Удержание элемента списка или календаря: через LONG_PRESS_MS элемент меряет себя в окне (measureInWindow) и отдаёт
 * свою копию без обработчиков — хост быстрых действий рисует её поднятой над затемнением (C-Quick*).
 * Компонент вызывает useLift и вешает ref и onLongPress на свой Pressable (delayLongPress = LONG_PRESS_MS).
 */
import { useCallback, useMemo, useRef, type ReactElement } from 'react';
import { Platform, type View } from 'react-native';
import { contextMenu } from './desktop';
import type { LiftRect, LiftShape } from './liftMath';

export type { LiftRect, LiftShape } from './liftMath';

/** Нажатый элемент: где он в окне, как его поднимать и его копия для рамки */
export type LiftTarget = { rect: LiftRect; shape: LiftShape; node: ReactElement };
export type LiftHandler = (target: LiftTarget) => void;

/** Задержка удержания: короче — путается с прокруткой, длиннее — кажется, что не сработало */
export const LONG_PRESS_MS = 350;

/** После удержания синтетический click браузера может закрыть уже открытый редактор.
 * Гасим только окончание текущего касания на исходной строке. */
export function finishHold(view: View | null) {
  if (Platform.OS !== 'web' || !view) return;
  type EndEvent = { cancelable: boolean; preventDefault(): void };
  type Listener = (event: EndEvent) => void;
  const el = view as unknown as {
    addEventListener(type: string, callback: Listener, options?: { passive: boolean }): void;
    removeEventListener(type: string, callback: Listener): void;
  };
  const clear = () => {
    el.removeEventListener('touchend', end);
    el.removeEventListener('touchcancel', clear);
    el.removeEventListener('touchstart', clear);
  };
  const end = (event: EndEvent) => {
    if (event.cancelable) event.preventDefault();
    clear();
  };
  el.addEventListener('touchend', end, { passive: false });
  el.addEventListener('touchcancel', clear);
  el.addEventListener('touchstart', clear);
}

/** copy — копия элемента без обработчиков (строится только в момент удержания) */
export const useLift = (onLift: LiftHandler | undefined, shape: LiftShape, copy: () => ReactElement) => {
  const ref = useRef<View>(null);
  const latest = useRef(copy);
  latest.current = copy;
  const onLongPress = useCallback(() => {
    const view = ref.current;
    if (!onLift || !view) return;
    finishHold(view);
    view.measureInWindow((x, y, width, height) => onLift({ rect: { x, y, width, height }, shape, node: latest.current() }));
  }, [onLift, shape]);
  const menu = useMemo(() => contextMenu(onLift ? onLongPress : undefined), [onLift, onLongPress]);
  return { ref, onLongPress: onLift ? onLongPress : undefined, menu };
};
