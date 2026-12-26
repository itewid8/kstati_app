/**
 * Одна правка в голосовом ответе из нескольких (без макета, блоки C-AskMove / C-AskDelete):
 * карточка записи с ярлыком действия (удаление — зачёркнуто), таблица «было → стало», пересечения,
 * выбор записи, если подходит несколько.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, size as S, useTheme } from '@/ui';
import type { MoveChange, MoveConflict } from '../voice/AskMoveSheet';
import type { VoiceTaskCard } from '../voice/types';
import { SheetSection } from './components/ChoiceSection';
import { Notice } from './components/Notice';
import { OptionList, type OptionItem } from './components/OptionList';
import { SheetCard } from './components/SheetCard';
import { radius, controlSize, spacing } from '@/ui/tokens';

export type ChangeBlockProps = {
  card: VoiceTaskCard;
  /** «ПЕРЕНЕСТИ», «УДАЛИТЬ», «ОТМЕТИТЬ» */
  badge: string;
  struck?: boolean;
  rows?: readonly MoveChange[];
  conflicts?: readonly MoveConflict[];
  /** Подходящие записи (больше одной) — выбор */
  candidates?: readonly OptionItem[];
  onChoose?: (id: string) => void;
  onRemove?: () => void;
};

export const ChangeBlock = memo(function ChangeBlock({ card, badge, struck, rows, conflicts, candidates, onChoose, onRemove }: ChangeBlockProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <>
      <SheetCard title={card.title} tag={badge} meta={card.meta} colors={card.colors} struck={struck} onRemove={onRemove} />
      {rows?.length ? (
        <View style={[styles.table, { borderColor: c.border, backgroundColor: c.panel }]}>
          {rows.map((d, i) => (
            <View key={d.key} style={[styles.row, i > 0 && [styles.rowSep, { borderTopColor: c.hair }]]}>
              <View style={[styles.labelCell, { borderRightColor: c.hair }]}>
                <Text style={[styles.label, { color: c.muted }]}>{d.label}</Text>
              </View>
              <View style={styles.valueCell}>
                <Text style={[styles.was, { color: c.muted }]}>{d.was}</Text>
                <Text style={[styles.now, { color: c.text }]}>{d.now}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {conflicts?.map((w) => <Notice key={w.key} label={w.who} text={w.what} />)}
      {candidates && candidates.length > 1 ? (
        <SheetSection label="Какая запись">
          <OptionList variant="radio" options={candidates} onPress={onChoose} />
        </SheetSection>
      ) : null}
    </>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  table: { borderRadius: radius.control, borderWidth: S.border },
  row: { flexDirection: 'row', alignItems: 'stretch', minHeight: hit(controlSize[40]) },
  rowSep: { minHeight: hit(40) + S.hairline, borderTopWidth: S.hairline },
  labelCell: { width: 72, flexShrink: 0, justifyContent: 'center', paddingLeft: px(spacing[8]), borderRightWidth: S.hairline },
  label: { fontFamily: fonts.mono400, fontSize: 8.5, letterSpacing: 0.68 },
  valueCell: { flex: 1, justifyContent: 'center', gap: px(spacing[2]), paddingVertical: px(spacing[4]), paddingHorizontal: px(spacing[10]) },
  was: { fontFamily: fonts.mono400, fontSize: 9.5, textDecorationLine: 'line-through' },
  now: { fontFamily: fonts.mono600, fontSize: 11.5 },
}));
