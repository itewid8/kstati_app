/**
 * C-AskWeek / C-AskWeekend — голосовой вопрос «что у нас…»: ответ списком по дням
 * (многодневное — заметкой у дня или строкой «ВЕСЬ»), для выходных — пунктирная рамка «Свободно».
 * Кнопки «Закрыть» и «Открыть неделю / день».
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';
import { AgendaList, type AgendaDay } from './components/AgendaList';
import { VoiceSheet } from './components/VoiceSheet';
import type { SheetAction, VoiceSheetHeader } from './types';

export type AskAgendaSheetProps = {
  header: VoiceSheetHeader;
  /** Вопрос (без кавычек) */
  phrase: string;
  /** Шапка ответа: «05—11 ОКТ · МЫ С КАРИНОЙ» */
  title: string;
  /** «16 ДЕЛ» */
  count?: string;
  days: readonly AgendaDay[];
  /** Свободные окна: «СБ 18:30 → · ВС ДО 11:00 · ВС 13:00 →». Нет — рамка не показывается */
  free?: string;
  /** «ОТКРЫТЬ НЕДЕЛЮ», «ОТКРЫТЬ ДЕНЬ» */
  openLabel: string;
  visible?: boolean;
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
  visible,
  bottomInset,
  onOpen,
  onClose,
}: AskAgendaSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const actions = useMemo<SheetAction[]>(
    () => [
      { key: 'close', label: 'Закрыть', onPress: onClose },
      { key: 'open', label: openLabel, tone: 'primary', onPress: onOpen },
    ],
    [onClose, onOpen, openLabel],
  );
  return (
    <VoiceSheet header={header} phrase={phrase} actions={actions} visible={visible} onClose={onClose} bottomInset={bottomInset}>
      <AgendaList title={title} count={count} days={days} />
      {free ? (
        <View style={[styles.free, { borderColor: c.hairStrong }]}>
          <Text style={[styles.freeLabel, { color: c.muted }]}>Свободно</Text>
          <Text style={[styles.freeText, { color: c.text }]}>{free}</Text>
        </View>
      ) : null}
    </VoiceSheet>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  free: { borderWidth: S.border, borderStyle: 'dashed', paddingVertical: px(8), paddingHorizontal: px(10), gap: px(4) },
  freeLabel: { fontFamily: fonts.mono600, fontSize: 8.5, letterSpacing: 0.68 },
  freeText: { fontFamily: fonts.mono600, fontSize: 11 },
}));
