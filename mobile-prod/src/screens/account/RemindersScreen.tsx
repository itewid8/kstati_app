/**
 * Напоминания: включатель и разрешение телефона, правила по умолчанию на примере дела,
 * готовые варианты (добавленные — зелёные) и своё время. Снизу «Отмена» / «Сохранить».
 * Презентационный экран: черновик — пропсами, окно своего времени и защита выхода — у вызывающего.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { reminderName, reminderStamp } from '@/adapters/account/reminderPreview';
import type { ReminderSpec } from '@/lib/types';
import { Icon, fonts, size as S, useTheme } from '@/ui';
import { AccountPage, Mark } from './components/AccountMenu';
import type { PageInsets } from './components/AccountPage';
import { OptionGrid } from './components/OptionGrid';
import { SaveBar } from './components/SaveBar';

export type ReminderKind = 'timed' | 'allDay';
/** Свои правила: за N минут/часов до начала (только у дел со временем) или за N дней в заданное время */
export type CustomRule = 'before' | 'days';

export type ReminderRuleItem = {
  spec: ReminderSpec;
  /** «За 2 ч до начала», «Накануне в 20:00» */
  label: string;
};

export type ReminderPresetItem = {
  key: ReminderSpec;
  /** «ЗА 15 МИН» */
  label: string;
  /** Уже в списке или список полон — бледный, не нажимается */
  used?: boolean;
};

export type ReminderBlock = {
  rules: ReminderRuleItem[];
  presets: ReminderPresetItem[];
  /** Больше правил не добавить */
  full: boolean;
};

