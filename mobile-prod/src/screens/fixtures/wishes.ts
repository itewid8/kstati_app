/**
 * Данные макета C-Wishes (design/mockups/C-Wishes.dc.html) — для стенда сверки и превью.
 * Светлый макет: обе секции открыты; тёмный: «Подарено» свёрнуто.
 */
import type { Scheme } from '@/ui';
import type { GiftedRow, WishPerson, WishRow, WishesScreenProps } from '../WishesScreen';

export const wishPeople: WishPerson[] = [
  { id: 'me', label: 'Я', color: 'blue' },
  { id: 'karina', label: 'Карина', color: 'pink' },
  { id: 'dima', label: 'Дима', color: 'green' },
  { id: 'lena', label: 'Лена', color: 'yellow' },
];

export const wishRows: WishRow[] = [
  {
    id: 'w1',
    title: 'Наушники с шумоподавлением',
    note: 'Sony WH-1000XM5',
    link: 'https://www.ozon.ru/product/sony-wh-1000xm5',
    links: ['https://www.ozon.ru/product/sony-wh-1000xm5'],
    own: true,
    action: 'Уже у меня',
    ownerColor: 'blue',
  },
  { id: 'w2', title: 'Шерстяной плед', note: 'серый, 140×200', action: 'Уже у меня', link: null, links: [], own: true, ownerColor: 'blue' },
  {
    id: 'w3',
    title: 'Ручная кофемолка',
    note: 'Timemore C2',
    link: 'https://www.ozon.ru/product/timemore-c2',
    links: ['https://www.ozon.ru/product/timemore-c2'],
    own: true,
    action: 'Уже у меня',
    ownerColor: 'blue',
  },
  { id: 'w4', title: 'Билеты на «Щелкунчика»', note: 'декабрь · на двоих', action: 'Уже у меня', link: null, links: [], own: true, ownerColor: 'blue' },
];

export const giftedRows: GiftedRow[] = [
  { id: 'g1', title: 'Кроссовки для бега', own: true, action: 'Вернуть', from: 'От Карины' },
  { id: 'g2', title: 'Набор для пуэра', own: true, action: 'Вернуть', from: 'От Димы' },
  { id: 'g3', title: '«Мастер и Маргарита»', own: true, action: 'Вернуть', from: 'От Лены' },
];

export function wishesFixture(scheme: Scheme): WishesScreenProps {
  return {
    caption: 'Вишлисты · 4 человека',
    me: { letter: 'С', color: 'blue' },
    people: wishPeople,
    selectedPersonId: 'me',
    wishes: wishRows,
    gifted: giftedRows,
    wishesOpen: true,
    giftedOpen: scheme === 'light',
  };
}
