import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Group, User, Wish } from '@/lib/types';
import { wishesFixture } from '@/screens/fixtures/wishes';
import { DIMA, KARINA, LENA, SANYA, snapshot } from '../common/fixture';
import { colorMap } from '../common/people';
import { ALL_PEOPLE, addWishLink, editWishNote, removeWishLink, isOpenWish, linkDomain, parseWishKey, pinSections, safeLink, wishLinks, wishKey, wishesProps } from './wishes';

describe('Порядок строк в «Хочу» и «Смотреть»', () => {
  const pin = { top: ['a', 'b', 'c'], bottom: ['d', 'e'] };
  const row = (id: string) => ({ id });
  const layout = (top: string[], bottom: string[]) => pinSections(top.map(row), bottom.map(row), pin, row, row);

  test('одновременная отметка и возврат из истории сохраняют места, обновляя обе галочки', () => {
    assert.deepEqual(layout(['d', 'c', 'a'], ['b', 'e']), {
      top: [row('a'), { id: 'b', checked: true }, row('c')],
      bottom: [{ id: 'd', checked: false }, row('e')],
    });
    assert.deepEqual(layout(pin.top, pin.bottom), { top: pin.top.map(row), bottom: pin.bottom.map(row) });
  });

  test('удалённые и отфильтрованные записи не возвращаются, новые не дублируются', () => {
    assert.deepEqual(layout(['a', 'new', 'c'], ['e']), { top: ['a', 'new', 'c'].map(row), bottom: [row('e')] });
    assert.deepEqual(layout([], []), { top: [], bottom: [] });
  });
});

/** Люди макета C-Wishes: Я, Карина, Дима, Лена (цвета — синий, розовый, зелёный, жёлтый) */
const US: Group = { id: 'g1', name: 'Мы с Кариной', category: 'couple', inviteCode: 'KST123', memberIds: ['s', 'k'], ownerId: 's', adminIds: [] };
const FRIENDS: Group = { id: 'g2', name: 'Друзья', category: 'friends', inviteCode: 'FRN456', memberIds: ['d', 's', 'l'], ownerId: 'd', adminIds: [] };
const USERS: User[] = [SANYA, KARINA, { ...DIMA, color: 'green' }, { ...LENA, color: 'yellow' }];

const wish = (id: string, ownerId: string, title: string, extra: Partial<Wish> = {}): Wish => ({
  id,
  ownerId,
  title,
  note: '',
  link: '',
  receivedAt: null,
  createdAt: '2026-09-01T09:00:00.000Z',
  ...extra,
});

const WISHES: Wish[] = [
  wish('w1', 's', 'Наушники с шумоподавлением', { note: 'Sony WH-1000XM5', link: 'https://www.ozon.ru/product/sony-wh-1000xm5' }),
  wish('w2', 's', 'Шерстяной плед', { note: 'серый, 140×200' }),
  wish('w3', 's', 'Ручная кофемолка', { note: 'Timemore C2', link: 'https://www.ozon.ru/product/timemore-c2' }),
  wish('w4', 's', 'Билеты на «Щелкунчика»', { note: 'декабрь · на двоих' }),
  wish('g1', 's', 'Кроссовки для бега', { receivedAt: '2026-10-03T10:00:00.000Z', giftedBy: 'k', giftedAt: '2026-09-30T10:00:00.000Z' }),
  wish('g2', 's', 'Набор для пуэра', { receivedAt: '2026-10-02T10:00:00.000Z', giftedBy: 'd', giftedAt: '2026-09-29T10:00:00.000Z' }),
  wish('g3', 's', '«Мастер и Маргарита»', { receivedAt: '2026-10-01T10:00:00.000Z', giftedBy: 'l', giftedAt: '2026-09-28T10:00:00.000Z' }),
  wish('k1', 'k', 'Серьги', {}),
];

const s = snapshot({ users: USERS, groups: [US, FRIENDS], wishes: WISHES });
const colors = colorMap(s);

