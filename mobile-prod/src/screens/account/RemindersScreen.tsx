/**
 * Напоминания: включатель и разрешение телефона, правила по умолчанию на примере дела,
 * готовые варианты (добавленные бледные) и своё время. Снизу «Отмена» / «Сохранить».
 * Презентационный экран: черновик — пропсами, окно своего времени и защита выхода — у вызывающего.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { reminderName, reminderStamp } from '@/adapters/account/reminderPreview';
import type { ReminderSpec } from '@/lib/types';
import { Icon, PushButton, SectionBox, size as S, type as T, useTheme } from '@/ui';
import { AccountPage, MenuCard, MenuRow, MenuSwitch } from './components/AccountMenu';
import { accountText } from './components/accountTheme';
import type { PageInsets } from './components/AccountPage';
import { OptionGrid } from './components/OptionGrid';
import { SaveBar } from './components/SaveBar';
import { spacing, radius, controlSize } from '@/ui/tokens';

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

/** Окно для правки правила: минуты и часы — «до начала», дни и месяцы (M1) — «дни» */
function editRule(spec: ReminderSpec): CustomRule {
  return spec.startsWith('m') ? 'before' : 'days';
}

type StatusProps = Pick<RemindersScreenProps, 'permission' | 'onPermission' | 'onEnabled'> & { enabled: boolean };

