import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RecognizedField } from '@/screens/voice/VoiceCreateSheet';
import { voiceCreateFixture } from '@/screens/fixtures/voice';
import { snapshot, task } from '../common/fixture';
import { createFields } from './create';
import { remindText } from './labels';

/** Люди без id (у фикстуры свои) */
const shape = (fields: readonly RecognizedField[]) =>
  fields.map((f) => (f.kind === 'people' ? { ...f, people: f.people.map((p) => [p.name, p.color]) } : f));

describe('createFields — C-Voice «В субботу в семь ужин у родителей»', () => {
  test('поля дела как в макете; «ЗА 2 Ч» — действующие напоминания по умолчанию', () => {
    const s = snapshot({ reminders: { enabled: true, timed: ['m120'], allDay: ['d1@20:00'] } });
    const fields = createFields(
      { key: '1', type: 'task', data: { title: 'Ужин у родителей', date: '2026-10-10', time: '19:00', people: ['s', 'k'] } },
      s,
    );
    assert.deepEqual(shape(fields), shape(voiceCreateFixture.fields));
  });

  test('повтор, план, свои напоминания; без людей — я', () => {
    const s = snapshot({ tasks: [task('trip', '2026-10-07', null, 'Командировка', ['k'], { groupId: 'g2' }), task('k1', '2026-10-07', null, 'Шаг', ['k'], { groupId: 'g2', parentId: 'trip' })] });
    const fields = createFields(
      {
        key: '1',
        type: 'task',
        data: { title: 'Йога', date: '2026-10-10', time: null, repeat: { freq: 'week', every: 1 }, parentId: 'trip', mine: ['d1@20:00', 'm30'] },
      },
      s,
    );
    assert.deepEqual(
      fields.map((f) => [f.label, f.kind === 'people' ? f.people.map((p) => p.name).join(',') : f.value]),
      [
        ['Тип', 'Дело'],
        ['Что', 'Йога'],
        ['Когда', 'Сб 10 окт'],
        ['Повтор', 'Каждую неделю'],
        ['Кто', 'Саня'],
        ['План', 'Командировка'],
        ['Группа', 'Друзья'],
        // «за 30 минут» у дела без времени не срабатывает
        ['Напомнить', 'Накануне 20:00'],
      ],
    );
  });

  test('хотелка, «Смотреть», идея — только свои поля', () => {
    const s = snapshot({ topics: [{ id: 't1', ownerId: 's', title: 'Отпуск', groupIds: [], createdAt: '2026-09-01T00:00:00.000Z' }] });
    const label = (fields: RecognizedField[]) => fields.map((f) => [f.label, f.kind === 'people' ? '' : f.value]);
    assert.deepEqual(label(createFields({ key: '1', type: 'wish', data: { title: 'Кеды', note: '', link: 'https://www.ozon.ru/x' } }, s)), [
      ['Тип', 'Хочу'],
      ['Что', 'Кеды'],
      ['Ссылка', 'ozon.ru'],
    ]);
    assert.deepEqual(
      label(createFields({ key: '1', type: 'watch', data: { title: 'Дюна', kind: 'movie', genres: [], origin: null, year: 2021 } }, s)),
      [
        ['Тип', 'Смотреть'],
        ['Что', 'Дюна'],
        ['Вид', 'фильм · 2021'],
        ['Группа', 'Мы с Кариной'],
      ],
    );
    assert.deepEqual(label(createFields({ key: '1', type: 'idea', data: { title: 'Байкал', topicId: 't1', newTopic: null } }, s)), [
      ['Тип', 'Заметка'],
      ['Что', 'Байкал'],
      ['Папка', 'Отпуск'],
    ]);
    // Список голосом: новый — пункты, правка — что поменялось
    assert.deepEqual(label(createFields({ key: '1', type: 'topic', data: { title: 'Список продуктов', body: '- [ ] Молоко\n- [x] Хлеб' } }, s)), [
      ['Тип', 'Папка'],
      ['Что', 'Список продуктов'],
      ['Список', 'Молоко, Хлеб'],
    ]);
    assert.deepEqual(
      label(createFields({ key: '1', type: 'topic', id: 't1', data: { title: 'Отпуск', body: '- [ ] Сыр', changes: ['+ Сыр', '− Хлеб'] } }, s)).at(-1),
      ['Изменения', '+ Сыр · − Хлеб'],
    );
  });
});

describe('remindText', () => {
  test('коротко и по порядку срабатывания', () => {
    assert.equal(remindText(['m60', 'd1@20:00'], '19:00'), 'Накануне 20:00 · За 1 ч');
    assert.equal(remindText(['m90', 'm0'], '10:00'), 'За 1 ч 30 мин · В начале');
    assert.equal(remindText(['d2@18:00'], null), 'За 2 дня 18:00');
    assert.equal(remindText([], '10:00'), 'Нет');
  });
});