describe('wishesProps (C-Wishes)', () => {
  test('совпадает с макетом (светлая тема), кроме id строк', () => {
    const fx = wishesFixture('light');
    const got = wishesProps(s, colors, { personId: null, collapsed: [] });
    assert.equal(got.caption, fx.caption);
    assert.deepEqual(got.me, fx.me);
    assert.deepEqual(got.people.map((p) => [p.label, p.color]), fx.people.map((p) => [p.label, p.color]));
    assert.equal(got.selectedPersonId, 's');
    assert.deepEqual(got.wishes.map(({ id: _, ...w }) => w), fx.wishes.map(({ id: _, ...w }) => w));
    assert.deepEqual(got.gifted.map(({ id: _, ...w }) => w), fx.gifted.map(({ id: _, ...w }) => w));
    assert.equal(got.wishesOpen, fx.wishesOpen);
    assert.equal(got.giftedOpen, fx.giftedOpen);
  });

  test('свёрнутые разделы — из collapsedSections', () => {
    const got = wishesProps(s, colors, { personId: null, collapsed: ['wishes.gifted'] });
    assert.equal(got.giftedOpen, wishesFixture('dark').giftedOpen);
    assert.equal(got.wishesOpen, true);
  });

  test('сюрприз: своя хотелка, подаренная Кариной, остаётся в «Хочу», пока я не отметил получение', () => {
    // Так не приходит с сервера, но и локально (подарок «вслепую») владелец ничего не должен увидеть
    const hidden = snapshot({ users: USERS, groups: [US, FRIENDS], wishes: [wish('x', 's', 'Плед', { giftedBy: 'k', giftedAt: '2026-10-04T10:00:00.000Z' })] });
    const before = wishesProps(hidden, colors, { personId: null, collapsed: [] });
    assert.deepEqual(before.wishes.map((w) => [w.title, w.note]), [['Плед', '']]);
    assert.deepEqual(before.gifted, []);
    // Отметил «получил» — сервер прислал от кого
    const got = snapshot({ users: USERS, groups: [US, FRIENDS], wishes: [wish('x', 's', 'Плед', { receivedAt: '2026-10-05T10:00:00.000Z', giftedBy: 'k' })] });
    assert.deepEqual(wishesProps(got, colors, { personId: null, collapsed: [] }).gifted.map((w) => w.from), ['От Карины']);
    // Получил без дарителя
    const self = snapshot({ users: USERS, groups: [US, FRIENDS], wishes: [wish('x', 's', 'Плед', { receivedAt: '2026-10-05T10:00:00.000Z' })] });
    assert.deepEqual(wishesProps(self, colors, { personId: null, collapsed: [] }).gifted.map((w) => w.from), ['Получено']);
  });

  test('обещания видны участникам в списке, в истории только полученное', () => {
    const list = [
      wish('a', 'k', 'Серьги'),
      wish('b', 'k', 'Книга', { giftedBy: 's', giftedAt: '2026-10-04T10:00:00.000Z' }),
      wish('c', 'k', 'Шарф', { giftedBy: 'd', giftedAt: '2026-10-03T10:00:00.000Z' }),
      wish('d', 'k', 'Кружка', { receivedAt: '2026-10-02T10:00:00.000Z' }),
    ];
    const got = wishesProps(snapshot({ users: USERS, groups: [US, FRIENDS], wishes: list }), colors, { personId: 'k', collapsed: [] });
    assert.equal(got.selectedPersonId, 'k');
    assert.deepEqual(got.wishes.map((w) => [w.id, w.ownerColor, w.note, w.own]), [
      ['k/a', 'pink', '', false],
      ['k/b', 'pink', 'Подарю я', false],
      ['k/c', 'pink', 'Подарит Дима', false],
    ]);
    assert.deepEqual(got.gifted.map((w) => [w.id, w.from]), [['k/d', 'Получено']]);
  });

  test('ссылки в строке считаются без повторов и скрыты из описания', () => {
    const item = wish('a', 's', 'Книга', { link: 'https://example.org/1', note: 'Издание https://example.org/2 https://example.org/1' });
    const got = wishesProps({ ...s, wishes: [item] }, colors, { personId: null, collapsed: [] });
    assert.equal(got.wishes[0]?.note, 'Издание');
    assert.deepEqual(got.wishes[0]?.links, ['https://example.org/1', 'https://example.org/2']);
  });

  test('ВСЕ: хотелки всех людей по порядку вкладок; неизвестный человек — снова я', () => {
    const all = wishesProps(s, colors, { personId: ALL_PEOPLE, collapsed: [] });
    assert.equal(all.selectedPersonId, ALL_PEOPLE);
    assert.deepEqual(all.wishes.map((w) => w.id), ['s/w1', 's/w2', 's/w3', 's/w4', 'k/k1']);
    assert.equal(wishesProps(s, colors, { personId: 'nobody', collapsed: [] }).selectedPersonId, 's');
  });

  test('ключ строки — владелец/id', () => {
    assert.equal(wishKey({ ownerId: 'k', id: 'w1' }), 'k/w1');
    assert.deepEqual(parseWishKey('k/w1'), { ownerId: 'k', id: 'w1' });
    assert.equal(parseWishKey('broken'), null);
  });

  test('isOpenWish: до получения независимо от обещания и владельца', () => {
    assert.equal(isOpenWish({ ownerId: 's', receivedAt: null, giftedBy: 'k' }, 's'), true);
    assert.equal(isOpenWish({ ownerId: 'k', receivedAt: null, giftedBy: 's' }, 's'), true);
    assert.equal(isOpenWish({ ownerId: 'k', receivedAt: '2026-10-01T00:00:00.000Z' }, 's'), false);
  });
});

