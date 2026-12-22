import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useShallow } from 'zustand/react/shallow';
import { remindersProps, withRule, withoutRule, type RemindersDraft } from '@/adapters/account/reminders';
import { reminderName, reminderStamp } from '@/adapters/account/reminderPreview';
import { parse, specD, specM, specMonth } from '@/lib/remind';
import { useStore } from '@/lib/store';
import type { ReminderSpec } from '@/lib/types';
import { AccountDialog } from '@/screens/account/components/AccountDialog';
import { OptionGrid } from '@/screens/account/components/OptionGrid';
import { WideButton } from '@/screens/account/components/WideButton';
import { TimeWheel } from '@/screens/editors/components/TimeWheel';
import { fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { RemindersScreen, type CustomRule, type ReminderKind } from '@/screens/account/RemindersScreen';
import { useInsets } from '../common';
import { backToProfile } from './back';
import { useReminderPermission } from './useReminderPermission';

type Custom = { kind: ReminderKind; rule: CustomRule; replace?: ReminderSpec };

/**
 * Напоминания по умолчанию для дел со временем и на весь день — черновик до СОХРАНИТЬ.
 * Вкл/выкл напоминаний — в том же черновике. Свои правила — в CustomRuleSheet
 */
export function RemindersContainer() {
  const saved = useStore(useShallow((s): RemindersDraft => ({ timed: s.reminders.timed, allDay: s.reminders.allDay })));
  const savedEnabled = useStore((s) => s.reminders.enabled);
  const { permission, onPermission } = useReminderPermission();
  const navigation = useNavigation();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const insets = useInsets();
  const [draft, setDraft] = useState<RemindersDraft>(saved);
  const [custom, setCustom] = useState<Custom | null>(null);
  const [enabled, setEnabled] = useState(savedEnabled);
  const [asking, setAsking] = useState(false);
  // Действие навигации, прерванное вопросом о несохранённых изменениях
  const pending = useRef<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const leaving = useRef(false);
  const data = useMemo(() => remindersProps(draft, saved), [draft, saved]);
  const canSave = data.canSave || enabled !== savedEnabled;

  useEffect(() => {
    // Нативный свайп iOS beforeRemove не останавливает — при изменениях отключаем его
    navigation.setOptions({ gestureEnabled: !canSave });
    return navigation.addListener('beforeRemove', (e) => {
      if (!canSave || leaving.current) return;
      e.preventDefault();
      pending.current = e.data.action;
      setAsking(true);
    });
  }, [navigation, canSave]);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    setAsking(false);
    if (pending.current) navigation.dispatch(pending.current);
    else backToProfile();
  }, [navigation]);
  const onBack = useCallback(() => {
    if (leaving.current) return;
    pending.current = null;
    if (canSave) setAsking(true);
    else leave();
  }, [canSave, leave]);
  const onStay = useCallback(() => {
    if (leaving.current) return;
    pending.current = null;
    setAsking(false);
  }, []);

  const onAdd = useCallback((kind: ReminderKind, spec: ReminderSpec) => setDraft((d) => ({ ...d, [kind]: withRule(d[kind], spec) })), []);
  const onRemove = useCallback((kind: ReminderKind, spec: ReminderSpec) => setDraft((d) => ({ ...d, [kind]: withoutRule(d[kind], spec) })), []);
  const onCustom = useCallback(
    (kind: ReminderKind, rule: CustomRule, replace?: ReminderSpec) => setCustom({ kind, rule, replace }),
    [],
  );
  const onCloseCustom = useCallback(() => setCustom(null), []);
  const onApplyCustom = useCallback(
    (spec: ReminderSpec) => {
      if (!custom) return;
      const { kind, replace } = custom;
      setCustom(null);
      // Замена одним обновлением; такое правило уже есть — список не трогаем
      setDraft((d) =>
        d[kind].includes(spec) ? d : { ...d, [kind]: withRule(replace ? withoutRule(d[kind], replace) : d[kind], spec) },
      );
    },
    [custom],
  );
  const onSave = useCallback(() => {
    if (leaving.current) return;
    useStore.getState().setReminders({ enabled, timed: draft.timed, allDay: draft.allDay });
    leave();
  }, [draft, enabled, leave]);

  return (
    <View style={styles.screen}>
      <RemindersScreen
        {...data}
        initialTab={tab === 'allDay' ? 'allDay' : 'timed'}
        canSave={canSave}
        enabled={enabled}
        onEnabled={setEnabled}
        permission={permission}
        onPermission={onPermission}
        insets={insets}
        onBack={onBack}
        onAdd={onAdd}
        onRemove={onRemove}
        onCustom={onCustom}
        onCancel={onBack}
        onSave={onSave}
      />
      {custom ? (
        <CustomRuleSheet
          kind={custom.kind}
          rule={custom.rule}
          replace={custom.replace}
          rules={draft[custom.kind]}
          bottom={insets.bottom}
          onApply={onApplyCustom}
          onClose={onCloseCustom}
        />
      ) : null}
      {asking ? (
        <AccountDialog mode="changes" bottom={insets.bottom} canSave={canSave} onStay={onStay} onDiscard={leave} onSave={onSave} />
      ) : null}
    </View>
  );
}

