/**
 * C-AskDelete — голосовое удаление дела или записи: одна строка, для повторяющегося —
 * выбор «один раз / вся серия», красная кнопка удаления.
 */
import { memo, useMemo } from 'react';
import { ScopeSwitch, type ScopeOption } from './components/ScopeSwitch';
import { VoiceResult, type VoiceRow } from './VoiceCreateSheet';
import type { VoiceSheetHeader, VoiceTaskCard } from './types';

export type DeleteScope = 'one' | 'all';

export type AskDeleteSheetProps = {
  header: VoiceSheetHeader;
  /** Фраза команды (без кавычек) */
  phrase: string;
  task: VoiceTaskCard;
  /** Для повторяющегося дела: подпись «только этот раз» — «ТОЛЬКО 10 ОКТ». Нет — выбор не показывается */
  onceLabel?: string;
  scope?: DeleteScope;
  /** true — дело, false — запись */
  isTask?: boolean;
  visible?: boolean;
  quota?: { used: number; left: number; limit: number } | null;
  onRetry?: () => void;
  onReparse?: () => void;
  onUsage?: () => void;
  bottomInset?: number;
  onScopeChange?: (scope: DeleteScope) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  onClose?: () => void;
};

export const AskDeleteSheet = memo(function AskDeleteSheet({
  header,
  phrase,
  task,
  onceLabel,
  scope = 'one',
  isTask = true,
  visible = true,
  quota,
  onRetry,
  onReparse,
  onUsage,
  bottomInset,
  onScopeChange,
  onCancel,
  onDelete,
  onClose,
}: AskDeleteSheetProps) {
  const options = useMemo<ScopeOption<DeleteScope>[] | null>(
    () =>
      onceLabel
        ? [
            { key: 'one', label: onceLabel },
            { key: 'all', label: 'Вся серия' },
          ]
        : null,
    [onceLabel],
  );
  const rows = useMemo<VoiceRow[]>(() => [{ key: task.id, title: task.title, meta: task.meta, colors: task.colors }], [task]);
  if (!visible) return null;
  const singleLabel = isTask ? 'Удалить дело' : 'Удалить запись';
  const seriesLabel = scope === 'all' ? 'Удалить всю серию' : 'Удалить один раз';
  return (
    <VoiceResult
      title={isTask ? 'Удалить дело?' : 'Удалить запись?'}
      phrase={phrase}
      rows={rows}
      rowsTitle={isTask ? 'Дело' : 'Запись'}
      note={header.note}
      rate={header.rate}
      quota={quota}
      bottomInset={bottomInset}
      description={isTask && !options ? 'Дело попадёт в «Недавно удалённые».' : undefined}
      onClose={onClose ?? onCancel}
      onRetry={onRetry}
      onReparse={onReparse}
      onUsage={onUsage}
      onConfirm={onDelete}
      confirmLabel={options ? seriesLabel : singleLabel}
      danger
    >
      {options ? <ScopeSwitch options={options} value={scope} onChange={onScopeChange} /> : null}
    </VoiceResult>
  );
});
