import { createContext, useContext } from 'react';
import { useForcedScheme } from './forcedScheme';
import { useColorScheme } from 'react-native';
import type { PersonColor } from '@/lib/types';
import { palettes, personColor, personInk, type Palette, type Scheme } from './tokens';

export type Theme = {
  scheme: Scheme;
  dark: boolean;
  c: Palette;
  /** Цвет человека под текущую тему */
  person: (color: PersonColor) => string;
  /** Текст поверх цвета человека */
  personInk: (color: PersonColor) => string;
};

/** Локальное превью в настройках не меняет тему остальных экранов. */
export const SchemePreview = createContext<Scheme | 'system' | undefined>(undefined);

const themes: Record<Scheme, Theme> = {
  light: {
    scheme: 'light',
    dark: false,
    c: palettes.light,
    person: (color) => personColor(color, 'light'),
    personInk: (color) => personInk(color, 'light'),
  },
  dark: {
    scheme: 'dark',
    dark: true,
    c: palettes.dark,
    person: (color) => personColor(color, 'dark'),
    personInk: (color) => personInk(color, 'dark'),
  },
};

/** Квадрат человека: заливка его цветом и буква поверх */
export const personTile = (color: PersonColor, theme: Theme) => ({ color: theme.person(color), ink: theme.personInk(color) });

/** Тема по системе (или выбранная в настройках через Appearance). Объект стабилен для каждой темы */
export function useTheme(): Theme {
  const system = useColorScheme();
  const forced = useForcedScheme();
  const preview = useContext(SchemePreview);
  const scheme = preview === 'system' ? system : preview ?? forced ?? system;
  return themes[scheme === 'dark' ? 'dark' : 'light'];
}
