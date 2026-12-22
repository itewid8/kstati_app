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

/** Мягкие заливки и тёмные буквы из макета. Свои цвета профиля сохраняем. */
export function feedAvatar(color: PersonColor, theme: Theme) {
  const variants = {
    blue: ['#dce7fa', '#225198', '#243a59', '#b4cfff'],
    pink: ['#ede0f4', '#714a87', '#40324c', '#e7c5fc'],
    violet: ['#ede0f4', '#714a87', '#40324c', '#e7c5fc'],
    green: ['#d7ebde', '#2a633c', '#233d34', '#afeec4'],
    yellow: ['#f5e4c5', '#7e4a19', '#493627', '#ffcc98'],
    orange: ['#f5e4c5', '#7e4a19', '#493627', '#ffcc98'],
    teal: ['#d2eae6', '#1b6359', '#213f3a', '#a8e7da'],
  } as const;
  const palette = variants[color as keyof typeof variants];
  if (!palette) return { color: theme.person(color), ink: theme.personInk(color) };
  return theme.dark ? { color: palette[2], ink: palette[3] } : { color: palette[0], ink: palette[1] };
}

/** Тема по системе (или выбранная в настройках через Appearance). Объект стабилен для каждой темы */
export function useTheme(): Theme {
  const system = useColorScheme();
  const forced = useForcedScheme();
  const preview = useContext(SchemePreview);
  const scheme = preview === 'system' ? system : preview ?? forced ?? system;
  return themes[scheme === 'dark' ? 'dark' : 'light'];
}
