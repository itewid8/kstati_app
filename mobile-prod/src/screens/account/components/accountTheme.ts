/**
 * Цвета и стили текста экранов аккаунта (C-Profile, C-Settings, C-Group, C-Code), которых нет в src/ui/tokens.
 * Кандидаты в tokens: danger (деструктивные действия), ok (статус «в сети»), meterEmpty, fieldHair.
 */
import { StyleSheet } from 'react-native';
import { fonts, type as T, useTheme, type Scheme } from '@/ui';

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
  light: { danger: '#C8231A', ok: '#1F9D57', meterEmpty: '#CFCEC8', fieldHair: '#B9B8B2' },
  dark: { danger: '#FF453A', ok: '#3DBE76', meterEmpty: '#2A2A2A', fieldHair: '#2E2E2E' },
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
  /** Название строки 14/17 */
  rowLabel: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  /** Название строки с подписью */
  rowLabelTight: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  /** Значение справа «3 участника», «за 1 ч» */
  rowValue: { fontFamily: fonts.mono400, fontSize: 11, lineHeight: 14 },
  /** Второстепенное значение справа («1.0.3 (42)») */
  rowValueSmall: { fontFamily: fonts.mono400, fontSize: 11, lineHeight: 14 },
  /** Подпись под названием 10/12 */
  rowMeta: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 12 },
  /** Кнопка во всю ширину «Покинуть группу» */
  wideAction: T.action,
});
