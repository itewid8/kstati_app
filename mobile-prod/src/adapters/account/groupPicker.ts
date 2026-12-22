/** Окно выбора группы: мои группы, текущая отмечена */
import { CATEGORY_LABEL } from '@/lib/types';
import { ALL_GROUPS_NAME, PERSONAL } from '@/lib/visibility';
import type { PickerGroup } from '@/screens/account/GroupPickerSheet';
import type { Snapshot } from '../snapshot';

/** Первой строкой — «Все группы» (в хранилище это PERSONAL, lib/visibility.ts), дальше группы; групп нет — пусто */
export function groupPickerRows(s: Pick<Snapshot, 'groups' | 'currentGroupId'>): PickerGroup[] {
  if (!s.groups.length) return [];
  return [
    { id: PERSONAL, name: ALL_GROUPS_NAME, meta: '', current: s.currentGroupId === PERSONAL },
    ...s.groups.map((g) => ({
      id: g.id,
      name: g.name,
      meta: `${CATEGORY_LABEL[g.category]} · ${g.memberIds.length}`,
      current: g.id === s.currentGroupId,
    })),
  ];
}