const MODES: { key: CustomRule; label: string }[] = [
  { key: 'before', label: 'До начала' },
  { key: 'days', label: 'По дням' },
];
const MAX_DAYS = 365;
const STEP = 30;
const LAST_BEFORE = 23 * 60 + 30;

type DayRule = { months: number; days: number; minutes: number };

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function toMinutes(at: string) {
  const [hour, minute] = at.split(':').map(Number);
  return hour * 60 + minute;
}

const daySpec = (d: DayRule): ReminderSpec =>
  d.months > 0 ? specMonth(d.months, hhmm(d.minutes)) : specD(d.days, hhmm(d.minutes));

function daysLabel(n: number) {
  if (n === 0) return 'В день дела';
  const tens = n % 100;
  const ones = n % 10;
  if (tens >= 11 && tens <= 14) return `За ${n} дней`;
  if (ones === 1) return `За ${n} день`;
  return ones >= 2 && ones <= 4 ? `За ${n} дня` : `За ${n} дней`;
}

/** Начальные значения обоих режимов: правимое правило либо ближайшее свободное время */
function initialRule(kind: ReminderKind, rule: CustomRule, rules: readonly ReminderSpec[], replace?: ReminderSpec) {
  const current = replace ? parse(replace) : null;

  let before = 120;
  if (current?.kind === 'm') before = current.min;
  else while (before < LAST_BEFORE && rules.includes(specM(before))) before += STEP;

  let day: DayRule = kind === 'timed' ? { months: 0, days: 0, minutes: 9 * 60 } : { months: 0, days: 1, minutes: 20 * 60 };
  if (current?.kind === 'd') day = { months: 0, days: current.days, minutes: toMinutes(current.at) };
  else if (current?.kind === 'M') day = { months: current.months, days: 0, minutes: toMinutes(current.at) };
  else while (day.minutes >= STEP && rules.includes(daySpec(day))) day = { ...day, minutes: day.minutes - STEP };

  let mode: CustomRule = rule;
  if (kind === 'allDay') mode = 'days';
  else if (current) mode = current.kind === 'm' ? 'before' : 'days';
  return { mode, before, day };
}

type CustomRuleSheetProps = {
  kind: ReminderKind;
  rule: CustomRule;
  replace?: ReminderSpec;
  rules: readonly ReminderSpec[];
  bottom: number;
  onApply: (spec: ReminderSpec) => void;
  onClose: () => void;
};

