import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CATEGORY_LABEL, type GroupCategory } from '@/lib/types';
import { fonts, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { GroupFrame, GroupLead } from './GroupFrame';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type AccessRow = { id: string; title: string; detail: string; done: boolean; only: boolean };
export type FrameProps = {
  title: string; insets: { top: number; bottom: number }; onBack?: () => void; onCancel?: () => void;
  submit: string; onSubmit?: () => void; disabled?: boolean; busy?: boolean; status?: string; revealError?: boolean; children: ReactNode;
};
export type ReviewProps = {
  insets: FrameProps['insets']; creating: boolean; name: string; category: GroupCategory; count: number;
  onChoice: (choice: AccessChoice) => void;
  initial: AccessChoice; rows: readonly AccessRow[]; busy: boolean; error: string | null;
  onBack: () => void; onCancel: () => void; onConfirm: (choice: AccessChoice) => void;
};

const ICON = {
  group: 'M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM16 4a3.6 3.6 0 0 1 0 7m1 4a5 5 0 0 1 5 5v1',
  checkbox: 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18m-13 6 3 3 5-6',
  chevron: 'm9 5 7 7-7 7',
  heart: 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  check: 'm4 12 5 5 11-11',
};

const MODES = [
  { selectOnly: true, title: 'Только выбранные', hint: 'Дела, которые вы отметите или создадите в этой группе.' },
  { selectOnly: false, title: 'Все, кроме скрытых', hint: 'Прежние и новые дела, включая выполненные. Отдельные дела можно скрыть.' },
];

function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  return units >= 2 && units <= 4 ? few : many;
}

function isVisible(row: AccessRow, { selectOnly, marks }: AccessChoice): boolean {
  return !row.only && (Object.prototype.hasOwnProperty.call(marks, row.id) ? !!marks[row.id] : !selectOnly);
}

/** Отметка, совпадающая с режимом, не хранится. Дела «Только я» не меняются. */
function withMarks(choice: AccessChoice, rows: readonly AccessRow[], value: boolean): AccessChoice {
  const marks = { ...choice.marks };
  for (const row of rows) {
    if (row.only) continue;
    if (value === !choice.selectOnly) delete marks[row.id];
    else marks[row.id] = value;
  }
  return { ...choice, marks };
}

