/**
 * Выбор записи для связи: поле поиска и список дел, фильмов, хотелок и заметок (другого типа, ещё не связанных).
 * Отдельное окно (Modal) — клавиатура поднимает его целиком, как InputSheet
 */
import { memo } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { BottomSheet, SectionBox, fonts, size as S, useInputColors, useTheme } from '@/ui';
import { LinkRowView } from './LinkRowView';

export type LinkPickerSheetProps = {
  visible: boolean;
  query: string;
  rows: readonly LinkRow[];
  bottomInset?: number;
  onQuery: (q: string) => void;
  onPick: (row: LinkRow) => void;
  onClose: () => void;
};

/** Видно семь строк, дальше список прокручивается */
const MAX_LIST = S.sectionHeader + S.border * 2 + S.row * 7;

export const LinkPickerSheet = memo(function LinkPickerSheet({ visible, query, rows, bottomInset = 0, onQuery, onPick, onClose }: LinkPickerSheetProps) {
  const { c } = useTheme();
  const ic = useInputColors();
  const search = query.trim();
  return (
    <Modal transparent visible={visible} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <BottomSheet visible onClose={onClose} bottomInset={bottomInset}>
          <TextInput
            value={query}
            onChangeText={onQuery}
            autoFocus
            placeholder="Название или подпись"
            placeholderTextColor={c.muted}
            returnKeyType="search"
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            accessibilityLabel="Поиск записи"
            style={[styles.input, { borderColor: c.hair, backgroundColor: c.alt, color: c.text }]}
          />
          {rows.length ? (
            <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: c.muted }]}>
              {search ? `По запросу «${search}» показано: ${rows.length}` : 'Ищем по названию и подписи. Коснитесь записи, чтобы связать её.'}
            </Text>
          ) : null}
          <SectionBox title="Связать с" variant="muted" scrollable style={styles.list}>
            {rows.length ? (
              rows.map((r) => <LinkRowView key={r.key} row={r} pressLabel="Связать с" onPress={() => onPick(r)} />)
            ) : (
              <View style={[styles.empty, { backgroundColor: c.panel }]}>
                <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.emptyText, { color: c.muted }]}>
                  {search ? `По запросу «${search}» ничего не найдено` : 'Нет записей для связи'}
                </Text>
              </View>
            )}
          </SectionBox>
        </BottomSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hint: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  emptyText: { textAlign: 'center' },
  input: { height: 44, borderWidth: S.hairline, borderRadius: 10, paddingHorizontal: 12, fontFamily: fonts.sans400, fontSize: 15 },
  list: { maxHeight: MAX_LIST, borderRadius: 10, overflow: 'hidden' },
  empty: { minHeight: S.row, paddingHorizontal: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
});
