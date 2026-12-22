/**
 * Данные макетов окна дела: C-EditDate, C-EditRepeat, C-EditRemind, C-EditWho (design/mockups/*.dc.html).
 * Октябрь 2026, сегодня — пн 5 октября.
 */
import type { TaskEditorScreenProps } from '../../editors/TaskEditorScreen';

const TODAY = '2026-10-05';

const sanya = { id: 'sanya', name: 'Саня', color: 'blue' } as const;
const karina = { id: 'karina', name: 'Карина', color: 'pink' } as const;

/** «Ужин у родителей» — общее дело Сани и Карины */
const dinner: TaskEditorScreenProps = {
  caption: 'Дело · Мы с Кариной',
  title: 'Ужин у родителей',
  colors: ['blue', 'pink'],
  when: 'Сб 10 окт · 19:00',
  end: null,
  repeat: null,
  people: [sanya, karina],
  visible: 'Мы с Кариной',
  remind: 'За 2 ч · Накануне в 20:00',
  note: 'Взять торт из «Север-Метрополь»',
  subtasks: null,
  notice: { label: 'Карина занята', text: 'Йога · 19:00–20:00', tone: 'red' },
  saveDisabled: false,
  expanded: null,
};

export function editDateFixture(): TaskEditorScreenProps {
  return {
    ...dinner,
    expanded: 'when',
    whenPanel: {
      view: 'month',
      year: 2026,
      month: 9,
      today: TODAY,
      selected: '2026-10-10',
      time: { hour: 19, minute: 0 },
      noTime: false,
    },
  };
}

export function editRepeatFixture(): TaskEditorScreenProps {
  return {
    caption: 'Дело · Мы с Кариной',
    title: 'Йога',
    colors: ['pink'],
    when: 'Сб 10 окт · 10:00',
    end: '11:30',
    repeat: 'Каждую неделю: сб · до 31 дек',
    people: [karina],
    visible: 'Мы с Кариной',
    remind: 'За 1 ч',
    note: 'Коврик и вода',
    expanded: 'repeat',
    repeatPanel: {
      preset: 'custom',
      every: 1,
      unit: 'week',
      weekdays: [6],
      end: 'until',
      untilLabel: '31 дек 2026',
    },
  };
}

export function editRemindFixture(): TaskEditorScreenProps {
  return {
    ...dinner,
    subtasks: undefined,
    notice: null,
    expanded: 'remind',
    remindPanel: {
      scope: 'me',
      reminders: [
        { id: 'r1', rule: 'За 2 ч до начала', when: 'сб 10 окт, 17:00' },
        { id: 'r2', rule: 'Накануне в 20:00', when: 'пт 9 окт, 20:00' },
      ],
      presets: [
        { key: 'm15', label: 'За 15 мин' },
        { key: 'm30', label: 'За 30 мин' },
        { key: 'm60', label: 'За 1 ч' },
        { key: 'd0@09:00', label: 'Утром в 9:00' },
        { key: 'd1@20:00', label: 'Накануне в 20:00', used: true },
        { key: 'd2@18:00', label: 'За 2 дня в 18:00' },
      ],
    },
  };
}

export function editWhoFixture(): TaskEditorScreenProps {
  return {
    ...dinner,
    expanded: 'who',
    whoPanel: {
      mode: 'pick',
      members: [
        { id: 'sanya', letter: 'С', name: 'Саня (вы)', meta: 'Свободен', color: 'blue', selected: true },
        { id: 'karina', letter: 'К', name: 'Карина', meta: 'Занята 19:00–20:00 · Йога', busy: true, color: 'pink', selected: true },
      ],
    },
  };
}

/** C-EditVisible: «Подарок Карине» — личное дело Сани, видно только «Друзьям» */
export function editVisibleFixture(): TaskEditorScreenProps {
  return {
    caption: 'ДЕЛО · САНЯ',
    title: 'Подарок Карине',
    colors: ['blue'],
    when: 'СБ 31 ОКТ',
    end: null,
    repeat: null,
    people: [sanya],
    visible: 'Друзья',
    remind: 'За 2 дня в 18:00',
    note: 'Серьги, которые смотрела в «Ле Монти»',
    subtasks: null,
    saveDisabled: false,
    expanded: 'visible',
    visiblePanel: {
      onlyMe: false,
      groups: [
        { id: 'g1', name: 'Мы с Кариной', mode: 'ВСЕ, КРОМЕ СКРЫТЫХ', visible: false },
        { id: 'g2', name: 'Семья', mode: 'ВСЕ, КРОМЕ СКРЫТЫХ', visible: false },
        { id: 'g3', name: 'Друзья', mode: 'ТОЛЬКО ВЫБРАННЫЕ', visible: true },
        { id: 'g4', name: 'Работа', mode: 'ТОЛЬКО ВЫБРАННЫЕ', visible: false },
      ],
    },
  };
}
