/**
 * Недавно удалённые (из Настроек): все удалённые записи любого типа за 30 дней, по дням удаления.
 * Фишки типов сверху; «Выбрать все / Снять все» в шапке списка; нажатие на строку — выбрать.
 * Снизу: ничего не выбрано — Вернуть всё / Очистить всё, выбрано — Вернуть N / Удалить N (навсегда — с вопросом).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { SectionBox, size as S, space, type as T, useTheme } from '@/ui';
import { Tick } from '../phone/PhoneParts';
import { AccountHeader } from './components/AccountHeader';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type TrashRow = { key: string; type: string; title: string; meta: string; checked: boolean };
export type TrashDay = { key: string; title: string; rows: readonly TrashRow[] };
export type TrashFilter = { key: string; label: string; on: boolean };

export type TrashScreenProps = {
  filters: readonly TrashFilter[];
  days: readonly TrashDay[];
  total: number;
  selected: number;
  /** сколько из выбранного (или из всех видимых) можно вернуть по правам; по умолчанию selected || total */
  restorable?: number;
  allSelected: boolean;
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  onFilter?: (key: string) => void;
  onToggleRow?: (key: string) => void;
  onToggleDay?: (key: string) => void;
  onSelectAll?: () => void;
  onRestore?: () => void;
  onPurge?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

const Row = memo(function Row({ row, onToggle, first }: { row: TrashRow; onToggle?: (k: string) => void; first: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: row.checked }}
      accessibilityLabel={`${row.type}: ${row.title}`}
      onPress={onToggle ? () => onToggle(row.key) : undefined}
      style={[styles.row, { backgroundColor: c.panel }, !first && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}
    >
      <Tick on={row.checked} />
      <View style={styles.text}>
        <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{row.title}</Text>
        <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{`${row.type} · ${row.meta}`}</Text>
      </View>
    </Pressable>
  );
});

export const TrashScreen = memo(function TrashScreen(props: TrashScreenProps) {
  const styles = useStyles();
  const { filters, days, total, selected, restorable = selected || total, allSelected, insets = NO_INSETS } = props;
  const { c } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.innerTop, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader caption="Настройки" title="Недавно удалённые" onBack={props.onBack} />
        <View style={styles.body}>
          {filters.length > 2 ? (
            <View style={styles.chips}>
              {filters.map((f) => (
                <Pressable
                  key={f.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: f.on }}
                  onPress={props.onFilter ? () => props.onFilter!(f.key) : undefined}
                  style={[styles.chip, { borderColor: c.border, backgroundColor: f.on ? c.text : c.panel }]}
                >
                  <Text style={[styles.chipText, { color: f.on ? c.bg : c.text }]}>{f.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!total ? (
            <View style={[styles.empty, { borderColor: c.border, backgroundColor: c.panel }]}>
              <Text style={[styles.title, { color: c.text }]}>Здесь пусто</Text>
            </View>
          ) : (
            <SectionBox title="Удалено" count={String(total)} action={props.onSelectAll && { label: allSelected ? 'Снять все' : 'Выбрать все', onPress: props.onSelectAll }}>
              {days.map((d) => (
                <View key={d.key}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${d.title}: выбрать все`}
                    onPress={props.onToggleDay ? () => props.onToggleDay!(d.key) : undefined}
                    style={styles.dayHit}
                  >
                    <View style={[styles.day, { backgroundColor: c.bg, borderTopColor: c.hair }]}>
                    <Text style={[styles.dayText, { color: c.muted }]}>{d.title}</Text>
                    <Text style={[styles.dayText, { color: c.muted }]}>{String(d.rows.length).padStart(2, '0')}</Text>
                    </View>
                  </Pressable>
                  {d.rows.map((r, i) => (
                    <Row key={r.key} row={r} first={i === 0} onToggle={props.onToggleRow} />
                  ))}
                </View>
              ))}
            </SectionBox>
          )}
        </View>
      </ScrollView>
      {total ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16, borderTopColor: c.hair, backgroundColor: c.bg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !restorable }}
            disabled={!restorable}
            onPress={props.onRestore}
            style={[styles.button, { borderColor: c.text, backgroundColor: c.text }, !restorable && styles.disabled]}
          >
            <Text style={[styles.buttonText, { color: c.bg }]}>{selected || restorable !== total ? `Вернуть ${restorable}` : 'Вернуть всё'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={props.onPurge} style={[styles.button, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text style={[styles.buttonText, { color: c.red }]}>{selected ? `Удалить ${selected}` : 'Очистить всё'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },
  body: { marginTop: px(spacing[12]), gap: px(spacing[10]) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: px(spacing[6]) },
  chip: { height: hit(controlSize[38]), paddingHorizontal: px(spacing[10]), borderRadius: radius.compact, borderWidth: S.border, justifyContent: 'center' },
  chipText: T.small,
  empty: { borderRadius: radius.control, borderWidth: S.border, padding: px(spacing[12]), gap: px(spacing[4]) },
  // зона нажатия 36 при видимой полосе 26: низ прозрачно заходит на строку, вёрстка не сдвигается
  dayHit: { height: controlSize[36], marginBottom: -spacing[10], zIndex: 1 },
  day: { height: controlSize[26], paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: S.hairline },
  dayText: T.section,
  row: { minHeight: hit(controlSize[52]), paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[6]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  text: { flex: 1, minWidth: 0, gap: px(spacing[3]) },
  title: { ...T.rowTitle },
  meta: T.rowMeta,
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: px(spacing[16]), paddingHorizontal: px(space.side), flexDirection: 'row', gap: px(spacing[8]), borderTopWidth: S.hairline },
  button: { flex: 1, height: hit(controlSize[46]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  buttonText: T.action,
  disabled: { opacity: 0.4 },
}));
