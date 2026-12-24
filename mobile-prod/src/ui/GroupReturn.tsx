import { createContext, useContext } from 'react';
import { IconButton } from './IconButton';
import { size as S } from './tokens';

export type GroupReturnValue = { label: string; back: () => void };

/** В списке, открытом поверх группы, навигация назад остаётся в стеке группы. */
export const GroupReturn = createContext<GroupReturnValue | null>(null);

export function GroupBack() {
  const target = useContext(GroupReturn);
  return target ? <IconButton icon="back" iconSize={S.iconSmall} accessibilityLabel={target.label} onPress={target.back} /> : null;
}
