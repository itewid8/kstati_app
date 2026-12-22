/**
 * Общие цвета и типографика мобильных экранов. Размеры в dp, letterSpacing — в px.
 */
import type { PaletteKey, PersonColor } from '@/lib/types';

export type Scheme = 'light' | 'dark';

export type Palette = {
  /** Фон экрана */
  bg: string;
  /** Плашки, кнопки, строки списка */
  panel: string;
  /** Чередование колонок (неделя) */
  alt: string;
  /** Рамки 1.5px */
  border: string;
  /** Разделители строк 1px */
  hair: string;
  /** Рамка приглушённой секции («Подарено», «Архив») */
  hairStrong: string;
  /** Дни чужого месяца, неактивное */
  faint: string;
  text: string;
  muted: string;
  /** Запись, «сегодня», удаление */
  red: string;
  /** Предупреждения */
  warn: string;
  /** Свечение точки REC */
  glow: string;
  /** Затемнение под нижним окном */
  scrim: string;
  /** Прозрачность заливки цветом человека (ярлыки, диапазоны) */
  tintAlpha: number;
  /** Акцент: активные элементы, ссылки */
  accent: string;
  /** Мягкая заливка акцентом (выделение, активная вкладка) */
  accentSoft: string;
  /** Голосовая запись */
  voice: string;
  /** Мягкая заливка под голосовой записью */
  voiceSoft: string;
  /** Успех, «готово» */
  success: string;
};

/*
 * Общие токены по согласованному макету: bg, panel, alt, hair, border, text, muted,
 * accent / accentSoft, voice / voiceSoft, success — светлая/тёмная пары.
 * hairStrong, faint, red, warn, glow, scrim — прежние значения.
 * tintAlpha: 0.2 / 0.24 (Week, EditDate); в List — 0.14 / 0.16, там это заливка плана, не диапазона.
 */
export const palettes: Record<Scheme, Palette> = {
  light: {
    bg: '#F7F6F1',
    panel: '#FFFEFA',
    alt: '#EFEFE9',
    border: '#C9CAC5',
    hair: '#DBDCD5',
    hairStrong: '#A3A29C',
    faint: '#A3A29C',
    text: '#191A19',
    muted: '#5D615B',
    red: '#E0281E',
    warn: '#A15C00',
    glow: 'rgba(224,40,30,0.6)',
    scrim: 'rgba(17,17,17,0.45)',
    tintAlpha: 0.2,
    accent: '#1F559F',
    accentSoft: '#DAE7FF',
    voice: '#B32C22',
    voiceSoft: '#FFE3DF',
    success: '#08734D',
  },
  dark: {
    bg: '#141515',
    panel: '#202121',
    alt: '#232525',
    border: '#484B48',
    hair: '#353837',
    hairStrong: '#3A3A3A',
    faint: '#4A4A47',
    text: '#F3F3EC',
    muted: '#B5B9B4',
    red: '#FF3B30',
    warn: '#E5A50A',
    glow: 'rgba(255,59,48,0.6)',
    scrim: 'rgba(0,0,0,0.6)',
    tintAlpha: 0.24,
    accent: '#A5C6FF',
    accentSoft: '#223552',
    voice: '#FF9384',
    voiceSoft: '#512B2A',
    success: '#7BE1AE',
  },
};

/* ---------- Цвета людей ---------- */

/**
 * Цвет человека один и тот же во всех группах — из его профиля (User.color).
 * В макетах: s = blue (Саня), k = pink (Карина), g/o = green, y = yellow.
 * fill — заливка/полоса, ink — текст поверх заливки.
 */
const PERSON: Record<PaletteKey, Record<Scheme, { fill: string; ink: string }>> = {
  blue: { light: { fill: '#2F6BDB', ink: '#FFFFFF' }, dark: { fill: '#5B8DEF', ink: '#1A1A1A' } },
  pink: { light: { fill: '#E2407E', ink: '#1A1A1A' }, dark: { fill: '#F06A9B', ink: '#1A1A1A' } },
  green: { light: { fill: '#1F9D57', ink: '#FFFFFF' }, dark: { fill: '#3DBE76', ink: '#1A1A1A' } },
  yellow: { light: { fill: '#E0A800', ink: '#1A1A1A' }, dark: { fill: '#F2C230', ink: '#1A1A1A' } },
  orange: { light: { fill: '#F2711C', ink: '#1A1A1A' }, dark: { fill: '#FF8C42', ink: '#1A1A1A' } },
  violet: { light: { fill: '#7C4DDB', ink: '#FFFFFF' }, dark: { fill: '#9B74F0', ink: '#1A1A1A' } },
  teal: { light: { fill: '#0E9AA7', ink: '#1A1A1A' }, dark: { fill: '#2CC0CC', ink: '#1A1A1A' } },
};

const isHex = (c: PersonColor): c is `#${string}` => c.startsWith('#');

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}

/** Цвет человека под тему: ключ палитры или свой «#rrggbb» */
export function personColor(color: PersonColor, scheme: Scheme): string {
  return isHex(color) ? color : PERSON[color][scheme].fill;
}

/** Текст поверх цвета человека (буква на кнопке профиля и т.п.) */
export function personInk(color: PersonColor, scheme: Scheme): string {
  if (!isHex(color)) return PERSON[color][scheme].ink;
  const l = luminance(color);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (luminance('#1A1A1A') + 0.05) ? '#FFFFFF' : '#1A1A1A';
}

