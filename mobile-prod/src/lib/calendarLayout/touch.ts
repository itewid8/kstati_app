import { dayNo, isoOf } from './days';
import { monthCellAt, type ViewFrame } from './viewGeometry';

/** Минуты в открытых сутках. Тап в последних семи минутах не уходит в завтра. */
export function slotTime(y: number, h0: number, hourPx: number): string {
  const slot = Math.max(0, Math.min(95, h0 * 4 + Math.round(4 * y / hourPx)));
  return String(Math.floor(slot / 4)).padStart(2, '0') + ':' + String(slot % 4 * 15).padStart(2, '0');
}

export function adjacentMonth(date: string, dir: number) {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + dir, 1)).toISOString().slice(0, 10);
}

/** Учитываем неполные недели с двух сторон и разную высоту строк месяца. */
export function monthDrop(date: string, x: number, y: number, frame: ViewFrame) {
  const first = dayNo(date.slice(0, 7) + '-01');
  const start = first - ((first + 3) % 7 + 7) % 7;
  const count = Math.ceil((dayNo(adjacentMonth(date, 1)) - start) / 7);
  const cell = monthCellAt(x, y, count, frame);
  return cell ? isoOf(start + cell.row * 7 + cell.col) : null;
}
