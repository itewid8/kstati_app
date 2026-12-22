import { createContext, useContext } from 'react';
import { IconButton } from './IconButton';
import { size as S } from './tokens';

/** В списке, открытом поверх группы, навигация назад остаётся в стеке группы. */
export const GroupReturn = createContext<(() => void) | null>(null);

export function GroupBack() {
  const back = useContext(GroupReturn);
  return back ? <IconButton icon="back" accessibilityLabel="Назад" onPress={back} iconSize={S.iconSmall} /> : null;
}
