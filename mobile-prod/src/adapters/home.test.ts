import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Activity } from '@/lib/types';
import { CLOCK, snapshot, task } from './common/fixture';
import { colorMap } from './common/people';
import { homeData } from './home';

const home = (s: ReturnType<typeof snapshot>, today = CLOCK.today) => homeData(s, colorMap(s), today);

describe('Домой', () => {
  test('отметка не перемещает строку, у серии меняется только нужный день', () => {
    const repeat = task('en', CLOCK.today, '09:00', 'Английский', ['s'], { repeat: { every: 1, freq: 'day' } });
    const next = task('next', CLOCK.today, '10:00', 'Встреча', ['s']);
    const before = home(snapshot({ tasks: [next, repeat] }));
    const after = home(snapshot({ tasks: [next, { ...repeat, doneDates: [CLOCK.today] }] }));
    assert.deepEqual(after.today.map((h) => h.key), before.today.map((h) => h.key));
    assert.deepEqual(after.today.map((h) => h.done), [true, false]);
    assert.deepEqual(after.tomorrow.map((h) => [h.id, h.occ, h.done]), [['en', '2026-10-06', false]]);
    const skipped = home(snapshot({ tasks: [{ ...repeat, skipDates: [CLOCK.today] }] }));
    assert.equal(skipped.today.length, 0);
    assert.equal(skipped.tomorrow.length, 1);
  });

  test('граница года, длинное дело, запись без даты и выбранная группа', () => {
    const s = snapshot({ tasks: [
      task('future', '2027-01-01', '07:00', 'Встреча', ['s']),
      task('long', '2026-12-31', '21:00', 'Ночной поезд', ['k'], { endDate: '2027-01-01', endTime: '06:00' }),
      task('other', '2026-12-31', '20:00', 'Вторая группа', ['d'], { groupId: 'g2', in: ['g2'] }),
      task('none', null, null, 'Без даты', ['s']),
    ] });
    const data = home(s, '2026-12-31');
    assert.equal(data.tomorrowLabel, '1 янв');
    assert.deepEqual(data.today.map((h) => h.id), ['long']);
    assert.deepEqual(data.tomorrow.map((h) => h.time), ['до 06:00', '07:00']);
    assert.equal(data.search('вторая')[0]?.id, 'other');
    assert.equal(data.search('без даты')[0]?.id, 'none');
  });

  test('в поиске обещанное желание остаётся открытым до получения', () => {
    const w = { id: 'w', ownerId: 'k', title: 'Камера', link: '', note: '', createdAt: '', giftedBy: 's' };
    for (const receivedAt of [null, '2026-10-06T12:00:00.000Z']) {
      const hit = home(snapshot({ wishes: [{ ...w, receivedAt }] })).search('Камера')[0];
      assert.equal(hit?.done, !!receivedAt);
    }
  });

  test('поиск по названию, описанию и ссылке, точные совпадения выше, чужие закрытые записи исключены', () => {
    const s = snapshot({
      tasks: [task('t', CLOCK.today, null, 'Плёнка', ['s']), task('lost', null, null, 'Пленка', ['k'], { in: ['left'] })],
      watch: [{ id: 'f', groupId: 'g2', title: 'В кино', description: 'Клуб, плёнка', addedBy: 'd', kind: 'movie', genres: [], origin: null, year: null, createdAt: '', watchedAt: null }],
      wishes: [{ id: 'w', ownerId: 's', title: 'Камера', link: 'https://example.org/film', note: 'Нужна плёнка', createdAt: '', receivedAt: null }],
      topics: [{ id: 'p', title: 'Клуб', ownerId: 'k', groupIds: ['g1'], createdAt: '', body: 'Плёнка' }],
      ideas: ['s', 'k'].map((ownerId) => ({ id: ownerId, ownerId, topicId: null, createdAt: '', updatedAt: '', text: '# Записать\n- [x] плёнка' })),
    });
    const { search } = home(s);
    assert.deepEqual(search('  ПЛЕНКА ').map((h) => h.key), ['task:t', 's/w', 'watch:f', 'topic:p', 'idea:s']);
    assert.equal(search('film')[0]?.kind, 'wish');
    assert.equal(search('кино клуб')[0]?.kind, 'watch');
    assert.equal(search('плёнка иное').length, 0);
    assert.equal(search('  ').length, 0);
  });

  test('мои действия без группы, приватность заметок и сюрпризов, отсутствие дубликатов', () => {
    const mine: Activity = { id: '1', at: CLOCK.nowIso, scope: 'self:s', actor: 's', kind: 'idea.add', itemId: 'i' };
    const s = snapshot({
      tasks: [], groups: [], currentGroupId: null,
      ideas: [{ id: 'i', ownerId: 's', topicId: null, text: '# Мой список\n- [ ] Пункт', createdAt: '', updatedAt: '' }],
      activity: [
        { ...mine, id: '4', scope: 'u:s', actor: 'k', kind: 'wish.done', title: 'Сюрприз' },
        { ...mine, id: '3', scope: 'self:k', actor: 'k' },
        { ...mine, id: '2', scope: 'g1', groupId: 'g1', kind: 'task.delete' },
        mine, mine,
      ],
    });
    assert.deepEqual(home(s).activity.map((e) => [e.title, e.detail, e.target]), [['Вы', 'добавили заметку', 'Мой список']]);
  });
});
