/**
 * Данные макетов C-QuickTask, C-QuickWish, C-QuickWatch, C-QuickIdea (design/mockups/C-Quick*.dc.html):
 * фон (упрощённый список), какая строка поднята и окно быстрых действий. Обе темы показывают одно и то же.
 * Цвета: s = blue (Саня), k = pink (Карина), sk — общее. Фон и поднятая строка — ./Backdrop.tsx (только данные здесь:
 * их читают тесты адаптеров).
 */
import type { PersonColor } from '@/lib/types';
import type { QuickSheetData } from '../../quick/types';
import type { BackdropRow, QuickBackdropProps } from './Backdrop';

const S: PersonColor[] = ['blue'];
const K: PersonColor[] = ['pink'];
const SK: PersonColor[] = ['blue', 'pink'];

const rows = (list: ReadonlyArray<readonly [string, string, PersonColor[]]>): BackdropRow[] =>
  list.map(([title, time, colors]) => ({ title, time, colors }));

export type QuickFixture = { backdrop: QuickBackdropProps; lift: number; sheet: QuickSheetData };

export const quickTaskFixture: QuickFixture = {
  backdrop: {
    title: 'Дела',
    head: 'Сегодня',
    count: 'Пн 05',
    rows: rows([
      ['Стоматолог', '09:30', S],
      ['Забрать посылку', '—', K],
      ['Йога', '19:00', K],
      ['Подарок Лене', '—', S],
      ['Сериал', '21:00', SK],
      ['Оплатить коммуналку', '—', S],
    ]),
  },
  lift: 2,
  sheet: {
    card: { title: 'Йога', tag: 'Каждую неделю', meta: 'Пн 05 окт · 19:00–20:00 · Карина', colors: K },
    tiles: [
      { key: 'done', label: 'Готово', primary: true },
      { key: 'edit', label: 'Изменить' },
      { key: 'plan', label: 'В план' },
      { key: 'copy', label: 'Скопировать' },
    ],
    section: {
      label: 'Перенести',
      segments: [
        { key: 'tomorrow', label: 'Завтра' },
        { key: 'hour', label: '+1 Час' },
        { key: 'weekend', label: 'Выходные' },
        { key: 'date', label: 'Дата…' },
      ],
    },
    deletable: true,
  },
};

export const quickWishFixture: QuickFixture = {
  backdrop: {
    title: 'Хочу',
    head: 'КАРИНА ХОЧЕТ',
    count: '06',
    rows: rows([
      ['Кофемолка', '—', K],
      ['Наушники Sony WH-1000XM5', '—', K],
      ['Книга «Тень ветра»', '—', K],
      ['Плед', '—', K],
      ['Билеты в театр', '—', K],
      ['Свеча с инжиром', '—', K],
    ]),
  },
  lift: 1,
  sheet: {
    card: { title: 'Наушники Sony WH-1000XM5', tag: 'ozon.ru', meta: 'Карина · добавлено 28 сен', colors: K },
    tiles: [
      { key: 'gift', label: 'Я подарю', primary: true },
      { key: 'link', label: 'Ссылка' },
      { key: 'toTask', label: 'В дела' },
    ],
    deletable: false,
  },
};

export const quickWatchFixture: QuickFixture = {
  backdrop: {
    title: 'Смотреть',
    head: 'Смотреть',
    count: '05',
    rows: rows([
      ['Разделение', 'S2', SK],
      ['Дюна: Часть вторая', '—', S],
      ['Медведь', 'S3', SK],
      ['Аноры', '—', K],
      ['Тед Лассо', 'S1', SK],
      ['Бруталист', '—', S],
    ]),
  },
  lift: 0,
  sheet: {
    card: { title: 'Разделение', tag: 'СЕРИАЛ · S2', meta: 'САНЯ, КАРИНА · ТРИЛЛЕР', colors: SK },
    tiles: [
      { key: 'watched', label: 'Посмотрели', primary: true },
      { key: 'edit', label: 'Изменить' },
      { key: 'toTask', label: 'В дела' },
    ],
    deletable: true,
  },
};

export const quickIdeaFixture: QuickFixture = {
  backdrop: {
    title: 'Заметки',
    head: 'Ремонт',
    count: '04',
    rows: rows([
      ['Покрасить стены в спальне', '—', S],
      ['Полки над столом', '—', K],
      ['Новый смеситель', '—', S],
      ['Шторы блэкаут', '—', K],
      ['Лампа для чтения', '—', S],
      ['Ковёр в коридор', '—', K],
    ]),
  },
  lift: 1,
  sheet: {
    card: { title: 'Полки над столом', tag: 'Ремонт', meta: 'КАРИНА · 12 ОКТ', colors: K },
    tiles: [
      { key: 'edit', label: 'Изменить' },
      { key: 'toTask', label: 'В дела', primary: true },
      { key: 'copy', label: 'Скопировать' },
    ],
    section: {
      label: 'В папку',
      segments: [
        { key: 't-vacation', label: 'Отпуск' },
        { key: 't-gifts', label: 'Подарки' },
        { key: 't-books', label: 'Книги' },
        { key: 'inbox', label: 'Без папки' },
      ],
      dropdown: { current: 'Ремонт' },
    },
    deletable: true,
  },
};

/** C-TaskView: чужое дело у участника без прав админа — то же окно, только ГОТОВО / НАПОМНИТЬ / СКОПИРОВАТЬ и ЗАКРЫТЬ */
export const quickTaskViewFixture: QuickFixture = {
  ...quickTaskFixture,
  sheet: {
    card: quickTaskFixture.sheet.card,
    tiles: [
      { key: 'done', label: 'Готово', primary: true },
      { key: 'remind', label: 'Напомнить' },
      { key: 'copy', label: 'Скопировать' },
    ],
    deletable: false,
  },
};