describe('ссылки хотелок (F13)', () => {
  test('открываются только http и https; без схемы — как https', () => {
    assert.equal(safeLink(' https://ozon.ru/x '), 'https://ozon.ru/x');
    assert.equal(safeLink('HTTP://ozon.ru'), 'HTTP://ozon.ru');
    assert.equal(safeLink('ozon.ru/product/1'), 'https://ozon.ru/product/1');
    for (const bad of ['https://user:pass@host.ru', 'https://foo\\bar', 'javascript:alert(1)', 'tel:+79990000000', 'intent://scan#Intent;end', 'file:///etc/passwd', 'kstatiapp://record', 'sms:1', 'https://', 'просто текст', '', 'https://a.ru/\nx', 'data:text/html,1']) {
      assert.equal(safeLink(bad), null, bad);
    }
  });

  test('превью в описании сохраняют регистр, убирают повторы и пунктуацию', () => {
    assert.deepEqual(wishLinks('shop.ru/X', 'https://shop.ru/X и https://shop.ru/Y. https://a@b.ru'), ['https://shop.ru/X', 'https://shop.ru/Y']);
  });

  test('домен без схемы, варианты товара, повторы и опасные адреса из описания', () => {
    const note = 'Ещё (shop.ru/item?v=1), https://shop.ru/item?v=1 или «shop.ru/item?v=2».';
    assert.deepEqual(wishLinks('', note), ['https://shop.ru/item?v=1', 'https://shop.ru/item?v=2']);
    assert.deepEqual(wishLinks('', 'name@shop.ru javascript:shop.ru/a ftp://shop.ru/p https://user@shop.ru/b'), []);
    assert.deepEqual(wishLinks('', 'shop.ru/a shop.ru/b shop.ru/c shop.ru/d'), ['https://shop.ru/a', 'https://shop.ru/b', 'https://shop.ru/c']);
  });

  test('зеркало первой ссылки следует за описанием, удаление убирает все повторы и сохраняет отдельный адрес', () => {
    const note = 'Вариант shop.ru/a и shop.ru/b\nshop.ru/a';
    const first = editWishNote({ link: '', note: '' }, note);
    assert.equal(first.link, 'https://shop.ru/a');
    assert.ok('error' in addWishLink(first, 'https://shop.ru/a'));
    const next = removeWishLink(first, first.link);
    assert.deepEqual(next, { link: 'https://shop.ru/b', note: 'Вариант и shop.ru/b' });
    assert.deepEqual(editWishNote(next, 'Текст'), { link: '', note: 'Текст' });
    const older = { note, link: 'https://old.ru/a' };
    assert.equal(editWishNote(older, 'shop.ru/c').link, older.link);
    assert.deepEqual(removeWishLink(older, older.link), first);
    assert.ok('error' in addWishLink(first, 'shop.ru/a shop.ru/c'));
  });

  test('чужая хотелка со ссылкой не по http(s) — без кнопки ссылки и без домена', () => {
    const got = wishesProps(
      snapshot({ users: USERS, groups: [US, FRIENDS], wishes: [wish('x', 'k', 'Звонок', { note: 'срочно', link: 'tel:+79990000000' })] }),
      colors,
      { personId: 'k', collapsed: [] },
    );
    assert.deepEqual(got.wishes.map((w) => [w.link, w.note]), [[null, 'срочно']]);
  });

  test('домен для подписи', () => {
    assert.equal(linkDomain('https://www.ozon.ru/product/1'), 'ozon.ru');
    assert.equal(linkDomain('https://user@market.yandex.ru:443/x'), 'market.yandex.ru');
  });
});
