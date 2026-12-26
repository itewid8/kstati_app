/** Режим выбора на экранах списков: вход удержанием строки, «Выделить всё» и «Отмена» в шапке, действия внизу */
import type { ID } from '@/lib/types';
import type { SelectAction } from '@/ui';

export type SelectionProps = {
  /** Выбранные id; null/нет — выбора нет, [] — режим выбора без выбранных */
  selected?: readonly ID[] | null;
  /** Что можно выбрать (свои записи); нет — всё */
  pickable?: readonly ID[];
  /** Выбрано всё доступное — кнопка шапки снимает выделение */
  allSelected?: boolean;
  onToggleSelect?: (id: ID) => void;
  onSelectMany?: (ids: readonly ID[]) => void;
  /** Выбрать всё или, если всё выбрано, очистить (режим остаётся) */
  onSelectAll?: () => void;
  onCancelSelect?: () => void;
  onDeleteSelected?: () => void;
  /** Действия панели выбора — свои у каждого типа (контейнер считает, к скольким применится) */
  selectActions?: readonly SelectAction[];
};

type HeaderAction = { label: string; onPress: () => void; accessibilityLabel?: string };

/** Кнопки шапки (SectionBox, SteadySection) в режиме выбора; вне режима кнопок нет */
export function selectionHeader(p: SelectionProps): { action?: HeaderAction; secondaryAction?: HeaderAction } {
  if (!p.selected) return {};
  return {
    action: p.onSelectAll ? { label: p.allSelected ? 'Снять выделение' : 'Выделить всё', onPress: p.onSelectAll } : undefined,
    secondaryAction: p.onCancelSelect ? { label: 'Отмена', accessibilityLabel: 'Отменить выбор', onPress: p.onCancelSelect } : undefined,
  };
}