export type RemindersScreenProps = {
  timed: ReminderBlock;
  allDay: ReminderBlock;
  canSave: boolean;
  /** Вкладка при открытии */
  initialTab?: ReminderKind;
  insets?: PageInsets;

  onBack?: () => void;
  onRemove?: (kind: ReminderKind, spec: ReminderSpec) => void;
  onAdd?: (kind: ReminderKind, spec: ReminderSpec) => void;
  /** replace — существующее правило, которое заменит новое */
  onCustom?: (kind: ReminderKind, rule: CustomRule, replace?: ReminderSpec) => void;
  onCancel?: () => void;
  onSave?: () => void;

  /** Напоминать о делах; по умолчанию включено */
  enabled?: boolean;
  /** Разрешение телефона; не передано — строка статуса скрыта */
  permission?: 'allow' | 'ask' | 'blocked' | 'loading' | 'web';
  onPermission?: () => void;
  onEnabled?: (v: boolean) => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

const MAX_RULES = 5;
const COLUMNS = 3;
const NARROW_WIDTH = 365;
/** Так reminderStamp отмечает правило, которое в примере сработало бы после начала */
const AFTER_START = 'После начала';

const TABS: { key: ReminderKind; label: string }[] = [
  { key: 'timed', label: 'Со временем' },
  { key: 'allDay', label: 'Весь день' },
];
const EXAMPLE: Record<ReminderKind, { title: string; at: string }> = {
  timed: { title: 'Встреча клуба', at: '23 дек · 18:30' },
  allDay: { title: 'День рождения Ани', at: '23 дек' },
};

/** Фоны, которых нет в палитре темы */
const SOFT = {
  light: { example: '#e4eefd', preset: '#e7e7e0', added: '#e0f1e5' },
  dark: { example: '#1c2a38', preset: '#2c2e2e', added: '#1f3528' },
};

/** Окно для правки правила: минуты и часы — «до начала», дни и месяцы (M1) — «дни» */
function editRule(spec: ReminderSpec): CustomRule {
  return spec.startsWith('m') ? 'before' : 'days';
}

/** «Накануне в 20:00» → «Накануне» и «20:00» */
function splitName(name: string): { title: string; time: string | null } {
  const at = name.lastIndexOf(' в ');
  return at < 0 ? { title: name, time: null } : { title: name.slice(0, at), time: name.slice(at + 3) };
}

/** Выбор размера: обычный экран или узкий */
function useFit(): (wide: number, narrow: number) => number {
  const { width } = useWindowDimensions();
  return (wide, narrow) => (width <= NARROW_WIDTH ? narrow : wide);
}

type StatusProps = Pick<RemindersScreenProps, 'permission' | 'onPermission' | 'onEnabled'> & { enabled: boolean };

const Status = memo(function Status({ enabled, permission, onPermission, onEnabled }: StatusProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const fit = useFit();
  const loading = permission === 'loading';
  const denied = permission === 'ask' || permission === 'blocked';
  const statusText =
    permission === 'allow'
      ? 'Уведомления разрешены'
      : permission === 'ask'
        ? 'Нужно разрешение телефона'
        : permission === 'blocked'
          ? 'Уведомления запрещены'
          : 'Проверяем разрешение…';
  const action = permission === 'ask' ? 'Разрешить уведомления' : 'Открыть настройки телефона';
  return (
    <View style={[styles.status, { borderBottomColor: c.hair }]}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Напоминать о делах"
        accessibilityState={{ checked: enabled, disabled: !onEnabled }}
        disabled={!onEnabled}
        onPress={() => onEnabled?.(!enabled)}
        style={styles.switchRow}
      >
        <Text style={[styles.title, styles.grow, { color: c.text, fontSize: fit(15, 14) }]}>Напоминать о делах</Text>
        <View style={[styles.track, { backgroundColor: enabled ? c.success : c.muted, alignItems: enabled ? 'flex-end' : 'flex-start' }]}>
          <View style={styles.thumb} />
        </View>
      </Pressable>
      {!enabled ? <Text style={[styles.note, { color: c.muted }]}>Уведомления о делах выключены. Выбранное время сохранится.</Text> : null}
      {enabled && permission ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={statusText}
          accessibilityState={{ disabled: loading || !onPermission, busy: loading }}
          disabled={loading || !onPermission}
          onPress={onPermission}
          style={styles.permissionRow}
        >
          <View style={styles.statusIcon}>
            {loading ? (
              <ActivityIndicator size="small" color={c.muted} />
            ) : denied ? (
              <Mark name="bell" size={16} color={c.red} />
            ) : (
              <Icon name="check" size={16} color={c.success} />
            )}
          </View>
          <Text style={[styles.note, styles.grow, { color: c.muted }]}>{statusText}</Text>
          {loading ? null : <Mark name="next" size={16} color={c.muted} />}
        </Pressable>
      ) : null}
      {enabled && denied ? (
        <>
          <Text style={[styles.note, { color: c.muted }]}>
            {permission === 'ask'
              ? 'Разрешите «Кстати» показывать уведомления о делах на этом телефоне.'
              : 'Пока доступ закрыт, напоминания не придут. Время можно настроить заранее.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action}
            accessibilityState={{ disabled: !onPermission }}
            disabled={!onPermission}
            onPress={onPermission}
            style={[styles.permissionButton, { backgroundColor: c.text }]}
          >
            <Text style={[styles.medium, { color: c.bg, fontSize: 14 }]}>{action}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
});

type BlockProps = {
  kind: ReminderKind;
  block: ReminderBlock;
  onRemove?: RemindersScreenProps['onRemove'];
  onAdd?: RemindersScreenProps['onAdd'];
  onCustom?: RemindersScreenProps['onCustom'];
};

const Block = memo(function Block({ kind, block, onRemove, onAdd, onCustom }: BlockProps) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const fit = useFit();
  const soft = dark ? SOFT.dark : SOFT.light;
  const example = EXAMPLE[kind];
  const rules = block.rules.map((r) => ({ spec: r.spec, name: reminderName(r.spec), stamp: reminderStamp(kind, r.spec) }));
  const hasLate = rules.some((r) => r.stamp === AFTER_START);
  const presetRows: ReminderPresetItem[][] = [];
  for (let i = 0; i < block.presets.length; i += COLUMNS) presetRows.push(block.presets.slice(i, i + COLUMNS));
  return (
    <>
      <View style={[styles.card, { marginTop: fit(14, 10), backgroundColor: c.panel, borderColor: c.hair }]}>
        <View style={[styles.example, { paddingHorizontal: fit(12, 10), backgroundColor: soft.example }]}>
          <View style={[styles.exampleBar, { backgroundColor: c.accent }]} />
          <Text numberOfLines={1} style={[styles.title, styles.grow, { color: c.text, fontSize: fit(15, 14) }]}>
            <Text style={[styles.exampleMark, { color: c.accent }]}>{'Пример · '}</Text>
            {example.title}
          </Text>
          <Text style={[styles.mono, { color: c.text, fontSize: fit(12, 11), letterSpacing: -0.35 }]}>{example.at}</Text>
        </View>
        {rules.length ? (
          rules.map((r) => (
            <View key={r.spec} style={[styles.rule, { marginLeft: fit(11, 9), borderTopColor: c.hair }]}>
              <Pressable
                accessible
                accessibilityRole={onCustom ? 'button' : undefined}
                accessibilityLabel={`${onCustom ? 'Изменить: ' : ''}${r.name}. В примере: ${r.stamp}`}
                disabled={!onCustom}
                onPress={() => onCustom?.(kind, editRule(r.spec), r.spec)}
                style={styles.ruleBody}
              >
                <Text style={[styles.medium, styles.grow, { color: c.text, fontSize: fit(14, 13) }]}>{splitName(r.name).title}</Text>
                <Text style={[styles.mono, { color: r.stamp === AFTER_START ? c.red : c.muted, fontSize: fit(12, 11), letterSpacing: -0.35 }]}>{r.stamp}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Убрать: ${r.name}`}
                accessibilityState={{ disabled: !onRemove }}
                disabled={!onRemove}
                onPress={() => onRemove?.(kind, r.spec)}
                style={styles.remove}
              >
                <Icon name="close" size={16} color={c.muted} />
              </Pressable>
            </View>
          ))
        ) : (
          <View style={[styles.rule, { paddingHorizontal: fit(12, 10), borderTopColor: c.hair }]}>
            <Text style={[styles.medium, styles.grow, { color: c.muted, fontSize: fit(14, 13) }]}>Без напоминаний по умолчанию</Text>
          </View>
        )}
      </View>
      {hasLate ? (
        <Text style={[styles.note, styles.below, { color: c.red }]}>
          В этом примере время позже начала. Такое напоминание будет пропущено.
        </Text>
      ) : null}

      <View style={[styles.headingRow, { marginTop: fit(16, 12), marginBottom: fit(8, 5) }]}>
        <Text accessibilityRole="header" style={[styles.heading, styles.grow, { color: c.text, fontSize: fit(17, 16) }]}>
          Добавить
        </Text>
        <Text style={[styles.mono, { color: c.muted, fontSize: 12 }]}>{`${rules.length} из ${MAX_RULES}`}</Text>
      </View>
      <View style={styles.presets}>
        {presetRows.map((row) => (
          <View key={row[0].key} style={styles.presetRow}>
            {row.map((p) => {
              const name = reminderName(p.key);
              const { title, time } = splitName(name);
              const added = rules.some((r) => r.spec === p.key);
              const disabled = added || block.full || !onAdd;
              return (
                <Pressable
                  key={p.key}
                  accessibilityRole="button"
                  accessibilityLabel={added ? `Уже добавлено: ${name}` : `Добавить: ${name}`}
                  accessibilityState={{ disabled, selected: added }}
                  disabled={disabled}
                  onPress={() => onAdd?.(kind, p.key)}
                  style={[
                    styles.preset,
                    { minHeight: fit(50, 46), backgroundColor: added ? soft.added : soft.preset, opacity: block.full && !added ? 0.45 : 1 },
                  ]}
                >
                  <View style={styles.presetCheck}>
                    <Text numberOfLines={2} style={[styles.presetText, { color: added ? c.success : c.text, fontSize: fit(13, 12) }]}>
                      {title}
                    </Text>
                    {added ? <Icon name="check" size={12} color={c.success} /> : null}
                  </View>
                  {time ? <Text style={[styles.mono, { color: added ? c.success : c.text, fontSize: 12 }]}>{time}</Text> : null}
                </Pressable>
              );
            })}
            {Array.from({ length: COLUMNS - row.length }, (_, i) => (
              <View key={`empty-${i}`} style={styles.presetEmpty} />
            ))}
          </View>
        ))}
      </View>
      {block.full ? (
        <Text style={[styles.note, styles.below, { color: c.muted }]}>
          Все пять напоминаний выбраны. Нажмите на время, чтобы его изменить.
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Добавить своё время"
          accessibilityState={{ disabled: !onCustom }}
          disabled={!onCustom}
          onPress={() => onCustom?.(kind, kind === 'timed' ? 'before' : 'days')}
          style={[styles.custom, { marginTop: fit(5, 1) }]}
        >
          <Icon name="plus" size={16} color={c.accent} />
          <Text style={[styles.medium, { color: c.accent, fontSize: 14 }]}>Своё время</Text>
        </Pressable>
      )}
      <Text style={[styles.note, styles.below, { color: c.muted }]}>
        Эти правила действуют, если у дела нет личных или групповых напоминаний.
      </Text>
    </>
  );
});

export const RemindersScreen = memo(function RemindersScreen(props: RemindersScreenProps) {
  const styles = useStyles();
  const { timed, allDay, canSave, initialTab = 'timed', insets = NO_INSETS, onBack, onRemove, onAdd, onCustom, onCancel, onSave } = props;
  const { enabled = true, permission, onPermission, onEnabled } = props;
  const { c } = useTheme();
  const fit = useFit();
  const [tab, setTab] = useState<ReminderKind>(initialTab);

  if (permission === 'web') {
    return (
      <AccountPage title="Напоминания" insets={insets} onBack={onBack}>
        <Text style={[styles.webText, { color: c.text, fontSize: fit(15, 14) }]}>
          Напоминания о делах приходят в приложении «Кстати» на iOS и Android. Настроить их можно там же.
        </Text>
      </AccountPage>
    );
  }

  return (
    <AccountPage
      title="Напоминания"
      insets={insets}
      onBack={onBack}
      footer={<SaveBar canSave={canSave} onCancel={onCancel} onSave={onSave} bottomInset={insets.bottom} />}
    >
      <Status enabled={enabled} permission={permission} onPermission={onPermission} onEnabled={onEnabled} />
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: c.text, fontSize: fit(17, 16), marginTop: fit(16, 12), marginBottom: fit(8, 5) }]}
      >
        По умолчанию
      </Text>
      <OptionGrid options={TABS} value={tab} onChange={setTab} />
      <Block kind={tab} block={tab === 'timed' ? timed : allDay} onRemove={onRemove} onAdd={onAdd} onCustom={onCustom} />
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.sans500 },
  title: { fontFamily: fonts.sans600 },
  mono: { fontFamily: fonts.mono500 },
  heading: { fontFamily: fonts.sans600, letterSpacing: -0.45 },
  note: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  below: { marginTop: px(8) },
  webText: { fontFamily: fonts.sans500, lineHeight: 21 },
  status: { marginTop: -px(4), paddingBottom: px(6), borderBottomWidth: S.hairline },
  switchRow: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(10) },
  track: { width: 44, height: 26, borderRadius: 6, paddingHorizontal: 4, justifyContent: 'center' },
  thumb: { width: 18, height: 18, borderRadius: 3, backgroundColor: '#ffffff' },
  permissionRow: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(7) },
  statusIcon: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  permissionButton: { minHeight: hit(45), marginTop: px(10), marginBottom: px(6), paddingHorizontal: px(12), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 9, borderWidth: S.hairline, overflow: 'hidden' },
  example: { minHeight: hit(48), flexDirection: 'row', alignItems: 'center', gap: px(8) },
  exampleBar: { position: 'absolute', left: 0, top: 8, bottom: 8, borderRadius: 1.5, width: 3 },
  exampleMark: { fontFamily: fonts.sans500, fontSize: 12 },
  rule: { minHeight: hit(49), borderTopWidth: S.hairline, flexDirection: 'row', alignItems: 'center' },
  ruleBody: { flex: 1, minWidth: 0, minHeight: hit(48), paddingVertical: px(4), flexDirection: 'row', alignItems: 'center', gap: px(8) },
  remove: { width: hit(44), minHeight: hit(44), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: px(8) },
  presets: { gap: 6 },
  presetRow: { flexDirection: 'row', gap: 6 },
  preset: { flex: 1, minWidth: 0, paddingHorizontal: 1, gap: 2, paddingVertical: px(4), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  presetEmpty: { flex: 1, minWidth: 0 },
  presetText: { flexShrink: 1, fontFamily: fonts.sans500, textAlign: 'center' },
  presetCheck: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  custom: { minHeight: hit(45), paddingHorizontal: px(12), alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: px(6) },
}));
