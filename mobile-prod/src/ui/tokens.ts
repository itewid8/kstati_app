/**
 * Дизайн-система «Инструмент»: скругления по ролям (radius), нейтральные рамки прозрачные, Geist + Geist Mono.
 * Размеры в dp, letterSpacing — в px (в макетах em: 0.08em × 10px = 0.8). Подписи интерфейса — моноширинные заглавные.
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
  /** Нейтральная рамка 1.5px: прозрачная, держит геометрию. Для видимых индикаторов — hairStrong */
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
 * accent и accentSoft — цвет текста и приглушённая заливка: отдельного цвета у ссылок и активных элементов нет.
 * voice — красный микрофона, success — зелёная галочка «сделано».
 * tintAlpha: 0.2 / 0.24 (Week, EditDate); в List — 0.14 / 0.16, там это заливка плана, не диапазона.
 */
export const palettes: Record<Scheme, Palette> = {
  light: {
    bg: '#E7E6E1',
    panel: '#F4F3EF',
    alt: '#DEDDD7',
    border: 'transparent',
    hair: '#CFCEC8',
    hairStrong: '#A3A29C',
    faint: '#A3A29C',
    text: '#111111',
    muted: '#5E5E58',
    red: '#D3241A',
    warn: '#A15C00',
    glow: 'rgba(224,40,30,0.6)',
    scrim: 'rgba(17,17,17,0.45)',
    tintAlpha: 0.2,
    accent: '#111111',
    accentSoft: '#DEDDD7',
    voice: '#D3241A',
    voiceSoft: '#F4F3EF',
    success: '#1F9D57',
  },
  dark: {
    bg: '#0B0B0B',
    panel: '#151515',
    alt: '#1E1E1E',
    border: 'transparent',
    hair: '#222222',
    hairStrong: '#3A3A3A',
    faint: '#4A4A47',
    text: '#F2F2F0',
    muted: '#94948F',
    red: '#FF3B30',
    warn: '#E5A50A',
    glow: 'rgba(255,59,48,0.6)',
    scrim: 'rgba(0,0,0,0.6)',
    tintAlpha: 0.24,
    accent: '#F2F2F0',
    accentSoft: '#1E1E1E',
    voice: '#FF3B30',
    voiceSoft: '#151515',
    success: '#3DBE76',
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

/** Базовые скругления; в экранах используем роли из radius */
const radiusBase = { s: 4, m: 6, l: 8 } as const;

export const radius = {
  /** Кнопки, поля, вкладки */
  control: radiusBase.l,
  /** Секции и крупные плашки */
  section: radiusBase.l,
  /** Маленькие карточки, даты */
  compact: radiusBase.m,
  /** Малые чекбоксы и метки */
  mark: radiusBase.s,
} as const;

/** Шкала отступов: ключ равен значению в dp */
export const spacing = {
  1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8,
  9: 9, 10: 10, 11: 11, 12: 12, 13: 13, 14: 14, 15: 15, 16: 16,
  18: 18, 20: 20, 22: 22, 24: 24, 26: 26, 28: 28,
} as const;

/** Шкала стандартных сторон элементов и иконок: ключ равен значению в dp */
export const controlSize = {
  12: 12, 14: 14, 16: 16, 18: 18, 20: 20, 22: 22, 24: 24, 26: 26,
  28: 28, 30: 30, 32: 32, 34: 34, 36: 36, 38: 38, 40: 40, 42: 42,
  44: 44, 46: 46, 48: 48, 50: 50, 52: 52, 56: 56, 60: 60, 64: 64,
} as const;

export const space = {
  /** Поля экрана слева и справа */
  side: spacing[16],
  /** Зазор между кнопками верхней панели */
  barGap: spacing[8],
  /** Зазор между ячейками нижней навигации */
  navGap: spacing[4],
  /** Зазор между вкладками и списком под ними */
  listGap: spacing[10],
  /** Поля текста в кнопке выбора группы */
  groupPad: spacing[12],
  /** Зазор между названием группы и стрелкой */
  groupGap: spacing[8],
} as const;

// Боковые поля нижних панелей: одинаковы на всех вкладках и стабильны при смене масштаба.
export const navEdges = { left: space.side, right: space.side };

export const size = {
  border: 1.5,
  hairline: 1,
  strip: 1.5,

  /** Минимальная зона нажатия при уменьшенном масштабе */
  touchMin: controlSize[38],
  /** Удобная зона нажатия: навигация, инструменты заметки */
  touchComfort: controlSize[44],

  topBarTop: spacing[8],
  /** Внутренние экраны: «Назад» и название */
  innerTop: spacing[16],
  topBarHeight: controlSize[40],
  iconButton: controlSize[40],
  /** Иконки верхней панели (в List и EditDate — 16) */
  icon: controlSize[18],
  iconSmall: controlSize[16],

  titleTop: 58,
  titleHeight: controlSize[42],

  tabsTop: 108,
  /** Экраны без заголовка («Хочу», «Смотреть», «Заметки»): вкладки сразу под шапкой и список под ними */
  listTabsTop: 58,
  tab: controlSize[34],
  /** Минимальная высота вкладки при уменьшенном масштабе */
  tabMin: controlSize[32],
  viewSwitch: controlSize[34],

  /** Где начинается основной контент под вкладками */
  contentTop: 150,
  /** Экраны с названием в верхней панели (Заметки, Хочу): вкладки — на месте заголовка, контент — на 50 выше */
  tabsTopCompact: 58,
  contentTopCompact: 100,
  /** Нижний край контента над навигацией (отступ 18 + высота 56 + 8) */
  contentBottom: 82,

  sectionHeader: controlSize[24],
  row: controlSize[46],
  /** Строка свёрнутого списка «сделано» (34 + разделитель) */
  doneRow: controlSize[38],
  checkbox: controlSize[18],
  checkTap: controlSize[40],
  rowAction: controlSize[36],

  /** Навигация — одна полоса из семи кнопок */
  navBottom: spacing[18],
  navHeight: controlSize[56],
  recWidth: 104,
  /** «＋» (создать вручную) справа от REC в нижней навигации */
  addWidth: controlSize[64],
  /** Зазор между сеткой разделов, REC и «＋» */
  navBarGap: spacing[8],
  recDot: controlSize[26],

  grabberWidth: controlSize[36],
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
  textTransform?: 'uppercase';
  fontVariant?: 'tabular-nums'[];
};

/** em → px */
const em = (value: number, fontSize: number) => Math.round(value * fontSize * 1000) / 1000;

const mono = (fontFamily: string, fontSize: number, spacingEm = 0, lineHeight?: number): TextPreset => ({
  fontFamily,
  fontSize,
  ...(spacingEm ? { letterSpacing: em(spacingEm, fontSize) } : null),
  ...(lineHeight ? { lineHeight } : null),
});

/** Подпись интерфейса: заглавными. Текст, который вводит человек, так не выводим */
const label = (fontFamily: string, fontSize: number, spacingEm: number, lineHeight?: number): TextPreset => ({
  ...mono(fontFamily, fontSize, spacingEm, lineHeight), textTransform: 'uppercase',
});

const mainTitle = { fontFamily: fonts.sans700, fontSize: 34, lineHeight: 40, letterSpacing: em(-0.05, 34) };
const row = { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 17 };
const secondary = { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 };
const meta = { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 };
// Отдельная константа: внутри as const массив стал бы readonly и не подошёл бы к TextStyle.
const tabular: 'tabular-nums'[] = ['tabular-nums'];

export const type = {
  // Заголовки
  profileTitle: { fontFamily: fonts.sans700, fontSize: 34, lineHeight: 38, letterSpacing: -1.7 },
  phraseTitle: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 22, letterSpacing: -0.36 },
  cardTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  leadTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 21 },
  contentTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  toolbarTitle: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 18 },
  itemTitle: { fontFamily: fonts.sans600, fontSize: 15 },

  // Текст и ввод
  bodyLarge: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 },
  bodyLargeMedium: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  bodyMedium: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.sans600, fontSize: 14 },
  secondaryMedium: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  link: { fontFamily: fonts.sans500, fontSize: 14 },
  input: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 20 },
  fieldBody: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  empty: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 18 },

  // Строки и подписи
  rowLabel: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  detail: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  detailMedium: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  detailStrong: { fontFamily: fonts.sans600, fontSize: 13 },
  detailCompact: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },
  compactLabel: { fontFamily: fonts.sans500, fontSize: 13 },
  footnote: { fontFamily: fonts.sans400, fontSize: 12 },
  suggestion: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16 },
  hint: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },

  // Кнопки и пояснения
  compactAction: { fontFamily: fonts.mono600, fontSize: 10.5, letterSpacing: 1 },
  sectionLabel: { fontFamily: fonts.mono600, fontSize: 9, letterSpacing: 0.72 },
  filterLabel: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13, letterSpacing: 0.6, textTransform: 'uppercase' },
  eyebrow: { fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.72 },
  annotation: { fontFamily: fonts.mono400, fontSize: 10, letterSpacing: 0.8 },
  dayLabel: { fontFamily: fonts.mono400, fontSize: 8.5, letterSpacing: 0.68 },
  message: { fontFamily: fonts.mono400, fontSize: 11, lineHeight: 16 },
  keyValue: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 14 },
  chip: { fontFamily: fonts.mono600, fontSize: 10, letterSpacing: 0.8 },

  // Значения и счётчики
  detailValue: { fontFamily: fonts.mono500, fontSize: 11 },
  inlineValue: { fontFamily: fonts.mono500, fontSize: 11, lineHeight: 14 },
  time: { fontFamily: fonts.mono600, fontSize: 12 },
  counter: { fontFamily: fonts.mono600, fontSize: 12, lineHeight: 16 },
  ordinal: { fontFamily: fonts.mono600, fontSize: 11, lineHeight: 19 },
  badge: { fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },
  code: { fontFamily: fonts.mono600, fontSize: 13 },
  codeLarge: { fontFamily: fonts.mono600, fontSize: 26 },

  h1: mainTitle,
  /** Название дела в неделе: в сетке и над ней */
  weekEventTitle: { fontFamily: fonts.sans600, fontSize: 8, lineHeight: 9.5, letterSpacing: -0.08 },
  /** Время и участники дела в неделе */
  weekEventMeta: { fontFamily: fonts.mono400, fontSize: 7, lineHeight: 8.5, letterSpacing: -0.14 },
  /** Название дела в дне: в сетке и над ней */
  desktopItemTitle: { fontFamily: fonts.sans500, fontSize: 12, lineHeight: 14 },
  dayEventTitle: { fontFamily: fonts.sans600, fontSize: 12, lineHeight: 14 },
  dayEventTime: { fontFamily: fonts.mono500, fontSize: 11, lineHeight: 14, fontVariant: tabular },
  dayEventNote: { fontFamily: fonts.sans400, fontSize: 10.5, lineHeight: 13 },
  dayEventWho: { fontFamily: fonts.mono400, fontSize: 9, lineHeight: 11, letterSpacing: 0.36 },
  barTitle: mainTitle,
  innerTitle: { fontFamily: fonts.sans700, fontSize: 24, lineHeight: 28, letterSpacing: em(-0.04, 24) },
  sectionTitle: label(fonts.mono600, 9.5, 0.08, 12),
  secondary,
  /** Заголовок карточки 24/28 */
  h2: { fontFamily: fonts.sans700, fontSize: 24, lineHeight: 28, letterSpacing: em(-0.04, 24) },
  /** Подпись в верхней панели «ВИШЛИСТЫ · 4 ЧЕЛОВЕКА» */
  caption: label(fonts.mono400, 10, 0.08),
  /** Подпись рядом с «Назад» «ДЕЛО · МЫ С КАРИНОЙ» */
  backLabel: label(fonts.mono400, 9.5, 0.08),
  /** Выбор группы в верхней панели */
  group: label(fonts.mono500, 11, 0.08, 14),
  /** Буква на кнопке профиля */
  avatar: mono(fonts.mono600, 15),
  /** Вкладки 32px */
  tab: label(fonts.mono400, 10, 0.04),
  tabActive: label(fonts.mono600, 10, 0.04),
  /** Переключатель вида 28px */
  view: label(fonts.mono400, 10, 0.04),
  viewActive: label(fonts.mono600, 10, 0.04),
  /** Шапка секции 22px */
  section: label(fonts.mono600, 9, 0.08),
  rowTitle: row,
  rowMeta: meta,
  /** Число/время справа в строке */
  rowValue: mono(fonts.mono600, 12, -0.02),
  /** Строка «сделано» */
  doneTitle: secondary,
  doneMeta: meta,
  /** Имя человека рядом с цветным квадратом */
  person: label(fonts.mono600, 9.5, 0.06),
  /** Кнопка в шапке секции и подписи под иконками */
  small: label(fonts.mono500, 10, 0.04, 13),
  /** Подпись поля в карточке «КОГДА» */
  fieldLabel: label(fonts.mono600, 9.5, 0.08),
  fieldValue: mono(fonts.mono500, 12),
  /** Нижняя навигация */
  nav: label(fonts.mono400, 10.5, 0.08),
  navActive: label(fonts.mono600, 10.5, 0.08),
  rec: label(fonts.mono600, 10, 0.12),
  /** Кнопки действий в окнах «СОХРАНИТЬ» */
  action: label(fonts.mono600, 11, 0.08),
} as const satisfies Record<string, TextPreset>;

/** «04» — счётчики в шапках секций */
export const pad2 = (n: number) => String(n).padStart(2, '0');