function Icon({ d, color, size = 22 }: { d: string; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={d} stroke={color} strokeWidth={d === ICON.check ? 2.6 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

type PickerProps = Pick<ReviewProps, 'insets' | 'creating' | 'name' | 'rows' | 'initial'> & {
  onBack: () => void;
  onApply: (choice: AccessChoice) => void;
};

function AccessPicker({ insets, creating, name, rows, initial, onBack, onApply }: PickerProps) {
  const { c } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const [draft, setDraft] = useState(initial);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  const available = rows.filter((row) => !row.only);
  const selected = rows.filter((row) => isVisible(row, draft)).length;
  const allSelected = available.length > 0 && selected === available.length;
  const sections = [
    { title: 'Предстоящие', items: rows.filter((row) => !row.done) },
    { title: 'Выполненные', items: rows.filter((row) => row.done) },
  ].filter((section) => section.items.length > 0);

  return (
    <GroupFrame
      key="picker"
      title="Выбор дел"
      insets={insets}
      onBack={onBack}
      status={`Выбрано ${selected} из ${rows.length}`}
      submit="Применить"
      onSubmit={() => onApply(draft)}
    >
      <GroupLead>
        {`Отметьте дела для группы «${name}». ${creating ? 'Дела увидят те, кого вы пригласите.' : 'Участники увидят их после вашего вступления.'}`}
      </GroupLead>
      {available.length > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setDraft((prev) => withMarks(prev, rows, !allSelected))}
          style={styles.bulk}
        >
          <Text style={[styles.bulkText, { color: c.accent }]}>
            {allSelected ? 'Снять все отметки' : 'Выбрать все доступные'}
          </Text>
        </Pressable>
      )}
      {sections.map((section, i) => (
        <View key={section.title}>
          <Text accessibilityRole="header" style={[styles.question, narrow && styles.questionNarrow, i === 0 && styles.first, { color: c.text }]}>{section.title}</Text>
          {section.items.map((row, index) => {
            const checked = isVisible(row, draft);
            return (
              <Pressable
                key={row.id}
                accessibilityRole="checkbox"
                accessibilityLabel={[row.title, row.detail, row.only ? 'Только я' : ''].filter(Boolean).join(', ')}
                accessibilityState={{ checked, disabled: row.only }}
                aria-checked={checked}
                aria-disabled={row.only}
                disabled={row.only}
                onPress={() => setDraft((prev) => withMarks(prev, [row], !isVisible(row, prev)))}
                style={[styles.row, narrow && styles.rowNarrow, styles.taskRow, index > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}
              >
                {row.only ? (
                  <Icon d={ICON.lock} color={c.muted} size={21} />
                ) : (
                  <View style={[styles.box, { borderColor: checked ? c.accent : c.muted }, checked && { backgroundColor: c.accent }]}>
                    {checked && <Icon d={ICON.check} color={c.bg} size={16} />}
                  </View>
                )}
                <View style={styles.grow}>
                  <View style={styles.taskName}>
                    {row.done && <Icon d={ICON.check} color={c.success} size={16} />}
                    <Text style={[styles.rowTitle, styles.rowTitleNarrow, { flexShrink: 1, color: c.text }]}>{row.title}</Text>
                  </View>
                  <Text style={[styles.hint, narrow && styles.hintNarrow, { color: c.muted }]}>
                    {[row.detail, row.only && 'Только я'].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </GroupFrame>
  );
}

export function GroupAccess(props: ReviewProps) {
  const { insets, creating, name, category, count, rows, busy, error, onBack, onCancel, onConfirm } = props;
  const { c, scheme } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const { initial: choice, onChoice: setChoice } = props;
  const [step, setStep] = useState<'access' | 'picker'>('access');
  const [confirming, setConfirming] = useState(false);

  if (step === 'picker') {
    return (
      <AccessPicker
        insets={insets}
        creating={creating}
        name={name}
        rows={rows}
        initial={choice}
        onBack={() => setStep('access')}
        onApply={(next) => {
          setChoice(next);
          setStep('access');
        }}
      />
    );
  }

  const visible = rows.filter((row) => isVisible(row, choice));
  const selected = visible.length;
  const done = visible.filter((row) => row.done).length;
  const submit = creating ? 'Создать группу' : 'Вступить в группу';
  const members = creating ? 'Сначала только вы' : `${count} ${plural(count, 'участник', 'участника', 'участников')}`;
  const selectionHint = done > 0
    ? `В том числе ${done} ${plural(done, 'выполненное', 'выполненных', 'выполненных')}`
    : selected > 0 ? 'Изменить выбор' : 'Посмотреть и выбрать дела';
  const summary = selected > 0
    ? `${creating ? 'После приглашения участники увидят' : 'Участники сразу увидят'} ${selected} ${plural(selected, 'дело', 'дела', 'дел')}.${done ? ' Из них выполнено ' + done + '.' : ''}`
    : '';

  const confirm = () => {
    if (busy) return;
    setConfirming(false);
    onConfirm(choice);
  };
  const handleSubmit = () => {
    if (busy) return;
    if (choice.selectOnly) confirm();
    else setConfirming(true);
  };

  return (
    <GroupFrame
      key="access"
      title="Доступ к делам"
      insets={insets}
      onBack={onBack}
      onCancel={onCancel}
      submit={submit}
      onSubmit={handleSubmit}
      disabled={busy}
      busy={busy}
      revealError={!!error}
    >
      <View style={[styles.group, narrow && styles.groupNarrow, { backgroundColor: c.alt }]}>
        <View style={[styles.flag, { backgroundColor: c.accentSoft }]}>
          <Icon d={ICON.group} color={c.accent} size={21} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.groupName, { color: c.text }]}>{name}</Text>
          <Text style={[styles.meta, { color: c.muted }]}>{`${CATEGORY_LABEL[category]} · ${members}`}</Text>
        </View>
      </View>

      <Text accessibilityRole="header" style={[styles.question, narrow && styles.questionNarrow, { color: c.text }]}>
        {creating ? 'Что увидят приглашённые?' : 'Что увидят участники?'}
      </Text>
      <View accessibilityRole="radiogroup">
        {MODES.map((mode, index) => {
          const checked = choice.selectOnly === mode.selectOnly;
          return (
            <Pressable
              key={mode.title}
              accessibilityRole="radio"
              accessibilityLabel={`${mode.title}. ${mode.hint}`}
              accessibilityState={{ checked, disabled: busy }}
              aria-checked={checked}
              disabled={busy}
              onPress={() => setChoice({ ...choice, selectOnly: mode.selectOnly })}
              style={[styles.row, narrow && styles.rowNarrow, index > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}
            >
              <View style={[styles.radio, { borderColor: checked ? c.accent : c.muted, borderWidth: checked ? 2 : 1.5 }]}>
                {checked && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, narrow && styles.rowTitleNarrow, { color: c.text }]}>{mode.title}</Text>
                <Text style={[styles.hint, narrow && styles.hintNarrow, { color: c.muted }]}>{mode.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {rows.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => setStep('picker')}
          style={[styles.selection, narrow && styles.selectionNarrow, { backgroundColor: c.panel, borderColor: c.hair }]}
        >
          <Icon d={ICON.checkbox} color={c.accent} />
          <View style={styles.grow}>
            <Text style={[styles.rowTitle, narrow && styles.rowTitleNarrow, { color: c.accent }]}>
              {`Выбрано ${selected} из ${rows.length} ${plural(rows.length, 'дела', 'дел', 'дел')}`}
            </Text>
            <Text style={[styles.hint, narrow && styles.hintNarrow, { color: c.muted }]}>{selectionHint}</Text>
          </View>
          <Icon d={ICON.chevron} color={c.accent} size={16} />
        </Pressable>
      )}
      <Text style={[styles.note, { color: c.muted }]}>
        {rows.length > 0
          ? 'Дела «Только я» всегда скрыты.'
          : 'Дел пока нет. Пометка «Только я» всегда скроет дело от группы.'}
      </Text>

      <View style={[styles.wishes, narrow && styles.wishesNarrow]}>
        <View style={styles.heart}><Icon d={ICON.heart} color={c.text} size={19} /></View>
        <View style={styles.grow}>
          <Text style={[styles.wishTitle, { color: c.text }]}>Список «Хочу» общий</Text>
          <Text style={[styles.hint, styles.wishHint, { color: c.muted }]}>
            Участники увидят ваши желания при любом выборе.
          </Text>
        </View>
      </View>

      {error !== null && error !== '' && (
        <Text accessibilityRole="alert" style={[styles.error, { color: c.red }]}>{error}</Text>
      )}

      <Modal visible={confirming} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setConfirming(false)}>
        <View style={[styles.backdrop, scheme === 'dark' && { backgroundColor: 'rgba(0,0,0,0.6)' }]}>
          <ScrollView accessibilityViewIsModal style={[styles.dialog, { backgroundColor: c.bg }]} contentContainerStyle={[styles.sheetBody, narrow && styles.sheetNarrow, { paddingBottom: 20 + insets.bottom }]}>
            <Text accessibilityRole="header" style={[styles.dialogTitle, { color: c.text }]}>Открыть доступ к делам?</Text>
            <Text style={[styles.dialogText, { color: c.muted }]}>
              {summary && summary + ' '}Новые дела будут видны группе, если вы их не скроете.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={confirm}
              style={[styles.action, narrow && styles.actionNarrow, styles.actionFirst, { backgroundColor: c.text }]}
            >
              <Text style={[styles.actionText, narrow && styles.rowTitleNarrow, { color: c.bg }]}>{submit}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setConfirming(false)} style={[styles.action, narrow && styles.actionNarrow, { backgroundColor: scheme === 'dark' ? '#2c2e2e' : '#e7e7e0' }]}>
              <Text style={[styles.actionText, narrow && styles.rowTitleNarrow, { color: c.text }]}>Вернуться к выбору</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </GroupFrame>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  group: {
    flexDirection: 'row', alignItems: 'center', gap: px(12),
    marginTop: px(5), padding: px(12), borderRadius: 8,
  },
  groupNarrow: { padding: px(10), marginTop: px(2) },
  flag: { width: px(44), height: px(44), borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  groupName: { fontFamily: fonts.sans600, fontSize: 19, lineHeight: 23.18, letterSpacing: -0.54 },
  meta: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18.07, letterSpacing: -0.05 },
  question: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 20.4, letterSpacing: -0.38, marginTop: px(23), marginBottom: px(8) },
  questionNarrow: { fontSize: 16, lineHeight: 19.2, marginTop: px(16) },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: px(12), minHeight: hit(56), paddingVertical: px(11) },
  rowNarrow: { gap: px(10), minHeight: hit(51), paddingVertical: px(10) },
  rowTitle: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19.5, letterSpacing: -0.16 },
  rowTitleNarrow: { fontSize: 14, lineHeight: 18.2 },
  hint: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18.07, letterSpacing: -0.05, marginTop: px(3) },
  hintNarrow: { fontSize: 12.5, lineHeight: 17.375 },
  radio: { width: 22, height: 22, borderRadius: 11, marginTop: 1, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  box: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  selection: {
    flexDirection: 'row', alignItems: 'center', gap: px(12), minHeight: hit(56),
    marginTop: px(7), paddingHorizontal: px(12), paddingVertical: px(11), borderWidth: 1, borderRadius: 7,
  },
  selectionNarrow: { marginTop: px(5), paddingHorizontal: px(10), gap: px(10) },
  note: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18.07, letterSpacing: -0.05, marginTop: px(10) },
  heart: { marginTop: 1 },
  wishes: { flexDirection: 'row', alignItems: 'flex-start', gap: px(10), marginTop: px(18) },
  wishesNarrow: { marginTop: px(13) },
  wishHint: { marginTop: px(4) },
  wishTitle: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19.6 },
  error: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19, marginTop: px(16) },
  taskRow: { alignItems: 'center', minHeight: hit(60) },
  taskName: { flexDirection: 'row', alignItems: 'center', gap: px(5) },
  bulk: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: hit(44) },
  bulkText: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18 },
  first: { marginTop: px(6) },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(18,20,24,0.33)' },
  dialog: { flexGrow: 0, width: '100%', maxHeight: '92%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetBody: { paddingTop: px(20), paddingHorizontal: px(17) },
  sheetNarrow: { paddingHorizontal: px(14) },
  dialogTitle: { fontFamily: fonts.sans600, fontSize: 21, lineHeight: 26, letterSpacing: -0.6 },
  dialogText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20, marginTop: px(10) },
  action: {
    alignItems: 'center', justifyContent: 'center', minHeight: hit(47),
    marginTop: px(8), paddingHorizontal: px(12), borderRadius: 6,
  },
  actionNarrow: { minHeight: hit(45) },
  actionFirst: { marginTop: px(12) },
  actionText: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 18.6, letterSpacing: -0.2, textAlign: 'center' },
}));