/** Своё время напоминания: за часы и минуты до начала или по дням */
function CustomRuleSheet({ kind, rule, replace, rules, bottom, onApply, onClose }: CustomRuleSheetProps) {
  const { c, dark } = useTheme();
  const { width } = useWindowDimensions();
  const [initial] = useState(() => initialRule(kind, rule, rules, replace));
  const [mode, setMode] = useState<CustomRule>(initial.mode);
  const [before, setBefore] = useState(initial.before);
  const [day, setDay] = useState<DayRule>(initial.day);

  const isBefore = mode === 'before';
  const isMonth = !isBefore && day.months > 0;
  const spec = isBefore ? specM(before) : daySpec(day);
  const unchanged = spec === replace;
  const duplicate = !unchanged && rules.includes(spec);
  const stamp = reminderStamp(kind, spec);
  const late = stamp === 'После начала';
  const minutes = isBefore ? before : day.minutes;

  let note = `${reminderName(spec)} · ${stamp}`;
  if (duplicate) note = 'Такое время уже выбрано';
  else if (late) note = 'В примере дело начнётся раньше. Напоминание будет пропущено.';

  let caption = 'Время уведомления';
  if (isBefore) caption = 'Часы и минуты до начала';
  else if (isMonth) caption = 'За месяц до дела';

  const shiftDays = (by: number) =>
    setDay((d) => ({ ...d, days: Math.max(0, Math.min(MAX_DAYS, d.days + by)) }));

  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.sheetRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрыть"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#00000099' : '#12141159' }]}
        />
        <ScrollView
          bounces={false}
          style={[styles.sheet, { backgroundColor: c.bg }]}
          contentContainerStyle={{ paddingTop: 12, paddingHorizontal: width <= 365 ? 13 : 18, paddingBottom: 17 + bottom }}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: c.text, fontFamily: fonts.sans600 }]}>
              {replace ? 'Изменить время' : 'Своё время'}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.iconButton}>
              <Text style={[styles.icon, { color: c.text, fontFamily: fonts.sans500 }]}>×</Text>
            </Pressable>
          </View>

          {kind === 'timed' ? (
            <OptionGrid options={MODES} value={mode} onChange={setMode} />
          ) : null}

          {!isBefore && !isMonth ? (
            <View style={styles.days}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="На день меньше"
                accessibilityState={{ disabled: day.days <= 0 }}
                disabled={day.days <= 0}
                onPress={() => shiftDays(-1)}
                style={[styles.dayButton, { backgroundColor: dark ? '#2c2e2e' : '#e7e7e0' }, day.days <= 0 && styles.disabled]}
              >
                <Text style={[styles.icon, { color: c.text, fontFamily: fonts.sans500 }]}>−</Text>
              </Pressable>
              <Text style={[styles.daysLabel, { color: c.text, fontFamily: fonts.sans600 }]}>{daysLabel(day.days)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="На день больше"
                accessibilityState={{ disabled: day.days >= MAX_DAYS }}
                disabled={day.days >= MAX_DAYS}
                onPress={() => shiftDays(1)}
                style={[styles.dayButton, { backgroundColor: dark ? '#2c2e2e' : '#e7e7e0' }, day.days >= MAX_DAYS && styles.disabled]}
              >
                <Text style={[styles.icon, { color: c.text, fontFamily: fonts.sans500 }]}>+</Text>
              </Pressable>
            </View>
          ) : null}

          <Text style={[styles.caption, { color: c.text, fontFamily: fonts.sans600 }]}>{caption}</Text>
          <TimeWheel
            sheet
            key={mode}
            hour={Math.min(23, Math.floor(minutes / 60))}
            minute={minutes % 60}
            step={5}
            onChange={({ hour, minute }) => {
              const next = hour * 60 + minute;
              if (isBefore) setBefore(next);
              else setDay((d) => ({ ...d, minutes: next }));
            }}
          />

          <Text style={[styles.note, { color: duplicate || late ? c.red : c.muted, fontFamily: fonts.sans500 }]}>{note}</Text>
          <WideButton
            style={{ minHeight: 45, borderRadius: 6 }}
            label={replace ? 'Применить' : 'Добавить'}
            disabled={unchanged || duplicate}
            onPress={() => onApply(spec)}
          />
        </ScrollView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flexGrow: 0, maxHeight: '94%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  title: { flex: 1, fontSize: 21, letterSpacing: -0.55 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 18 },
  disabled: { opacity: 0.35 },
  days: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, gap: 10 },
  dayButton: { flex: 1, minHeight: 45, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  daysLabel: { minWidth: 105, fontSize: 14, textAlign: 'center' },
  caption: { fontSize: 14, lineHeight: 18, marginTop: 16, marginBottom: 6 },
  note: { fontSize: 13, lineHeight: 20, textAlign: 'center', marginVertical: 12 },
});
