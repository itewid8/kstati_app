/**
 * Напоминания по умолчанию — для дел со временем и для дел на весь день: список правил («×» — убрать),
 * готовые варианты (добавленные — бледные) и свои правила. Снизу ОТМЕНА / СОХРАНИТЬ.
 * Презентационный экран: черновик — пропсами, окна своих правил — у вызывающего.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { toISODate } from '@/lib/dates';
import { moment, momentText } from '@/lib/remind';
import type { ReminderSpec } from '@/lib/types';
import { SectionBox, fonts, size as S, useTheme } from '@/ui';
import { ChipGrid, type ChipItem } from '../editors/components/ChipGrid';
import { AccountPage, type PageInsets } from './components/AccountPage';
import { AccountRow } from './components/AccountRow';
import { accountText } from './components/accountTheme';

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
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

const TITLE: Record<ReminderKind, string> = { timed: 'Дела со временем', allDay: 'Дела на весь день' };
const TAB_LABEL: Record<ReminderKind, string> = { timed: 'Со временем', allDay: 'Весь день' };
const TABS: readonly ReminderKind[] = ['timed', 'allDay'];
const EXAMPLE: Record<ReminderKind, string> = {
  timed: 'Пример: встреча завтра в 15:00',
  allDay: 'Пример: событие завтра на весь день',
};

/** Когда сработает правило для примера на завтра */
function exampleText(kind: ReminderKind, spec: ReminderSpec): string | null {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const at = moment(spec, toISODate(day), kind === 'timed' ? '15:00' : null);
  return at ? momentText(at) : null;
}

/** Окно для правки правила; для месяцев окна нет — только удаление */
function editRule(spec: ReminderSpec): CustomRule | null {
  if (spec.startsWith('m')) return 'before';
  if (spec.startsWith('d')) return 'days';
  return null;
}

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
  const chips: ChipItem<ReminderSpec>[] = block.presets.map((p) => ({ key: p.key, label: p.label, state: p.used ? 'used' : 'normal' }));
  const custom = (rule: CustomRule) => (onCustom && !block.full ? () => onCustom(kind, rule) : undefined);
  return (
    <SectionBox title={TITLE[kind]} count={String(block.rules.length)}>
      {block.rules.length ? (
        <View style={[styles.example, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
          <Text style={[styles.note, { color: c.muted }]}>{EXAMPLE[kind]}</Text>
        </View>
      ) : null}
      {block.rules.length ? (
        block.rules.map((r) => {
          const rule = editRule(r.spec);
          const example = exampleText(kind, r.spec);
          const edit = rule && onCustom ? () => onCustom(kind, rule, r.spec) : undefined;
          return (
            <View key={r.spec} style={[styles.rule, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
              <Pressable
                accessible
                accessibilityRole={edit ? 'button' : undefined}
                accessibilityLabel={`${edit ? 'Изменить: ' : ''}${r.label}${example ? `. В примере: ${example}` : ''}`}
                disabled={!edit}
                onPress={edit}
                style={styles.ruleBody}
              >
                <Text style={[accountText.rowLabel, { color: c.text }]}>{r.label}</Text>
                {example ? <Text style={[styles.note, { color: c.muted }]}>{example}</Text> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Убрать: ${r.label}`}
                onPress={onRemove ? () => onRemove(kind, r.spec) : undefined}
                style={styles.remove}
              >
                <Text style={[styles.removeSign, { color: c.muted }]}>×</Text>
              </Pressable>
            </View>
          );
        })
      ) : (
        <View style={[styles.rule, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
          <Text style={[accountText.rowLabel, { color: c.muted }]}>Не напоминать</Text>
        </View>
      )}
      <View style={[styles.presets, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
        <ChipGrid items={chips} columns={2} weight="medium" onPress={onAdd ? (spec) => onAdd(kind, spec) : undefined} />
      </View>
      {kind === 'timed' ? <AccountRow label="Своё: за … до начала" onPress={custom('before')} /> : null}
      <AccountRow label="Своё: за … дней в …" onPress={custom('days')} />
    </SectionBox>
  );
});

export const RemindersScreen = memo(function RemindersScreen(props: RemindersScreenProps) {
  const styles = useStyles();
  const { timed, allDay, canSave, initialTab = 'timed', insets = NO_INSETS, onBack, onRemove, onAdd, onCustom, onCancel, onSave } = props;
  const { c } = useTheme();
  const [tab, setTab] = useState<ReminderKind>(initialTab);
  const blocks: Record<ReminderKind, ReminderBlock> = { timed, allDay };
  return (
    <AccountPage caption="Настройки" title="Напоминания" insets={insets} onBack={onBack} save={{ canSave, onCancel, onSave }}>
      <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: c.hair }]}>
        {TABS.map((kind) => {
          const selected = kind === tab;
          const count = blocks[kind].rules.length;
          return (
            <Pressable
              key={kind}
              accessibilityRole="tab"
              accessibilityLabel={`${TAB_LABEL[kind]}, правил: ${count}`}
              accessibilityState={{ selected }}
              onPress={() => setTab(kind)}
              style={[styles.tab, { backgroundColor: selected ? c.text : c.panel }]}
            >
              <Text numberOfLines={1} style={[accountText.rowLabel, { color: selected ? c.panel : c.text }]}>
                {`${TAB_LABEL[kind]} · ${count}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Block kind={tab} block={blocks[tab]} onRemove={onRemove} onAdd={onAdd} onCustom={onCustom} />
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  tabs: { borderRadius: 9, overflow: 'hidden', flexDirection: 'row', borderWidth: S.hairline },
  tab: { flex: 1, minWidth: 0, minHeight: hit(44), paddingHorizontal: px(6), alignItems: 'center', justifyContent: 'center' },
  example: { paddingHorizontal: px(8), paddingVertical: px(6), borderTopWidth: S.hairline },
  note: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  rule: { minHeight: hit(S.row), paddingLeft: px(8), borderTopWidth: S.hairline, flexDirection: 'row', alignItems: 'center', gap: px(8) },
  ruleBody: { flex: 1, minWidth: 0, minHeight: hit(44), paddingVertical: px(4), justifyContent: 'center' },
  remove: { width: hit(44), minHeight: hit(44), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  removeSign: { fontFamily: fonts.sans400, fontSize: 16 },
  presets: { padding: px(6), borderTopWidth: S.hairline },
}));
