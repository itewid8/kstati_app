/**
 * Блок «Связанные записи» на карточке записи: связанные дела, фильмы, хотелки и заметки; нажатие — открыть, «×» — убрать связь,
 * «Связать» в шапке — выбрать запись. Презентационный: данные и действия — пропсами.
 */
import { memo } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { SectionBox } from '@/ui';
import { LinkRowView } from './LinkRowView';

export type LinksSectionProps = {
  rows: readonly LinkRow[];
  onOpen?: (row: LinkRow) => void;
  onUnlink?: (row: LinkRow) => void;
  onAdd?: () => void;
  style?: StyleProp<ViewStyle>;
};

export const LinksSection = memo(function LinksSection({ rows, onOpen, onUnlink, onAdd, style }: LinksSectionProps) {
  return (
    <SectionBox
      title="Связанные записи"
      variant="muted"
      count={rows.length ? String(rows.length) : undefined}
      action={onAdd ? { label: 'Связать', onPress: onAdd } : undefined}
      style={[styles.box, style]}
    >
      {rows.map((r) => (
        <LinkRowView key={r.key} row={r} pressLabel="Открыть" onPress={onOpen ? () => onOpen(r) : undefined} onRemove={onUnlink ? () => onUnlink(r) : undefined} />
      ))}
    </SectionBox>
  );
});

const styles = StyleSheet.create({
  box: { borderRadius: 10, overflow: 'hidden' },
});
