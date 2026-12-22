import type { SpendData } from '@/lib/api';
import { voiceDay } from '@/lib/dates';

const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const fullMonths = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const dayLabel = (d: string) => Number(d.slice(8)) + ' ' + months[Number(d.slice(5, 7)) - 1];
const fullLabel = (d: string) => Number(d.slice(8)) + ' ' + fullMonths[Number(d.slice(5, 7)) - 1];
const sources = { text: 'Текст', device: 'Распознавание на телефоне', voice: 'Голос' };
const outcomes: Record<string, string> = { unknown: 'Не распознано', notFound: 'Запись не найдена', unknownPerson: 'Человек не найден' };
const methods: Record<string, string> = {
  rules: 'По правилам',
  compact: 'Короткий запрос',
  full: 'Полный запрос',
  fallback: 'Короткий и полный',
  none: 'Без разбора',
};
const pick = (map: Record<string, string>, key: string | undefined) =>
  key && Object.prototype.hasOwnProperty.call(map, key) ? (map[key] ?? '') : '';

/** В старых версиях API не сохраняли факт списания. Нельзя выводить его из цены или количества токенов. */
export function usageView(data: SpendData, today: string, quota: { used: number } | null) {
  const days = data.days.map((d) => ({
    date: d.day,
    label: dayLabel(d.day),
    weekday: weekdays[new Date(d.day).getUTCDay()],
    charged: d.day === today && quota ? quota.used : (d.charged ?? (d.n === 0 ? 0 : null)),
    missed: d.missed ?? (d.n === 0 ? 0 : null),
  }));
  const visible = new Set(days.map((d) => d.date));
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const entries = data.recent.flatMap((item, i) => {
    const ms = Date.parse(item.ts);
    if (!Number.isFinite(ms)) return [];
    const date = voiceDay(ms);
    if (!visible.has(date)) return [];
    const outcome = pick(outcomes, item.result);
    return [
      {
        key: item.id || item.ts + '-' + i,
        date,
        label: (date === today ? 'Сегодня · ' : date === yesterday ? 'Вчера · ' : '') + fullLabel(date),
        time: new Date(ms + 3 * 3600000).toISOString().slice(11, 16),
        title: item.text || 'Речь не распознана',
        tokens: item.tokens,
        calls: item.calls,
        method: pick(methods, item.path) || 'Нет данных',
        charged: item.charged ?? (outcome ? false : null),
        meta: item.result === 'queryPlans' && item.charged === true && item.src === 'voice'
          ? 'Приложение поняло запрос и показало расписание. Просмотр по голосовой команде входит в лимит.'
          : [sources[item.src], outcome, item.calls > 1 ? 'Повторный разбор' : ''].filter(Boolean).join(' · '),
      },
    ];
  });
  return { days, entries };
}
