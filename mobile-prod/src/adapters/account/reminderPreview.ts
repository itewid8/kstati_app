import { shortDate, toHHMM, toISODate } from '@/lib/dates';
import { eventStart, moment, specLabel } from '@/lib/remind';
import type { ReminderSpec } from '@/lib/types';
import type { ReminderKind } from '@/screens/account/RemindersScreen';

// Время в примере не зависит от текущего дня и не попадает в планировщик.
const DATE = '2026-12-23';
const TIME = '18:30';
export const reminderName = (spec: ReminderSpec) =>
  specLabel(spec).replace(/ до начала$/, '').replace('В день события', 'В день дела').replace('За 2 недели', 'За 14 дней');

export function reminderStamp(kind: ReminderKind, spec: ReminderSpec): string {
  const date = moment(spec, DATE, kind === 'timed' ? TIME : null);
  if (!date) return '—';
  if (kind === 'timed' && date > eventStart(DATE, TIME)) return 'После начала';
  return shortDate(toISODate(date)).slice(3) + ' · ' + toHHMM(date);
}
