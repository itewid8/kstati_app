import type { Palette } from '@/ui/tokens';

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