/** Полупрозрачная заливка цветом (hex → rgba) */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* ---------- Размеры ---------- */

export const space = {
  /** Поля экрана слева и справа */
  side: 16,
  /** Зазор между кнопками верхней панели */
  barGap: 8,
  /** Зазор между ячейками нижней навигации */
  navGap: 4,
} as const;

export const size = {
  border: 1.5,
  hairline: 1,
  strip: 1.5,

  topBarTop: 8,
  topBarHeight: 40,
  iconButton: 40,
  /** Иконки верхней панели (в List и EditDate — 16) */
  icon: 18,
  iconSmall: 16,

  titleTop: 58,
  titleHeight: 42,

  tabsTop: 108,
  tab: 38,
  viewSwitch: 28,

  /** Где начинается основной контент под вкладками */
  contentTop: 150,
  /** Экраны с названием в верхней панели (Заметки, Хочу): вкладки — на месте заголовка, контент — на 50 выше */
  tabsTopCompact: 58,
  contentTopCompact: 100,
  /** Нижний край контента над навигацией (высота навигации 61 + 8) */
  contentBottom: 69,

  sectionHeader: 40,
  row: 50,
  /** Строка свёрнутого списка «сделано» (34 + разделитель) */
  doneRow: 44,
  checkbox: 18,
  checkTap: 40,
  rowAction: 40,

  /** Навигация в один ряд, прижата к низу */
  navBottom: 0,
  navHeight: 61,
  recWidth: 104,
  /** «＋» (создать вручную) справа от REC в нижней навигации */
  addWidth: 64,
  /** Зазор между сеткой разделов, REC и «＋» */
  navBarGap: 8,
  recDot: 26,

  grabberWidth: 36,
  grabberHeight: 4,
} as const;

/* ---------- Шрифты ---------- */

/**
 * Имена семейств из @expo-google-fonts: на телефоне у каждого начертания своё семейство,
 * fontWeight с ними не задаём (Android иначе подменяет шрифт).
 */
export const fonts = {
  sans400: 'Geist_400Regular',
  sans500: 'Geist_500Medium',
  sans600: 'Geist_600SemiBold',
  sans700: 'Geist_700Bold',
  mono400: 'GeistMono_400Regular',
  mono500: 'GeistMono_500Medium',
  mono600: 'GeistMono_600SemiBold',
} as const;

type TextPreset = {
  fontFamily: string;
  fontSize: number;
  letterSpacing?: number;
  lineHeight?: number;
};

/** em → px */
const em = (value: number, fontSize: number) => Math.round(value * fontSize * 1000) / 1000;

const mono = (fontFamily: string, fontSize: number, spacingEm = 0, lineHeight?: number): TextPreset => ({
  fontFamily,
  fontSize,
  ...(spacingEm ? { letterSpacing: em(spacingEm, fontSize) } : null),
  ...(lineHeight ? { lineHeight } : null),
});

const mainTitle = { fontFamily: fonts.sans600, fontSize: 26, lineHeight: 32, letterSpacing: em(-0.02, 26) };
const body = { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 };
const secondary = { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 };
const meta = { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 };

export const type = {
  h1: mainTitle,
  barTitle: mainTitle,
  innerTitle: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28, letterSpacing: em(-0.02, 22) },
  sectionTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  secondary,
  /** Заголовок карточки 24/28 */
  h2: { fontFamily: fonts.sans600, fontSize: 24, lineHeight: 28, letterSpacing: em(-0.04, 24) },
  /** Подпись в верхней панели «ВИШЛИСТЫ · 4 ЧЕЛОВЕКА» */
  caption: mono(fonts.sans400, 12, 0),
  /** Подпись рядом с «Назад» «ДЕЛО · МЫ С КАРИНОЙ» */
  backLabel: mono(fonts.sans500, 12, 0),
  /** Выбор группы в верхней панели */
  group: body,
  /** Буква на кнопке профиля */
  avatar: mono(fonts.sans600, 14, 0),
  /** Вкладки 32px */
  tab: mono(fonts.sans500, 13, 0),
  tabActive: mono(fonts.sans500, 13, 0),
  /** Переключатель вида 28px */
  view: mono(fonts.mono400, 9.5, 0.08),
  viewActive: mono(fonts.mono600, 9.5, 0.08),
  /** Шапка секции 22px */
  section: mono(fonts.sans600, 14, 0),
  rowTitle: body,
  rowMeta: meta,
  /** Число/время справа в строке */
  rowValue: meta,
  /** Строка «сделано» */
  doneTitle: secondary,
  doneMeta: meta,
  /** Имя человека рядом с цветным квадратом */
  person: mono(fonts.sans500, 11, 0),
  /** Подпись поля в карточке «КОГДА» */
  fieldLabel: mono(fonts.mono600, 9, 0.08),
  fieldValue: mono(fonts.mono500, 11, 0.02),
  /** Нижняя навигация */
  nav: mono(fonts.mono400, 10.5, 0.08),
  navActive: mono(fonts.mono600, 10.5, 0.08),
  rec: mono(fonts.mono600, 10, 0.12),
  /** Кнопки действий в окнах «СОХРАНИТЬ» */
  action: mono(fonts.mono600, 10.5, 0.1),
} as const satisfies Record<string, TextPreset>;

/** «04» — счётчики в шапках секций */
export const pad2 = (n: number) => String(n).padStart(2, '0');
