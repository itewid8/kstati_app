import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { busyLabel, genitive, plural, relativeDay, upper } from './ru';

describe('genitive', () => {
  test('имена из макетов: «ОТ КАРИНЫ», «ОТ ДИМЫ», «ОТ ЛЕНЫ», «ОТ ОЛЕГА»', () => {
    assert.equal(genitive('Карина', 'f'), 'Карины');
    assert.equal(genitive('Дима', 'm'), 'Димы');
    assert.equal(genitive('Лена'), 'Лены');
    assert.equal(genitive('Олег'), 'Олега');
  });

  test('после г, к, х, ж, ш, щ, ч — «и»; на «я», «й», «ь»', () => {
    assert.equal(genitive('Ольга'), 'Ольги');
    assert.equal(genitive('Саша'), 'Саши');
    assert.equal(genitive('Саня'), 'Сани');
    assert.equal(genitive('Мария'), 'Марии');
    assert.equal(genitive('Андрей'), 'Андрея');
    assert.equal(genitive('Игорь', 'm'), 'Игоря');
    assert.equal(genitive('Любовь', 'f'), 'Любови');
  });

  test('неправильные, несклоняемые, латиница, фамилия после имени', () => {
    assert.equal(genitive('Павел'), 'Павла');
    assert.equal(genitive('Лев'), 'Льва');
    assert.equal(genitive('Ирен', 'f'), 'Ирен');
    assert.equal(genitive('Тео'), 'Тео');
    assert.equal(genitive('Anna'), 'Anna');
    assert.equal(genitive('  Карина Ким ', 'f'), 'Карины Ким');
  });
});

describe('busyLabel', () => {
  test('по полу', () => {
    assert.equal(busyLabel({ name: 'Карина', gender: 'f' }), 'Карина занята');
    assert.equal(busyLabel({ name: 'Саня', gender: 'm' }), 'Саня занят');
    assert.equal(busyLabel({ name: 'Тео' }), 'Тео занят(а)');
  });
});

describe('relativeDay', () => {
  const today = '2026-10-05';
  test('подписи C-Ideas', () => {
    assert.equal(relativeDay('2026-10-05', today), 'Сегодня');
    assert.equal(relativeDay('2026-10-04', today), 'Вчера');
    assert.equal(relativeDay('2026-10-03', today), '2 дня назад');
    assert.equal(relativeDay('2026-10-02', today), '3 дня назад');
    assert.equal(relativeDay('2026-09-30', today), '5 дней назад');
    assert.equal(relativeDay('2026-09-28', today), 'Неделю назад');
  });

  test('давно и в будущем — дата', () => {
    assert.equal(relativeDay('2026-09-14', today), '14 сен');
    assert.equal(relativeDay('2026-10-07', today), '7 окт');
    assert.equal(relativeDay('2025-12-31', today), '31 дек');
  });
});

describe('upper, plural', () => {
  test('ё и падежи числа', () => {
    assert.equal(upper('Ёлка у Лёши'), 'ЁЛКА У ЛЁШИ');
    assert.equal(plural(1, 'ДЕЛО', 'ДЕЛА', 'ДЕЛ'), 'ДЕЛО');
    assert.equal(plural(3, 'ДЕЛО', 'ДЕЛА', 'ДЕЛ'), 'ДЕЛА');
    assert.equal(plural(16, 'ДЕЛО', 'ДЕЛА', 'ДЕЛ'), 'ДЕЛ');
    assert.equal(plural(21, 'ДЕЛО', 'ДЕЛА', 'ДЕЛ'), 'ДЕЛО');
  });
});
