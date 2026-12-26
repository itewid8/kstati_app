/**
 * Удаляют запись, с которой что-то связано: список связанного, у каждого — «удалить тоже» (по умолчанию нет).
 * «Отмена» — ничего не удалять; «Удалить» — удалить запись и отмеченное.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { LinkRow } from '@/adapters/links';
import { BottomSheet, Checkbox, SectionBox, fonts, size as S, useTheme } from '@/ui';
import { LinkRowView } from './LinkRowView';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type LinkDeleteSheetProps = {
  visible: boolean;
  /** Что удаляют: «Дело «Ужин у родителей»», «3 записи» */
  what: string;
  rows: readonly LinkRow[];
  /** key строк, которые удалить вместе */
  chosen: ReadonlySet<string>;
  /** key строк без права удаления: «Только чтение», выбрать нельзя */
  readOnly?: ReadonlySet<string>;
  /** Сколько исходных записей удаляется — для счётчика на кнопке */
  baseCount?: number;
  /** Предупреждение под списком (например, отмечен общий фильм) */
  warning?: string | null;
  bottomInset?: number;
  onToggle: (row: LinkRow) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export const LinkDeleteSheet = memo(function LinkDeleteSheet({ visible, what, rows, chosen, readOnly, baseCount, warning, bottomInset = 0, onToggle, onConfirm, onClose }: LinkDeleteSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const picked = rows.reduce((n, r) => (chosen.has(r.key) && !readOnly?.has(r.key) ? n + 1 : n), 0);
  const label = baseCount != null ? `Удалить: ${baseCount + picked}` : picked ? 'Удалить и отмеченное' : 'Удалить';
  return (
    <Modal transparent visible={visible} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <BottomSheet visible onClose={onClose} bottomInset={bottomInset}>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Подтвердите удаление</Text>
          <Text style={[styles.body, { color: c.text }]}>{what}</Text>
          <Text style={[styles.note, { color: c.muted }]}>Отмеченные ниже записи тоже удалятся, остальные сохранятся.</Text>
        </View>
        <SectionBox title="Удалить вместе" variant="muted" count={String(rows.length)} scrollable style={styles.list}>
          {rows.map((r) =>
            readOnly?.has(r.key) ? (
              <LinkRowView key={r.key} row={r} right={<Text style={[styles.note, { color: c.muted }]}>Только чтение</Text>} />
            ) : (
              <LinkRowView
                key={r.key}
                row={r}
                pressLabel={chosen.has(r.key) ? 'Не удалять' : 'Удалить вместе'}
                onPress={() => onToggle(r)}
                right={<Checkbox checked={chosen.has(r.key)} onPress={() => onToggle(r)} accessibilityLabel={`Удалить и «${r.title}»`} />}
              />
            ),
          )}
        </SectionBox>
        {warning ? (
          <Text accessibilityLiveRegion="polite" style={[styles.note, { color: c.red }]}>
            {warning}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Отмена" onPress={onClose} style={[styles.button, { borderColor: c.hair, backgroundColor: c.alt }]}>
            <Text style={[styles.buttonText, { color: c.text }]}>Отмена</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onConfirm} style={[styles.button, { borderColor: c.red, backgroundColor: c.red }]}>
            <Text style={[styles.buttonText, { color: c.bg }]}>{label}</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </Modal>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  intro: { gap: px(spacing[4]) },
  title: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  note: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  list: { maxHeight: S.sectionHeader + S.border * 2 + S.row * 6, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: px(spacing[8]), minHeight: hit(controlSize[44]) },
  button: { flex: 1, minHeight: hit(controlSize[44]), paddingHorizontal: px(spacing[8]), paddingVertical: px(spacing[4]), borderRadius: radius.control, borderWidth: S.hairline, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18, textAlign: 'center' },
}));
