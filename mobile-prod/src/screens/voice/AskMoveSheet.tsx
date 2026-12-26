/**
 * C-AskMove — голосовой перенос/изменение: строка дела «было → стало»,
 * остальные изменения и красные предупреждения о пересечениях — текстом ниже.
 */
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import { VoiceResult, type VoiceRow } from './VoiceCreateSheet';
import type { VoiceSheetHeader, VoiceTaskCard } from './types';
import { spacing } from '@/ui/tokens';

export type MoveChange = {
  key: string;
  /** «КОГДА» */
  label: string;
  /** Было (зачёркнуто): «ПН 05 ОКТ · 09:30» */
  was: string;
  /** Стало: «ПТ 09 ОКТ · 14:00» */
  now: string;
};

export type MoveConflict = {
  key: string;
  /** «САНЯ ЗАНЯТ» */
  who: string;
  /** «Обед с Олегом · 14:00–16:30» */
  what: string;
};

export type AskMoveSheetProps = {
  header: VoiceSheetHeader;
  /** Фраза команды (без кавычек) */
  phrase: string;
  task: VoiceTaskCard;
  changes: readonly MoveChange[];
  conflicts?: readonly MoveConflict[];
  /** Главная кнопка: «ПЕРЕНЕСТИ» (по умолчанию), «СОХРАНИТЬ» */
  confirmLabel?: string;
  visible?: boolean;
  /** Главная кнопка недоступна */
  disabled?: boolean;
  quota?: { used: number; left: number; limit: number } | null;
  onRetry?: () => void;
  onReparse?: () => void;
  onUsage?: () => void;
  bottomInset?: number;
  onCancel?: () => void;
  onEdit?: () => void;
  onConfirm?: () => void;
  onClose?: () => void;
};

const NONE: readonly MoveConflict[] = [];

export const AskMoveSheet = memo(function AskMoveSheet({
  header,
  phrase,
  task,
  changes,
  conflicts = NONE,
  confirmLabel = 'Перенести',
  visible = true,
  disabled,
  quota,
  onRetry,
  onReparse,
  onUsage,
  bottomInset,
  onCancel,
  onEdit,
  onConfirm,
  onClose,
}: AskMoveSheetProps) {
  const { c } = useTheme();
  const rows = useMemo<VoiceRow[]>(() => {
    const first = changes[0];
    // Когда изменений несколько, у первого тоже нужна подпись поля
    const prefix = first && changes.length > 1 ? `${first.label}: ` : '';
    return [
      {
        key: task.id,
        title: task.title,
        meta: task.meta,
        colors: task.colors,
        ...(first ? { from: `${prefix}${first.was}`, to: first.now } : {}),
        onEdit,
      },
    ];
  }, [task, changes, onEdit]);
  if (!visible) return null;
  const rest = changes.slice(1);
  return (
    <VoiceResult
      title={confirmLabel === 'Перенести' ? 'Перенести дело?' : 'Изменить запись?'}
      phrase={phrase}
      rows={rows}
      rowsTitle="Дело"
      note={header.note}
      rate={header.rate}
      quota={quota}
      bottomInset={bottomInset}
      onClose={onClose ?? onCancel}
      onRetry={onRetry}
      onReparse={onReparse}
      onUsage={onUsage}
      onConfirm={onConfirm}
      confirmLabel={confirmLabel}
      disabled={disabled}
    >
      {rest.length > 0 || conflicts.length > 0 ? (
        <View style={styles.extra}>
          {rest.map((d) => (
            <Text key={`change:${d.key}`} style={[styles.text, { color: c.text }]}>
              {`${d.label}: ${d.was ? `${d.was} → ` : ''}${d.now}`}
            </Text>
          ))}
          {conflicts.map((w) => (
            <Text key={`conflict:${w.key}`} style={[styles.text, { color: c.red }]}>
              {`${w.who} · ${w.what}`}
            </Text>
          ))}
        </View>
      ) : null}
    </VoiceResult>
  );
});

const styles = StyleSheet.create({
  extra: { gap: spacing[6] },
  text: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
});
