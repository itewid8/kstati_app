/**
 * Перенести списком: события телефона за неделю / 30 дней / 3 месяца. Сверху — фишки календарей (нажатие скрывает),
 * затем повторяющиеся серии отдельным блоком (одной строкой с правилом), дальше — по дням. Нажатие на шапку дня
 * выбирает весь день. Уже перенесённые — бледные «ПЕРЕНЕСЕНО»; изменённые в телефоне — «ОБНОВИТЬ».
 * Снизу: куда (по календарям / только мне / группа), «Выбрать все», «Перенести N».
 */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { PhoneAccess } from '@/lib/phoneCalendarNative';
import { Icon, SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { IconButton } from '@/ui/IconButton';
import { AccountHeader } from '../account/components/AccountHeader';
import { OptionGrid, type Option } from '../account/components/OptionGrid';
import { Loading, PhoneNotice, Tick, accessNotice } from './PhoneParts';

export type ImportPeriod = 'week' | 'month' | 'quarter' | 'all';
export type ImportRow = {
  key: string;
  time: string;
  title: string;
  cal: string;
  repeat?: boolean;
  birthday?: boolean;
  /** new — можно выбрать; done — уже перенесено; changed — перенесено, но в телефоне изменили */
  state: 'new' | 'done' | 'changed';
  checked: boolean;
};
export type ImportSection = { key: string; title: string; rows: readonly ImportRow[] };
export type ImportChip = { id: string; label: string; on: boolean };

/** «ВСЁ»: показывать и прошедшие (за год назад) */
export type PastToggle = { on: boolean; count: number };

export type PhoneImportScreenProps = {
  access: PhoneAccess | null;
  loading: boolean;
  period: ImportPeriod;
  chips: readonly ImportChip[];
  sections: readonly ImportSection[];
  /** «ПО КАЛЕНДАРЯМ», «ТОЛЬКО МНЕ», «МЫ С КАРИНОЙ» — нажатие открывает выбор */
  destLabel: string;
  selected: number;
  /** Есть что выбрать и всё уже выбрано */
  allChecked: boolean;
  /** Пусто: «За 30 дней событий нет» */
  emptyText: string;
  /** Включённых календарей нет */
  noCalendars?: boolean;
  /** Только у «ВСЁ» */
  past?: PastToggle;
  onTogglePast?: () => void;
  insets?: { top: number; bottom: number };
  /** Табы «События / Заметки» под заголовком */
  tabs?: ReactNode;
  onBack?: () => void;
  onAsk?: () => void;
  onOpenSettings?: () => void;
  onOpenCalendars?: () => void;
  onPeriod?: (p: ImportPeriod) => void;
  onToggleChip?: (id: string) => void;
  onToggleRow?: (key: string) => void;
  onToggleSection?: (key: string) => void;
  onToggleAll?: () => void;
  onPickDest?: () => void;
  onUpdate?: (key: string) => void;
  onTransfer?: () => void;
};

const PERIODS: Option<ImportPeriod>[] = [
  { key: 'week', label: 'Неделя' },
  { key: 'month', label: '30 дней' },
  { key: 'quarter', label: '3 мес.' },
  { key: 'all', label: 'Всё' },
];
const NO_INSETS = { top: 0, bottom: 0 };
const noop = () => {};

const Row = memo(function Row({ row, onToggle, onUpdate }: { row: ImportRow; onToggle?: (k: string) => void; onUpdate?: (k: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const free = row.state === 'new';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: row.checked, disabled: !free }}
      accessibilityLabel={`${row.time} ${row.title}`}
      disabled={!free}
      onPress={onToggle ? () => onToggle(row.key) : undefined}
      style={[styles.row, { borderTopColor: c.hair }, row.state === 'done' && styles.faded]}
    >
      {free ? <Tick on={row.checked} /> : <Icon name="check" size={14} color={c.muted} />}
      <Text style={[styles.time, { color: c.text }]}>{row.time}</Text>
      <View style={styles.titleWrap}>
        <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{row.title}</Text>
        {row.repeat ? <Icon name="repeat" size={11} color={c.muted} /> : null}
        {row.birthday ? <Icon name="kindBirthday" size={11} color={c.muted} /> : null}
      </View>
      {row.state === 'changed' ? (
        <Pressable accessibilityRole="button" onPress={onUpdate ? () => onUpdate(row.key) : undefined} style={[styles.update, { borderColor: c.text }]}>
          <Text style={[styles.updateText, { color: c.text }]}>Обновить</Text>
        </Pressable>
      ) : (
        <Text numberOfLines={1} style={[styles.cal, { color: c.muted }]}>{row.state === 'done' ? 'Перенесено' : row.cal}</Text>
      )}
    </Pressable>
  );
});

