import { useContext, useRef } from 'react';
import { Pressable } from 'react-native';
import { slotTime } from '@/lib/calendarLayout/touch';
import { immediatePress, CalendarTouch } from './useDragMove';

type Props = {
  date: string; left: number; width: number; top: number; height: number;
  hourPx?: number; h0?: number; onAdd?: (date: string, time: string) => void;
};

/** Отдельная подложка под карточками. Нажатие на дело не всплывает в создание. */
export function EmptySlot({ date, left, width, top, height, hourPx, h0 = 0, onAdd }: Props) {
  const touch = useContext(CalendarTouch);
  const y = useRef(0);
  if (!onAdd || height <= 0 || width <= 0) return null;
  return (
    <Pressable
      accessible={false}
      {...immediatePress}
      onPressIn={({ nativeEvent: e }) => {
        y.current = e.locationY;
        touch?.press(e);
      }}
      onPress={() => {
        if (touch && !touch.canTap()) return;
        onAdd(date, hourPx ? slotTime(y.current, h0, hourPx) : '09:00');
      }}
      style={{ position: 'absolute', left, width, top, height }}
    />
  );
}
