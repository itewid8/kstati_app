/** Цвета виджета на рабочем столе. Отдельно от палитры приложения: те же числа записаны в нативном виджете (KstatiWidget.kt) */
import type { Palette, Scheme } from '@/ui/tokens';

export type WidgetPalette = Pick<Palette, 'bg' | 'panel' | 'border' | 'hair' | 'text' | 'muted' | 'red'>;

export const widgetPalettes: Record<Scheme, WidgetPalette> = {
  light: { bg: '#F7F6F1', panel: '#FFFEFA', border: '#C9CAC5', hair: '#DBDCD5', text: '#191A19', muted: '#5D615B', red: '#E0281E' },
  dark: { bg: '#141515', panel: '#202121', border: '#484B48', hair: '#353837', text: '#F3F3EC', muted: '#B5B9B4', red: '#FF3B30' },
};
