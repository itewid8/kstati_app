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
  fromGroup?: boolean;
  title: string; insets: { top: number; bottom: number }; onBack?: () => void; onCancel?: () => void;
  submit: string; onSubmit?: () => void; disabled?: boolean; busy?: boolean; status?: string; revealError?: boolean; children: ReactNode;
};
export type ReviewProps = {
  insets: FrameProps['insets']; creating: boolean; name: string; category: GroupCategory; count: number;
  onChoice: (choice: AccessChoice) => void;
  initial: AccessChoice; rows: readonly AccessRow[]; busy: boolean; error: string | null;
  onBack: () => void; onCancel: () => void; onConfirm: (choice: AccessChoice) => void;
  /** Сохранённый доступ существующей группы. Если передан, экран работает как редактор. */
  editing?: AccessChoice;
};

const ICON = {
  group: 'M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM16 4a3.6 3.6 0 0 1 0 7m1 4a5 5 0 0 1 5 5v1',
  checkbox: 'M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM8 2v4m8-4v4M3 9h18m-13 6 3 3 5-6',
  chevron: 'm9 5 7 7-7 7',
  heart: 'M20.7 5.8a5.2 5.2 0 0 0-7.4 0L12 7.1l-1.3-1.3a5.2 5.2 0 0 0-7.4 7.4L12 21l8.7-7.8a5.2 5.2 0 0 0 0-7.4Z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  check: 'm4 12 5 5 11-11',
  note: 'M4 3h16v13l-5 5H4zM15 21v-5h5M8 8h8m-8 4h5',
  film: 'M4 5h16q2 0 2 2v10q0 2-2 2h-16q-2 0-2-2V7q0-2 2-2ZM10 9v6l5-3z',
};

const MODES = [
  { selectOnly: true, title: 'Только выбранные', hint: 'Дела, которые вы отметите или создадите в этой группе.', editHint: 'Отмеченные здесь и созданные в группе.' },
  { selectOnly: false, title: 'Все, кроме скрытых', hint: 'Прежние и новые дела, включая выполненные. Отдельные дела можно скрыть.', editHint: 'Включая выполненные и будущие дела.' },
];

