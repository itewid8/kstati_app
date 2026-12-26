import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { CATEGORY_LABEL, type GroupCategory } from '@/lib/types';
import { Icon, ModalSheet, PushButton, SectionBox, pad2, size as S, type as T, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { ErrorLine } from './components/ErrorLine';
import { GroupFrame } from './GroupFrame';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type AccessRow = { id: string; title: string; detail: string; done: boolean; only: boolean };
export type FrameProps = {
  title: string; caption?: string; insets: { top: number; bottom: number }; onBack?: () => void; onCancel?: () => void;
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

const MODES = [
  { selectOnly: true, title: 'Только выбранные' },
  { selectOnly: false, title: 'Все, кроме скрытых' },
];

const OTHER_LISTS = [
  { icon: 'gift', title: 'Хочу', detail: 'все мои желания' },
  { icon: 'note', title: 'Заметки', detail: 'только общие папки' },
  { icon: 'play', title: 'Смотреть', detail: 'фильмы этой группы' },
] as const;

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

type ConfirmSheetProps = {
  visible: boolean; insets: FrameProps['insets']; title: string; text: string;
  action: string; dismiss: string; busy?: boolean; onAction: () => void; onClose: () => void;
};

function ConfirmSheet({ visible, insets, title, text, action, dismiss, busy = false, onAction, onClose }: ConfirmSheetProps) {
  return (
    <ModalSheet visible={visible} title={title} text={text} bottom={insets.bottom} onClose={onClose}>
      <PushButton label={action} kind="primary" disabled={busy} onPress={onAction} />
      <PushButton label={dismiss} onPress={onClose} />
    </ModalSheet>
  );
}

/** Отметка в строке: нажимается вся строка */
function Box({ checked }: { checked: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.box, { borderColor: c.hairStrong, backgroundColor: checked ? c.text : 'transparent' }]}>
      {checked ? <Icon name="check" size={12} color={c.bg} /> : null}
    </View>
  );
}

type PickerProps = Pick<ReviewProps, 'insets' | 'name' | 'rows' | 'initial'> & {
  editing: boolean;
  onBack: () => void;
  onApply: (choice: AccessChoice) => void;
};

function AccessPicker({ insets, editing, name, rows, initial, onBack, onApply }: PickerProps) {
  const { c } = useTheme();
  const styles = useStyles();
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
      caption={name}
      title="Выбор дел"
      insets={insets}
      onBack={requestBack}
      status={`Выбрано ${selected} из ${rows.length}`}
      submit="Применить"
      onSubmit={() => onApply(draft)}
    >
      {available.length > 0 && (
        <PushButton
          label={allSelected ? 'Снять все отметки' : 'Выбрать все доступные'}
          onPress={() => setDraft((prev) => withMarks(prev, rows, !allSelected))}
        />
      )}
      {sections.map((section) => (
        <SectionBox key={section.title} title={section.title} count={pad2(section.items.length)} style={styles.fit}>
          {section.items.map((row) => {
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
                style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}
              >
                {row.only ? <View style={styles.lock}><Icon name="lock" color={c.muted} size={16} /></View> : <Box checked={checked} />}
                <View style={styles.grow}>
                  <Text style={[T.rowTitle, { color: c.text }, row.done && styles.done, row.done && { color: c.muted }]}>{row.title}</Text>
                  <Text style={[T.rowMeta, { color: c.muted }]}>
                    {[row.detail, row.only && 'только я'].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </SectionBox>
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

export function GroupAccess(props: ReviewProps) {
  const { insets, creating, name, category, count, rows, busy, error, onBack, onCancel, onConfirm } = props;
  const { c } = useTheme();
  const styles = useStyles();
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

  const hasAvailable = rows.some((row) => !row.only);
  const visible = rows.filter((row) => isVisible(row, choice));
  const selected = visible.length;
  const done = visible.filter((row) => row.done).length;
  const submit = isEditing ? 'Сохранить' : creating ? 'Создать группу' : 'Вступить в группу';
  const members = creating && !isEditing ? 'Сначала только вы' : `${count} ${plural(count, 'участник', 'участника', 'участников')}`;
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
      caption={`${CATEGORY_LABEL[category]} · ${members}`}
      title={name}
      insets={insets}
      onBack={isEditing ? () => requestLeave('back') : onBack}
      onCancel={isEditing ? () => requestLeave('cancel') : onCancel}
      submit={submit}
      onSubmit={handleSubmit}
      disabled={busy || (isEditing && !dirty)}
      busy={busy}
      revealError={!!error}
    >
      <SectionBox title={isEditing ? 'Мои дела' : creating ? 'Доступ к делам' : 'Приглашение'} style={styles.fit}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Какие дела увидит группа">
          {MODES.map((mode) => {
            const checked = choice.selectOnly === mode.selectOnly;
            return (
              <Pressable
                key={mode.title}
                accessibilityRole="radio"
                accessibilityLabel={mode.title}
                accessibilityState={{ checked, disabled: busy }}
                aria-checked={checked}
                disabled={busy}
                onPress={() => setChoice({ ...choice, selectOnly: mode.selectOnly })}
                style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}
              >
                <View style={[styles.radio, { borderColor: c.hairStrong }]}>
                  {checked && <View style={[styles.dot, { backgroundColor: c.text }]} />}
                </View>
                <Text style={[T.rowTitle, styles.grow, { color: c.text }]}>{mode.title}</Text>
              </Pressable>
            );
          })}
        </View>
        {hasAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${selected > 0 ? 'Изменить выбор' : 'Выбрать дела'}, выбрано ${selected} из ${rows.length}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => setStep('picker')}
            style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.border, borderTopWidth: S.border }]}
          >
            <View style={styles.grow}>
              <Text style={[T.rowTitle, { color: c.text }]}>{selected > 0 ? 'Изменить выбор' : 'Выбрать дела'}</Text>
              {done > 0 ? <Text style={[T.rowMeta, { color: c.muted }]}>{`Из них выполнено — ${done}`}</Text> : null}
            </View>
            <Text style={[T.rowValue, { color: c.text }]}>{`${selected} из ${rows.length}`}</Text>
            <Icon name="chevronRight" size={12} strokeWidth={2.2} color={c.muted} />
          </Pressable>
        ) : null}
        <View style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
          <View style={styles.lock}><Icon name="lock" size={14} color={c.muted} /></View>
          <Text style={[T.rowMeta, styles.grow, { color: c.muted }]}>{rows.length === 0 ? 'дел пока нет' : 'дела «Только я» всегда скрыты'}</Text>
        </View>
      </SectionBox>

      <SectionBox title="Остальные списки" style={styles.fit}>
        {OTHER_LISTS.map((list) => (
          <View key={list.title} style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
            <Icon name={list.icon} size={18} color={c.text} />
            <Text style={[T.rowTitle, styles.grow, { color: c.text }]}>{list.title}</Text>
            <Text style={[T.rowMeta, { color: c.muted }]}>{list.detail}</Text>
          </View>
        ))}
      </SectionBox>

      <ErrorLine text={error} />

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
  fit: { flexShrink: 0 },
  grow: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  row: { minHeight: hit(S.row), paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[6]), borderTopWidth: S.hairline, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  box: { width: S.checkbox, height: S.checkbox, borderRadius: radius.mark, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  lock: { width: S.checkbox, alignItems: 'center' },
  done: { textDecorationLine: 'line-through' },
  /** Круглый: выбор одного варианта */
  radio: { width: controlSize[20], height: controlSize[20], borderRadius: 10, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
}));
