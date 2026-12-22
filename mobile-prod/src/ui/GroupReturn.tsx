import { createContext, useContext } from 'react';
import { Pressable, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useDensity } from './density';
import { space } from './tokens';
import { useTheme } from './useTheme';

export type GroupReturnValue = { label: string; back: () => void };

/** В списке, открытом поверх группы, навигация назад остаётся в стеке группы. */
export const GroupReturn = createContext<GroupReturnValue | null>(null);

export function groupHeaderTop(width: number) {
  return width <= 365 ? 3 : 6;
}

export function GroupBack({ fixedInset = false }: { fixedInset?: boolean }) {
  const { px } = useDensity();
  const target = useContext(GroupReturn);
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  if (!target) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={target.label}
      onPress={target.back}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        // Сдвиг выравнивает саму стрелку, а не область нажатия, по левому полю экрана
        marginLeft: (width <= 365 ? 1 : 6) - (fixedInset ? space.side : px(space.side)),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
        <Path d="M15 5 8 12l7 7" stroke={c.text} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}
