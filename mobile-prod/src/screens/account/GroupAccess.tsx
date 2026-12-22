import type { ReactNode } from 'react';
import type { GroupCategory } from '@/lib/types';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type AccessRow = { id: string; title: string; detail: string; done: boolean; only: boolean };
export type FrameProps = {
  title: string; insets: { top: number; bottom: number }; onBack?: () => void; onCancel?: () => void;
  submit: string; onSubmit?: () => void; disabled?: boolean; busy?: boolean; status?: string; children: ReactNode;
};
export type ReviewProps = {
  insets: FrameProps['insets']; creating: boolean; name: string; category: GroupCategory; count: number;
  initial: AccessChoice; rows: readonly AccessRow[]; busy: boolean; error: string | null;
  onBack: () => void; onCancel: () => void; onConfirm: (choice: AccessChoice) => void;
};
