/**
 * Зимнее оформление (макет «Зима в Кстати»): снег на кнопках, гирлянда, снеговики и ёлки в сугробах, падающий снег.
 * Только веб-версия; на телефоне (iOS, Android) всё выключено и раскладка прежняя.
 * Выключить зиму целиком — WINTER = false.
 */
import { Platform } from 'react-native';

export const WINTER = Platform.OS === 'web';

/**
 * Сдвиги раскладки под снег (px), чтобы сугробы и гирлянда не наезжали на соседние строки. Без зимы — нули.
 * bar — верхняя панель (над ней сугробы), head — строка периода и заголовок «Смотреть», view — переключатель вида,
 * calendar — содержимое календаря, tabsCompact / contentCompact — вкладки и списки «Хочу» и «Заметок»,
 * tabs / content — вкладки и список «Смотреть»; nav — подъём нижней навигации, bottom — насколько выше
 * кончается содержимое над навигацией. Навигация теперь в один ряд и без сугробов, поэтому nav и bottom — нули и зимой.
 */
export const WIN = WINTER
  ? { bar: 16, head: 8, view: 96, calendar: 22, tabsCompact: 18, contentCompact: 18, tabs: 8, content: 8, sectionGap: 26, nav: 0, bottom: 0 }
  : { bar: 0, head: 0, view: 0, calendar: 0, tabsCompact: 0, contentCompact: 0, tabs: 0, content: 0, sectionGap: 0, nav: 0, bottom: 0 };

/** Цвета зимы для темы: снег, тени сугроба, провод гирлянды, ёлка и снеговик (как в макете) */
export type WinterColors = {
  snow: string;
  wire: string;
  socket: string;
  lampGlow: number;
  capFill: string;
  capShade: string;
  capEdge: string;
  outline: string;
  green: string;
  greenDark: string;
  shade: string;
  hat: string;
  red: string;
  flakeFill: string;
  /** Тень квадратика снега (компьютер, светлая тема) */
  snowShadow: string;
};

export const winterColors: Record<'light' | 'dark', WinterColors> = {
  light: {
    snow: '#FFFFFF',
    wire: '#2F4A39',
    socket: '#5E5E58',
    lampGlow: 2,
    capFill: '#FFFFFF',
    capShade: '#D5DFEA',
    capEdge: '#9DB1C8',
    outline: '#161616',
    green: '#2E7D57',
    greenDark: '#1A5A3A',
    shade: '#CDD8E6',
    hat: '#111111',
    red: '#E0281E',
    flakeFill: '#DAD9D3',
    snowShadow: '0 0 0 0.5px rgba(95,120,150,0.35), 0 1px 2px rgba(60,80,110,0.3)',
  },
  dark: {
    snow: '#FFFFFF',
    wire: '#3D4A41',
    socket: '#8C8C85',
    lampGlow: 6,
    capFill: '#E8EDF3',
    capShade: '#AEBCCC',
    capEdge: '#FFFFFF',
    outline: '#0B0B0B',
    green: '#2E8B5A',
    greenDark: '#1C5E3C',
    shade: '#B9C6D6',
    hat: '#2A2A2A',
    red: '#E0281E',
    flakeFill: '#2A2A2A',
    snowShadow: 'none',
  },
};
