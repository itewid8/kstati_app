/**
 * C-AskWeek / C-AskWeekend — голосовой вопрос «что у нас…»: ответ строками
 * (заметка дня — отдельной строкой), свободные окна — текстом ниже.
 * Главная кнопка «Открыть неделю / день».
 */
import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, useTheme } from '@/ui';
import type { AgendaDay } from './components/AgendaList';
import { VoiceResult, type VoiceRow } from './VoiceCreateSheet';
import type { VoiceSheetHeader } from './types';

/** Строки ответа из дней; день подписываем в каждой строке, только если дней несколько */
function rowsFromDays(days: readonly AgendaDay[]): VoiceRow[] {
  const multiDay = days.length > 1;
  const result: VoiceRow[] = [];
  for (const day of days) {
    if (day.note) result.push({ key: `${day.key}:note`, title: day.note, meta: day.label });
    for (const item of day.items) {
      result.push({
        key: `${day.key}:item:${item.id}`,
        title: item.title,
        meta: [multiDay ? day.label : '', item.time, item.who, item.done ? 'выполнено' : '']
          .filter(Boolean)
          .join(' · '),
      });
    }
  }
  return result;
}

export type AskAgendaSheetProps = {
  header: VoiceSheetHeader;
  /** Вопрос (без кавычек) */
  phrase: string;
  /** Шапка ответа: «05—11 ОКТ · МЫ С КАРИНОЙ» */
  title: string;
  /** «16 ДЕЛ» */
  count?: string;
  days: readonly AgendaDay[];
  /** Готовые строки вместо собранных из days; вместе с heading — полный ответ без счётчика и free */
  rows?: readonly VoiceRow[];
  /** Заголовок вместо title */
  heading?: string;
  /** Текст, когда строк нет */
  emptyText?: string;
  /** Свободные окна: «СБ 18:30 → · ВС ДО 11:00 · ВС 13:00 →». Нет — текст не показывается */
  free?: string;
  /** «ОТКРЫТЬ НЕДЕЛЮ», «ОТКРЫТЬ ДЕНЬ» */
  openLabel: string;
  visible?: boolean;
  quota?: { used: number; left: number; limit: number } | null;
  onRetry?: () => void;
  onReparse?: () => void;
  onUsage?: () => void;
  bottomInset?: number;
  onOpen?: () => void;
  onClose?: () => void;
};

export const AskAgendaSheet = memo(function AskAgendaSheet({
  header,
  phrase,
  title,
  count,
  days,
  free,
  openLabel,
  rows,
  heading,
  emptyText = 'Планов нет',
  visible = true,
  quota,
  onRetry,
  onReparse,
  onUsage,
  bottomInset,
  onOpen,
  onClose,
}: AskAgendaSheetProps) {
  const { c } = useTheme();
  const list = useMemo<readonly VoiceRow[]>(() => rows ?? rowsFromDays(days), [rows, days]);
  if (!visible) return null;
  const complete = rows !== undefined && heading !== undefined;
  const summary = !complete && days.length > 1 ? count : undefined;
  return (
    <VoiceResult
      title={heading ?? title}
      phrase={phrase}
      rows={list}
      note={header.note}
      rate={header.rate}
      quota={quota}
      bottomInset={bottomInset}
      description={list.length === 0 ? emptyText : summary}
      onClose={onClose}
      onRetry={onRetry}
      onReparse={onReparse}
      onUsage={onUsage}
      onConfirm={onOpen}
      confirmLabel={openLabel}
    >
      {free && !complete ? (
        <Text style={[styles.free, { color: c.text }]}>{`Свободно: ${free}`}</Text>
      ) : null}
    </VoiceResult>
  );
});

const styles = StyleSheet.create({
  free: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19, marginBottom: 11 },
});
