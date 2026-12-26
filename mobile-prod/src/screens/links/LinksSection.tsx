/**
 * Блок «Связанные записи» на карточке записи: связанные дела, фильмы, хотелки и заметки; нажатие — открыть, «×» — убрать связь,
 * «Добавить» в шапке — выбрать запись. Презентационный: данные и действия — пропсами.
 */
import { SectionReveal } from '@/ui/RowMotion';
import { memo, useState } from 'react';
import { plural } from '@/lib/plans';
import { FieldRow, FieldValue } from '@/screens/editors/components/FieldTable';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { SectionBox } from '@/ui';
import { LinkRowView } from './LinkRowView';

export type LinksSectionProps = {
  rows: readonly LinkRow[];
  onOpen?: (row: LinkRow) => void;
  onUnlink?: (row: LinkRow) => void;
  onAdd?: () => void;
  disabled?: boolean;
  /** Строкой таблицы редактора «Связи · 2 записи»: список раскрывается по нажатию */
  row?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const LinksSection = memo(function LinksSection({ rows, onOpen, onUnlink, onAdd, disabled, row = false, style }: LinksSectionProps) {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      {row ? (
        <FieldRow label="Связи" expanded={open} onPress={rows.length ? () => setOpen((v) => !v) : disabled ? undefined : onAdd}>
          <FieldValue text={rows.length ? `${rows.length} ${plural(rows.length, 'запись', 'записи', 'записей')}` : 'Добавить'} muted={!rows.length} />
        </FieldRow>
      ) : null}
      <SectionReveal open={!row || (open && rows.length > 0)}>
        <SectionBox title="Связанные записи" count={rows.length ? String(rows.length) : undefined}
          action={onAdd && !disabled ? { label: 'Добавить', accessibilityLabel: 'Связать с записью', onPress: onAdd } : undefined}>
          {rows.map((r, i) => (
            <LinkRowView key={r.key} row={r} first={i === 0} pressLabel="Открыть" onPress={onOpen ? () => onOpen(r) : undefined} onRemove={onUnlink && !disabled ? () => onUnlink(r) : undefined} />
          ))}
        </SectionBox>
      </SectionReveal>
    </View>
  );
});
