/**
 * Данные макетов окна плана: C-EditPlan, C-EditPeriod, C-EditYear (design/mockups/*.dc.html).
 * «Командировка в Казань» — план Карины, ср 7 – пт 9 октября 2026; сегодня — пн 5 октября.
 */
import type { PlanEditorScreenProps } from '../../editors/PlanEditorScreen';
import type { PeriodPanelProps } from '../../editors/panels/PeriodPanel';

const karina = { id: 'karina', name: 'Карина', color: 'pink' } as const;

const trip: PlanEditorScreenProps = {
  caption: 'План · Мы с Кариной',
  title: 'Командировка в Казань',
  colors: ['pink'],
  color: 'pink',
  period: 'Ср 7 окт → Пт 9 окт',
  repeat: null,
  people: [karina],
  visible: 'Мы с Кариной',
  remind: 'Накануне в 20:00',
  saveDisabled: false,
  expanded: null,
};

const period = (view: 'month' | 'year'): PeriodPanelProps => ({
  edge: 'start',
  startLabel: 'Ср 7 окт · 07:00',
  endLabel: 'Пт 9 окт · 15:00',
  view,
  year: 2026,
  month: 9,
  today: '2026-10-05',
  range: { start: '2026-10-07', end: '2026-10-09', color: 'pink' },
  time: { hour: 7, minute: 0 },
  noTime: false,
});

export function editPlanFixture(): PlanEditorScreenProps {
  return {
    ...trip,
    period: 'Ср 7 окт 07:00 → Пт 9 окт 15:00',
    note: 'Переговоры с заказчиком. Отель на Баумана, 12',
    subtasks: [
      { id: 's1', title: 'Поезд в Казань', meta: 'Ср 7 окт · 07:00–09:00', done: true },
      { id: 's2', title: 'Встреча с заказчиком', meta: 'Чт 8 окт · 09:00–15:00', done: false },
      { id: 's3', title: 'Ужин с командой', meta: 'Чт 8 окт · 19:00', done: false },
      { id: 's4', title: 'Поезд домой', meta: 'Пт 9 окт · 13:00–15:00', done: false },
      { id: 's5', title: 'Сувениры маме', meta: 'Сб 10 окт · вне дат плана', done: false, outside: true },
    ],
  };
}

export function editPeriodFixture(): PlanEditorScreenProps {
  return {
    ...trip,
    expanded: 'period',
    periodPanel: period('month'),
    subtaskSummary: '05 · 1 сделано',
    notice: { label: 'Вне периода', text: '«Сувениры маме» · сб 10 окт', tone: 'warn' },
  };
}

export function editYearFixture(): PlanEditorScreenProps {
  return { ...trip, expanded: 'period', periodPanel: period('year') };
}
