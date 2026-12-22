import type { PersonColor } from '@/lib/types';
import type { NavTab } from '@/ui';

export type HomeKind = 'task' | 'wish' | 'watch' | 'note';
export type HomeHit = {
  key: string; kind: HomeKind; id: string; occ?: string; title: string; sub?: string;
  time?: string; done?: boolean; color?: PersonColor;
  /** Поиск: совпадение не только в названии, sub содержит фрагмент текста */
  inText?: boolean;
};
export type HomeEvent = {
  id: string; title: string; detail: string; target?: string;
  time: string; letter: string; color: PersonColor;
  info?: string; fresh?: boolean; gone?: boolean; blocked?: boolean;
};
export type HomeProps = {
  insets: { top: number; bottom: number };
  dateLabel: string; tomorrowLabel: string;
  groupLabel: string; hasGroups: boolean;
  me: { letter: string; color: PersonColor }; hasNews: boolean;
  today: HomeHit[]; tomorrow: HomeHit[]; activity: HomeEvent[];
  offline: boolean; pending: number; rejected: number;
  /** Без limit — не больше 60 результатов; вид отбирается до лимита */
  search: (query: string, kind?: HomeKind, limit?: number) => HomeHit[];
  onNavigate: (tab: NavTab) => void;
  onPickGroup: () => void; onOpenFeed: () => void; onOpenSettings: () => void;
  /** Колокольчик; без него открывается лента */
  onOpenNews?: () => void;
  onRec: () => void; onCreate: (kind: HomeKind) => void;
  onAllTasks: (tomorrow?: boolean) => void; onOpen: (hit: HomeHit, edit: boolean) => void;
  onToggle: (hit: HomeHit) => void; onEvent: (id: string, edit: boolean) => void;
  onCreateGroup: () => void; onJoinGroup: () => void; onSync: () => void;
};