const OTHER_LISTS = [
  { icon: ICON.heart, title: 'Хочу', detail: 'Все мои желания' },
  { icon: ICON.note, title: 'Заметки', detail: 'Только общие темы' },
  { icon: ICON.film, title: 'Смотреть', detail: 'Фильмы этой группы' },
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

function visibilityDiffers(rows: readonly AccessRow[], a: AccessChoice, b: AccessChoice): boolean {
  return rows.some((row) => isVisible(row, a) !== isVisible(row, b));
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

type ConfirmSheetProps = {
  visible: boolean; insets: FrameProps['insets']; title: string; text: string;
  action: string; dismiss: string; busy?: boolean; onAction: () => void; onClose: () => void;
};

function ConfirmSheet({ visible, insets, title, text, action, dismiss, busy = false, onAction, onClose }: ConfirmSheetProps) {
  const { c, scheme } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.backdrop, scheme === 'dark' && { backgroundColor: 'rgba(0,0,0,0.6)' }]}>
        <ScrollView accessibilityViewIsModal style={[styles.dialog, { backgroundColor: c.bg }]} contentContainerStyle={[styles.sheetBody, narrow && styles.sheetNarrow, { paddingBottom: 20 + insets.bottom }]}>
          <Text accessibilityRole="header" style={[styles.dialogTitle, { color: c.text }]}>{title}</Text>
          <Text style={[styles.dialogText, { color: c.muted }]}>{text}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={onAction}
            style={[styles.action, narrow && styles.actionNarrow, styles.actionFirst, { backgroundColor: c.text }]}
          >
            <Text style={[styles.actionText, narrow && styles.rowTitleNarrow, { color: c.bg }]}>{action}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={[styles.action, narrow && styles.actionNarrow, { backgroundColor: scheme === 'dark' ? '#2c2e2e' : '#e7e7e0' }]}>
            <Text style={[styles.actionText, narrow && styles.rowTitleNarrow, { color: c.text }]}>{dismiss}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

type PickerProps = Pick<ReviewProps, 'insets' | 'creating' | 'name' | 'rows' | 'initial'> & {
  editing: boolean;
  onBack: () => void;
  onApply: (choice: AccessChoice) => void;
};

function AccessPicker({ insets, creating, editing, name, rows, initial, onBack, onApply }: PickerProps) {
  const { c } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const [draft, setDraft] = useState(initial);
  const [discarding, setDiscarding] = useState(false);
  const dirty = editing && visibilityDiffers(rows, draft, initial);

  const requestBack = () => {
    if (dirty) setDiscarding(true);
    else onBack();
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dirty) setDiscarding(true);
      else onBack();
      return true;
    });
    return () => subscription.remove();
  }, [dirty, onBack]);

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
      fromGroup={editing}
      title="Выбор дел"
      insets={insets}
      onBack={requestBack}
      status={`Выбрано ${selected} из ${rows.length}`}
      submit="Применить"
      onSubmit={() => onApply(draft)}
    >
      {editing ? (
        <View style={styles.pickerLead}>
          <Text style={[styles.pickerName, { color: c.text }]}>{name}</Text>
          <Text style={[styles.hint, styles.pickerHint, { color: c.muted }]}>Изменения вступят в силу после сохранения.</Text>
        </View>
      ) : (
        <GroupLead>
          {`Отметьте дела для группы «${name}». ${creating ? 'Дела увидят те, кого вы пригласите.' : 'Участники увидят их после вашего вступления.'}`}
        </GroupLead>
      )}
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
          <Text accessibilityRole="header" style={[styles.question, narrow && styles.questionNarrow, editing && styles.editQuestion, editing && narrow && styles.editQuestionNarrow, i === 0 && (editing ? styles.editFirst : styles.first), { color: c.text }]}>{section.title}</Text>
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
                style={[styles.row, narrow && styles.rowNarrow, styles.taskRow, editing && styles.editTaskRow, index > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}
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
                    <Text style={[styles.rowTitle, editing && !narrow ? styles.editTaskTitle : styles.rowTitleNarrow, { flexShrink: 1, color: c.text }]}>{row.title}</Text>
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
      <ConfirmSheet
        visible={discarding}
        insets={insets}
        title="Отменить выбор?"
        text="Новые отметки не будут применены."
        action="Отменить выбор"
        dismiss="Продолжить выбор"
        onAction={() => {
          setDiscarding(false);
          onBack();
        }}
        onClose={() => setDiscarding(false)}
      />
    </GroupFrame>
  );
}

type EditDetailsProps = {
  rows: readonly AccessRow[]; selected: number; done: number; busy: boolean; onPick: () => void;
};

