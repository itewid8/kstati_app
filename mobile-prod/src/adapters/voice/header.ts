/** Шапка голосового окна: длительность записи, волна, ярлык действия */
import type { VoiceSheetHeader } from '@/screens/voice/types';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 4200 мс → «00:04» */
export function mmss(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
}

/** Расход команды (с данными лимита — две строки через перенос): { tokens: 1840, rub: 0.37 } → «1 840 ТОК · 0,37 ₽» */
export function spendNote(spend: { tokens: number; rub: number; charged?: boolean; left?: number; limit?: number }): string {
  const tokens = String(Math.max(0, Math.round(spend.tokens))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const { charged, left, limit } = spend;
  if (
    typeof charged === 'boolean' &&
    left !== undefined &&
    limit !== undefined &&
    Number.isInteger(left) &&
    Number.isInteger(limit) &&
    left >= 0 &&
    limit > 0 &&
    left <= limit
  ) {
    return `${charged ? '1 команда' : 'Без списания'} · ${tokens} ток.\nИспользовано ${limit - left} из ${limit} · Осталось ${left}`;
  }
  const rub = spend.rub < 0.005 ? '0' : spend.rub.toFixed(2).replace('.', ',');
  return `${tokens} ток · ${rub} ₽`;
}

/** live — идёт запись (красная точка, яркая волна); иначе запись закончена и показан ярлык действия */
export function sheetHeader(levels: readonly number[], ms: number, badge?: string, live = false): VoiceSheetHeader {
  return { duration: mmss(ms), levels, ...(live ? { live } : null), ...(badge ? { badge } : null) };
}