export const PhoneImportScreen = memo(function PhoneImportScreen(props: PhoneImportScreenProps) {
  const styles = useStyles();
  const { access, loading, period, chips, sections, destLabel, selected, allChecked, insets = NO_INSETS } = props;
  const { c } = useTheme();
  const notice = accessNotice(access, props.onAsk ?? noop, props.onOpenSettings ?? noop);
  const ready = !notice;
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.topBarTop, paddingBottom: insets.bottom + (ready ? 170 : 24) }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader title="Импорт" onBack={props.onBack} right={props.onOpenCalendars ? <IconButton icon="filter" accessibilityLabel="Настройки календарей" onPress={props.onOpenCalendars} /> : undefined} />
        {props.tabs}
        <View style={styles.body}>
          {notice ?? (
            <>
              <View style={[styles.box, { borderColor: c.border }]}>
                <OptionGrid options={PERIODS} value={period} onChange={props.onPeriod} />
              </View>
              {chips.length > 1 ? (
                <View style={styles.chips}>
                  {chips.map((ch) => (
                    <Pressable
                      key={ch.id}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: ch.on }}
                      accessibilityLabel={ch.label}
                      onPress={props.onToggleChip ? () => props.onToggleChip!(ch.id) : undefined}
                      style={[styles.chip, { borderColor: c.border, backgroundColor: ch.on ? c.text : c.panel }]}
                    >
                      <Text numberOfLines={1} style={[styles.chipText, { color: ch.on ? c.bg : c.text }]}>{ch.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {props.past ? (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: props.past.on }}
                  onPress={props.onTogglePast}
                  style={[styles.box, styles.pastRow, { borderColor: c.border, backgroundColor: c.panel }]}
                >
                  <Text style={[styles.title, styles.titleWrap, { color: c.text }]}>Прошедшие события</Text>
                  <Text style={[styles.cal, { color: c.muted }]}>{`За год · ${props.past.count}`}</Text>
                  <Tick on={props.past.on} />
                </Pressable>
              ) : null}
              {props.noCalendars ? (
                <PhoneNotice text="Календари не выбраны" action="Календари" onAction={props.onOpenCalendars} />
              ) : loading && !sections.length ? (
                <Loading />
              ) : !sections.length ? (
                <PhoneNotice text={props.emptyText} />
              ) : (
                <>
                  <SectionBox
                    title="События"
                    count={String(sections.reduce((n, x) => n + x.rows.length, 0))}
                    action={props.onToggleAll && { label: allChecked ? 'Снять все' : 'Выбрать все', onPress: props.onToggleAll }}
                  />
                  {sections.map((sec) => (
                  <View key={sec.key} style={[styles.box, { borderColor: c.border, backgroundColor: c.panel }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${sec.title}: выбрать все`}
                      onPress={props.onToggleSection ? () => props.onToggleSection!(sec.key) : undefined}
                      style={[styles.head, { backgroundColor: c.text }]}
                    >
                      <Text style={[styles.headText, { color: c.bg }]}>{sec.title}</Text>
                      <Text style={[styles.headText, { color: c.bg }]}>{String(sec.rows.length).padStart(2, '0')}</Text>
                    </Pressable>
                    {sec.rows.map((r) => (
                      <Row key={r.key} row={r} onToggle={props.onToggleRow} onUpdate={props.onUpdate} />
                    ))}
                  </View>
                ))}
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
      {ready ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16, borderTopColor: c.hair, backgroundColor: c.bg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Куда: ${destLabel}`}
            onPress={props.onPickDest}
            style={[styles.destRow, { borderColor: c.border, backgroundColor: c.panel }]}
          >
            <Text style={[styles.destLabel, { color: c.muted }]}>Куда</Text>
            <Text numberOfLines={1} style={[styles.destValue, { color: c.text }]}>{destLabel}</Text>
            <Icon name="chevronDown" size={10} color={c.text} />
          </Pressable>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !selected }}
              disabled={!selected}
              onPress={props.onTransfer}
              style={[styles.button, styles.main, { borderColor: c.text, backgroundColor: c.text }, !selected && styles.faded]}
            >
              <Text style={[styles.buttonText, { color: c.bg }]}>{selected ? `Перенести ${selected}` : 'Перенести'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
});


const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  pastRow: { minHeight: hit(52), paddingHorizontal: px(10), flexDirection: 'row', alignItems: 'center', gap: px(10) },
  stats: { flexDirection: 'row', borderTopWidth: S.hairline },
  stat: { flex: 1, paddingHorizontal: px(10), paddingVertical: px(8), gap: px(2) },
  statN: { fontFamily: fonts.mono600, fontSize: 16 },
  statLabel: { fontFamily: fonts.mono400, fontSize: 8.5, letterSpacing: 0.5 },
  calRow: { minHeight: hit(52), paddingRight: px(8), flexDirection: 'row', alignItems: 'center', gap: px(8), borderTopWidth: S.hairline },
  calMain: { flex: 1, minHeight: hit(52), paddingLeft: px(10), flexDirection: 'row', alignItems: 'center', gap: px(10) },
  calText: { flex: 1, minWidth: 0, gap: px(2) },
  swatch: { width: 10, height: 10 },
  destChip: { maxWidth: 130, flexDirection: 'row', alignItems: 'center', gap: px(4), height: 32 },
  resultRow: { height: hit(40), paddingHorizontal: px(10), flexDirection: 'row', alignItems: 'center', gap: px(10), borderTopWidth: S.hairline },
  split: { flexDirection: 'row', justifyContent: 'space-between', gap: px(8) },
  splitText: { fontFamily: fonts.sans400, fontSize: 11 },
  screen: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },
  body: { marginTop: px(12), gap: px(8) },
  box: { borderWidth: S.hairline, borderRadius: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: px(6) },
  chip: { height: 32, paddingHorizontal: px(10), borderWidth: S.hairline, borderRadius: 8, justifyContent: 'center' },
  chipText: { fontFamily: fonts.sans500, fontSize: 11 },
  head: { height: hit(S.sectionHeader), paddingHorizontal: px(8), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headText: { fontFamily: fonts.sans600, fontSize: 11 },
  row: { minHeight: hit(S.row), paddingHorizontal: px(10), flexDirection: 'row', alignItems: 'center', gap: px(10), borderTopWidth: S.hairline },
  faded: { opacity: 0.4 },
  time: { width: 38, fontFamily: fonts.mono600, fontSize: 11 },
  titleWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: px(5) },
  title: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14 },
  cal: { maxWidth: 96, fontFamily: fonts.mono400, fontSize: 8.5, letterSpacing: 0.4 },
  update: { height: 28, paddingHorizontal: px(8), borderWidth: S.hairline, borderRadius: 8, justifyContent: 'center' },
  updateText: { fontFamily: fonts.sans600, fontSize: 11 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: px(12), paddingHorizontal: px(space.side), gap: px(10), borderTopWidth: S.hairline },
  destRow: { height: hit(40), paddingHorizontal: px(10), borderWidth: S.hairline, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: px(10) },
  destLabel: { fontFamily: fonts.sans400, fontSize: 11 },
  destValue: { flex: 1, fontFamily: fonts.sans600, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: px(8) },
  button: { flex: 1, height: hit(44), borderWidth: S.hairline, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 2 },
  buttonText: { fontFamily: fonts.sans600, fontSize: 13 },
}));