function EditDetails({ rows, selected, done, busy, onPick }: EditDetailsProps) {
  const { c, dark } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const hasAvailable = rows.some((row) => !row.only);
  const hint = selected === 0
    ? 'Мои дела пока скрыты'
    : done > 0 ? `Из них выполнено — ${done}` : 'Будут видны группе';
  const privacy = rows.length === 0
    ? 'Дел пока нет. Это правило для будущих дел.'
    : hasAvailable ? 'Дела «Только я» всегда скрыты.' : 'Все дела личные. Группа их не увидит.';

  return (
    <>
      {hasAvailable && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onPick}
          style={[styles.editSelection, narrow && styles.editSelectionNarrow, { backgroundColor: c.panel, borderColor: c.hair }]}
        >
          <Icon d={ICON.checkbox} color={c.accent} size={21} />
          <View style={styles.grow}>
            <Text style={[styles.rowTitle, narrow && styles.rowTitleNarrow, styles.editTitle, { color: c.accent }]}>
              {selected > 0 ? 'Изменить выбор' : 'Выбрать дела'}
            </Text>
            <Text style={[styles.hint, narrow && styles.hintNarrow, { color: c.muted }]}>{hint}</Text>
          </View>
          <Text style={[styles.editCount, narrow && styles.editCountNarrow, { color: c.accent }]}>{`${selected} из ${rows.length}`}</Text>
          <Icon d={ICON.chevron} color={c.accent} size={16} />
        </Pressable>
      )}
      <View style={[styles.privacy, narrow && styles.privacyNarrow]}>
        <Icon d={ICON.lock} color={c.muted} size={16} />
        <Text style={[styles.privacyText, narrow && styles.privacyTextNarrow, { color: c.muted }]}>{privacy}</Text>
      </View>

      <View style={[styles.lists, narrow && styles.listsNarrow, { borderTopColor: c.hair }]}>
        <Text accessibilityRole="header" style={[styles.listsTitle, narrow && styles.listsTitleNarrow, { color: c.text }]}>Остальные списки</Text>
        {OTHER_LISTS.map((list, index) => (
          <View key={list.title} style={[styles.listRow, narrow && styles.listRowNarrow]}>
            <Icon d={list.icon} color={index === 0 ? (dark ? '#ff9bc5' : '#a31f54') : c.text} size={19} />
            <Text style={[styles.listName, narrow && styles.listNameNarrow, { color: c.text }]}>{list.title}</Text>
            <Text style={[styles.listMeta, narrow && styles.listMetaNarrow, { color: index === 0 ? c.text : c.muted }]}>{list.detail}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

export function GroupAccess(props: ReviewProps) {
  const { insets, creating, name, category, count, rows, busy, error, onBack, onCancel, onConfirm } = props;
  const { c } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const { initial: choice, onChoice: setChoice, editing } = props;
  const [step, setStep] = useState<'access' | 'picker'>('access');
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState<'back' | 'cancel' | null>(null);
  const isEditing = editing !== undefined;
  const dirty = editing !== undefined
    && (choice.selectOnly !== editing.selectOnly || visibilityDiffers(rows, choice, editing));

  // Пока открыт выбор дел, системную кнопку «Назад» обрабатывает AccessPicker.
  useEffect(() => {
    if (!isEditing || step === 'picker') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (dirty) setLeaving('back');
      else onBack();
      return true;
    });
    return () => subscription.remove();
  }, [isEditing, step, busy, dirty, onBack]);

  if (step === 'picker') {
    return (
      <AccessPicker
        insets={insets}
        creating={creating}
        name={name}
        rows={rows}
        initial={choice}
        editing={isEditing}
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
  const submit = isEditing ? 'Сохранить' : creating ? 'Создать группу' : 'Вступить в группу';
  const members = creating && !isEditing ? 'Сначала только вы' : `${count} ${plural(count, 'участник', 'участника', 'участников')}`;
  const selectionHint = done > 0
    ? `В том числе ${done} ${plural(done, 'выполненное', 'выполненных', 'выполненных')}`
    : selected > 0 ? 'Изменить выбор' : 'Посмотреть и выбрать дела';
  const summary = selected > 0
    ? `${creating ? 'После приглашения участники увидят' : 'Участники сразу увидят'} ${selected} ${plural(selected, 'дело', 'дела', 'дел')}.${done ? ' Из них выполнено ' + done + '.' : ''}`
    : '';

  const openingText = isEditing
    ? [
        selected > 0 && `Группа увидит ${selected} ${plural(selected, 'дело', 'дела', 'дел')}${done > 0 ? `, из них выполнено — ${done}` : ''}.`,
        `Новые дела ${selected > 0 ? 'тоже ' : ''}будут видны группе «${name}».`,
        'Дела «Только я» останутся личными.',
      ].filter(Boolean).join(' ')
    : `${summary ? summary + ' ' : ''}Новые дела будут видны группе, если вы их не скроете.`;

  const leave = (target: 'back' | 'cancel') => {
    setLeaving(null);
    if (target === 'cancel') onCancel();
    else onBack();
  };
  const requestLeave = (target: 'back' | 'cancel') => {
    if (busy) return;
    if (dirty) setLeaving(target);
    else leave(target);
  };
  const confirm = () => {
    if (busy) return;
    setConfirming(false);
    onConfirm(choice);
  };
  const handleSubmit = () => {
    if (busy) return;
    if (isEditing && !dirty) return;
    const opensAll = !choice.selectOnly && (editing === undefined || editing.selectOnly);
    if (opensAll) setConfirming(true);
    else confirm();
  };

  return (
    <GroupFrame
      key="access"
      fromGroup={isEditing}
      title={isEditing ? 'Мои дела' : 'Доступ к делам'}
      insets={insets}
      onBack={isEditing ? () => requestLeave('back') : onBack}
      onCancel={isEditing ? () => requestLeave('cancel') : onCancel}
      submit={submit}
      onSubmit={handleSubmit}
      disabled={busy || (isEditing && !dirty)}
      busy={busy}
      revealError={!!error}
    >
      <View
        style={isEditing
          ? [styles.editGroup, narrow && styles.editGroupNarrow, { borderBottomColor: c.hair }]
          : [styles.group, narrow && styles.groupNarrow, { backgroundColor: c.alt }]}
      >
        <View style={[styles.flag, isEditing && styles.editFlag, isEditing && narrow && styles.editFlagNarrow, { backgroundColor: c.accentSoft }]}>
          <Icon d={ICON.group} color={c.accent} size={isEditing ? (narrow ? 25 : 29) : 21} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.groupName, isEditing && styles.editName, isEditing && narrow && styles.editNameNarrow, { color: c.text }]}>{name}</Text>
          <Text style={[styles.meta, isEditing && styles.editMeta, isEditing && narrow && styles.editMetaNarrow, { color: c.muted }]}>{`${CATEGORY_LABEL[category]} · ${members}`}</Text>
        </View>
      </View>

      <Text
        accessibilityRole="header"
        style={[styles.question, narrow && styles.questionNarrow, isEditing && styles.editQuestion, isEditing && narrow && styles.editQuestionNarrow, { color: c.text }]}
      >
        {isEditing ? 'Какие дела увидит группа' : creating ? 'Что увидят приглашённые?' : 'Что увидят участники?'}
      </Text>
      <View accessibilityRole="radiogroup">
        {MODES.map((mode, index) => {
          const checked = choice.selectOnly === mode.selectOnly;
          const hint = isEditing ? mode.editHint : mode.hint;
          return (
            <Pressable
              key={mode.title}
              accessibilityRole="radio"
              accessibilityLabel={`${mode.title}. ${hint}`}
              accessibilityState={{ checked, disabled: busy }}
              aria-checked={checked}
              disabled={busy}
              onPress={() => setChoice({ ...choice, selectOnly: mode.selectOnly })}
              style={[styles.row, narrow && styles.rowNarrow, isEditing && styles.editRow, isEditing && narrow && styles.editRowNarrow, index > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}
            >
              <View style={[styles.radio, isEditing && styles.editRadio, { borderColor: checked ? c.accent : c.muted, borderWidth: checked ? 2 : 1.5 }]}>
                {checked && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, narrow && styles.rowTitleNarrow, isEditing && styles.editTitle, { color: c.text }]}>{mode.title}</Text>
                <Text style={[styles.hint, narrow && styles.hintNarrow, isEditing && styles.editHint, isEditing && narrow && styles.editHintNarrow, { color: c.muted }]}>{hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {isEditing ? (
        <EditDetails rows={rows} selected={selected} done={done} busy={busy} onPick={() => setStep('picker')} />
      ) : (<>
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

      </>)}

      {error !== null && error !== '' && (
        <Text accessibilityRole="alert" style={[styles.error, { color: c.red }]}>{error}</Text>
      )}

      <ConfirmSheet
        visible={confirming}
        insets={insets}
        title="Открыть доступ к делам?"
        text={openingText}
        action={submit}
        dismiss="Вернуться к выбору"
        busy={busy}
        onAction={confirm}
        onClose={() => setConfirming(false)}
      />
      <ConfirmSheet
        visible={leaving !== null}
        insets={insets}
        title="Выйти без сохранения?"
        text="У группы останется прежний доступ."
        action="Выйти без сохранения"
        dismiss="Продолжить выбор"
        onAction={() => leave(leaving ?? 'back')}
        onClose={() => setLeaving(null)}
      />
    </GroupFrame>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  editGroup: {
    flexDirection: 'row', alignItems: 'center', gap: px(14),
    paddingTop: px(9), paddingBottom: px(18), borderBottomWidth: 1,
  },
  editGroupNarrow: { gap: px(11), paddingTop: px(4), paddingBottom: px(11) },
  editFlag: { width: px(54), height: px(54), borderRadius: 9 },
  editFlagNarrow: { width: px(46), height: px(46) },
  editName: { fontSize: 22, lineHeight: 24.86, letterSpacing: -0.65 },
  editNameNarrow: { fontSize: 19, lineHeight: 21.47, letterSpacing: -0.5 },
  editMeta: { fontSize: 14, lineHeight: 17.5, marginTop: px(5) },
  editMetaNarrow: { fontSize: 13, lineHeight: 16, marginTop: px(3) },
  editQuestion: { marginBottom: px(5), lineHeight: 21.25, marginTop: px(20) },
  editQuestionNarrow: { lineHeight: 20, marginTop: px(14) },
  editTaskRow: { minHeight: hit(57), paddingVertical: px(9) },
  editTaskTitle: { lineHeight: 18.75 },
  editFirst: { marginTop: px(4) },
  editRadio: { marginTop: 0 },
  editRowNarrow: { minHeight: hit(58), paddingVertical: px(8) },
  editRow: { minHeight: hit(65), paddingVertical: px(12) },
  editTitle: { fontFamily: fonts.sans600 },
  editHintNarrow: { lineHeight: 16.875 },
  editHint: { marginTop: px(4), lineHeight: 17.55 },
  editSelection: {
    flexDirection: 'row', alignItems: 'center', gap: px(11), minHeight: hit(62),
    marginTop: px(10), paddingVertical: px(10), paddingHorizontal: px(12), borderWidth: 1, borderRadius: 7,
  },
  editSelectionNarrow: { marginTop: px(6), gap: px(7), minHeight: hit(56), paddingVertical: px(8), paddingHorizontal: px(10) },
  editCount: { letterSpacing: -0.55, fontFamily: fonts.mono500, fontSize: 13, lineHeight: 18 },
  editCountNarrow: { fontSize: 12, lineHeight: 16.5 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: px(7), marginTop: px(12) },
  privacyNarrow: { marginTop: px(9) },
  privacyTextNarrow: { fontSize: 12, lineHeight: 16.08 },
  privacyText: { flex: 1, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17.42, letterSpacing: -0.05 },
  lists: { marginTop: px(20), paddingTop: px(18), borderTopWidth: 1 },
  listsNarrow: { marginTop: px(14), paddingTop: px(13) },
  listsTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 21.25, letterSpacing: -0.38, marginBottom: px(9) },
  listsTitleNarrow: { marginBottom: px(5), fontSize: 16, lineHeight: 20 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: px(9), minHeight: px(43) },
  listRowNarrow: { gap: px(7), minHeight: px(36) },
  listName: { flexGrow: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18.2 },
  listNameNarrow: { fontSize: 13, lineHeight: 17 },
  listMeta: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17, textAlign: 'right' },
  listMetaNarrow: { fontSize: 12, lineHeight: 16 },
  pickerLead: { marginTop: px(5), marginBottom: px(3) },
  pickerHint: { marginTop: px(4), lineHeight: 17.42 },
  pickerName: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 19.84, letterSpacing: -0.25 },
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