const Status = memo(function Status({ enabled, permission, onPermission, onEnabled }: StatusProps) {
  const { c } = useTheme();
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
    <>
      <MenuCard>
        <MenuSwitch first label="Напоминать о делах" value={enabled} onChange={onEnabled} />
        {enabled && permission ? (
          <MenuRow
            label={statusText}
            onPress={loading ? undefined : onPermission}
            right={loading ? <ActivityIndicator size="small" color={c.muted} /> : denied ? <Icon name="bell" size={16} color={c.red} /> : <Icon name="check" size={14} color={c.success} />}
          />
        ) : null}
      </MenuCard>
      {enabled && denied ? <PushButton kind="primary" label={action} disabled={!onPermission} onPress={onPermission} /> : null}
    </>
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
  const { c } = useTheme();
  const example = EXAMPLE[kind];
  const rules = block.rules.map((r) => ({ spec: r.spec, name: reminderName(r.spec), stamp: reminderStamp(kind, r.spec) }));
  const hasLate = rules.some((r) => r.stamp === AFTER_START);
  const presetRows: ReminderPresetItem[][] = [];
  for (let i = 0; i < block.presets.length; i += COLUMNS) presetRows.push(block.presets.slice(i, i + COLUMNS));
  return (
    <SectionBox title={kind === 'timed' ? 'Дела со временем' : 'Дела на весь день'} count={`${rules.length} / ${MAX_RULES}`} style={styles.fit}>
      <View style={[styles.rule, styles.example, { backgroundColor: c.alt }]}>
        <Text numberOfLines={1} style={[T.rowMeta, styles.grow, { color: c.muted }]}>{`пример: ${example.title}`}</Text>
        <Text style={[T.rowMeta, { color: c.text }]}>{example.at}</Text>
      </View>
      {rules.length ? (
        rules.map((r) => (
          <View key={r.spec} style={[styles.rule, { borderTopColor: c.hair, backgroundColor: c.panel }]}>
            <Pressable
              accessible
              accessibilityRole={onCustom ? 'button' : undefined}
              accessibilityLabel={`${onCustom ? 'Изменить: ' : ''}${r.name}. В примере: ${r.stamp}`}
              disabled={!onCustom}
              onPress={() => onCustom?.(kind, editRule(r.spec), r.spec)}
              style={styles.ruleBody}
            >
              <Text style={[accountText.rowLabel, styles.grow, { color: c.text }]}>{r.name}</Text>
              <Text style={[T.rowMeta, { color: r.stamp === AFTER_START ? c.red : c.muted }]}>{r.stamp}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Убрать: ${r.name}`}
              accessibilityState={{ disabled: !onRemove }}
              disabled={!onRemove}
              onPress={() => onRemove?.(kind, r.spec)}
              style={styles.remove}
            >
              <Icon name="close" size={14} color={c.muted} />
            </Pressable>
          </View>
        ))
      ) : (
        <View style={[styles.rule, styles.ruleBody, { borderTopColor: c.hair, backgroundColor: c.panel }]}>
          <Text style={[accountText.rowLabel, styles.grow, { color: c.muted }]}>Без напоминаний</Text>
        </View>
      )}
      {hasLate ? (
        <Text style={[T.rowMeta, styles.late, { color: c.red, backgroundColor: c.panel }]}>такое напоминание будет пропущено</Text>
      ) : null}
      <View style={[styles.presets, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
        {presetRows.map((row) => (
          <View key={row[0].key} style={styles.presetRow}>
            {row.map((p) => {
              const name = reminderName(p.key);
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
                  style={[styles.preset, { borderColor: disabled ? c.hair : c.border }]}
                >
                  <Text numberOfLines={2} style={[T.small, styles.presetText, { color: disabled ? c.muted : c.text }]}>{name}</Text>
                </Pressable>
              );
            })}
            {Array.from({ length: COLUMNS - row.length }, (_, i) => (
              <View key={`empty-${i}`} style={styles.presetEmpty} />
            ))}
          </View>
        ))}
      </View>
      {block.full ? null : (
        <MenuRow label="Своё время" name="Добавить своё время" onPress={onCustom ? () => onCustom(kind, kind === 'timed' ? 'before' : 'days') : undefined} />
      )}
    </SectionBox>
  );
});

export const RemindersScreen = memo(function RemindersScreen(props: RemindersScreenProps) {
  const styles = useStyles();
  const { timed, allDay, canSave, initialTab = 'timed', insets = NO_INSETS, onBack, onRemove, onAdd, onCustom, onCancel, onSave } = props;
  const { enabled = true, permission, onPermission, onEnabled } = props;
  const { c } = useTheme();
  const [tab, setTab] = useState<ReminderKind>(initialTab);

  if (permission === 'web') {
    return (
      <AccountPage title="Напоминания" insets={insets} onBack={onBack}>
        <View style={[styles.web, { borderColor: c.border, backgroundColor: c.panel }]}>
          <Icon name="bell" size={18} color={c.text} />
          <Text style={[T.rowTitle, styles.grow, { color: c.text }]}>Работают в приложении на iOS и Android</Text>
        </View>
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
      <OptionGrid options={TABS} value={tab} onChange={setTab} />
      <Block kind={tab} block={tab === 'timed' ? timed : allDay} onRemove={onRemove} onAdd={onAdd} onCustom={onCustom} />
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  fit: { flexShrink: 0 },
  grow: { flex: 1, minWidth: 0 },
  web: { minHeight: hit(S.row), borderRadius: radius.control, borderWidth: S.border, padding: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  rule: { minHeight: hit(S.row), borderTopWidth: S.hairline, flexDirection: 'row', alignItems: 'center' },
  example: { minHeight: px(controlSize[28]), borderTopWidth: 0, paddingHorizontal: px(spacing[8]), gap: px(spacing[8]) },
  ruleBody: { flex: 1, minWidth: 0, minHeight: hit(S.row), paddingLeft: px(spacing[8]), paddingVertical: px(spacing[4]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  remove: { width: hit(controlSize[40]), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  late: { paddingHorizontal: px(spacing[8]), paddingBottom: px(spacing[8]) },
  presets: { gap: px(spacing[5]), padding: px(spacing[7]), borderTopWidth: S.hairline },
  presetRow: { flexDirection: 'row', gap: px(spacing[5]) },
  preset: { flex: 1, minWidth: 0, minHeight: hit(controlSize[40]), borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[2], alignItems: 'center', justifyContent: 'center' },
  presetEmpty: { flex: 1, minWidth: 0 },
  presetText: { fontSize: 9, letterSpacing: 0, lineHeight: 12, textAlign: 'center' },
}));
