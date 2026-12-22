import type { PaletteKey, PersonColor } from '@/lib/types';
import type { Palette } from '@/ui/tokens';

const shades: Record<PaletteKey, string> = {
  blue: '#316bd6', pink: '#d94378', green: '#19864d', yellow: '#e2ac10',
  orange: '#e37222', violet: '#7851d6', teal: '#09888c',
};
export const profileColor = (key: PersonColor) => shades[key as PaletteKey] ?? key;

const hexNumber = (color: string) => {
  const hex = color.replace('#', '');
  return parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex.slice(0, 6), 16);
};

/** Смесь двух hex-цветов: share — доля второго */
const mix = (from: string, to: string, share: number) => {
  const a = hexNumber(from);
  const b = hexNumber(to);
  const channels = [16, 8, 0].map((shift) =>
    Math.round(((a >> shift) & 255) * (1 - share) + ((b >> shift) & 255) * share)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${channels.join('')}`;
};

export const avatarTone = (color: string, c: Palette) => ({
  fill: mix(c.panel, color, 0.24),
  ink: mix(c.text, color, 0.46),
});
