/**
 * Цвета и стили текста экранов аккаунта (C-Profile, C-Settings, C-Group, C-Code), которых нет в src/ui/tokens.
 * Кандидаты в tokens: danger (деструктивные действия), ok (статус «в сети»), meterEmpty, fieldHair.
 */
import { StyleSheet } from 'react-native';
import { fonts, useTheme, type Scheme } from '@/ui';

export type AccountPalette = {
  /** «Удалить аккаунт», «Покинуть группу» — глубже, чем red (запись/«сегодня») */
  danger: string;
  /** Зелёная точка «СЕРВЕР» */
  ok: string;
  /** Пустые деления счётчика «ЛИМИТ ГОЛОСОВЫХ КОМАНД НА СЕГОДНЯ» */
  meterEmpty: string;
  /** Рамка неактивной кнопки «ОТПРАВИТЬ ЕЩЁ РАЗ» */
  fieldHair: string;
};

const PALETTES: Record<Scheme, AccountPalette> = {
  light: { danger: '#C8231A', ok: '#1F9D57', meterEmpty: '#E2E1DB', fieldHair: '#B9B8B2' },
  dark: { danger: '#FF453A', ok: '#3DBE76', meterEmpty: '#222222', fieldHair: '#2E2E2E' },
};

export function useAccountPalette(): AccountPalette {
  return PALETTES[useTheme().scheme];
}

/** Знак «Кстати» в плитке — цвета иконки приложения, от темы не зависят */
export const BRAND = { tile: '#1E1E1E', bar: '#E6E6E6', accent: '#D13438' } as const;

/**
 * Ширина колонки сетки из n равных («grid-template-columns: repeat(n, 1fr)»).
 * У flex:1 рамка или отступ ячейки прибавляются к базе и делают колонки неравными — проценты нет.
 */
export const gridColumn = (n: number): `${number}%` => `${100 / n}%`;

export const accountText = StyleSheet.create({
  /** Название строки 14/20 */
  rowLabel: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  /** Название строки с подписью 14/18 */
  rowLabelTight: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  /** Значение справа «САНЯ», «ПАРА · 2» */
  rowValue: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  /** Второстепенное значение справа («1.0.3 (42)») */
  rowValueSmall: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  /** Подпись под названием 13/16 */
  rowMeta: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16 },
  /** Варианты в сетке выбора («Система») */
  option: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  optionActive: { fontFamily: fonts.sans600, fontSize: 13, lineHeight: 18 },
  /** Кнопка во всю ширину «Покинуть группу» */
  wideAction: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
});
