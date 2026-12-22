import type { GroupCategory } from '@/lib/types';

/** Подписи категорий в сетке из пяти — короче, чем CATEGORY_LABEL */
export const CATEGORY_SHORT: Record<GroupCategory, string> = {
  couple: 'Пара',
  family: 'Семья',
  parents: 'Родит.',
  friends: 'Друзья',
  other: 'Другое',
};
