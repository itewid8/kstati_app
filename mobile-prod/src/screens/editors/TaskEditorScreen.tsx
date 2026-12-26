/**
 * Окно дела (C-EditDate, C-EditRepeat, C-EditRemind, C-EditWho). Презентационное: все значения уже
 * подписаны вызывающим («СБ 10 ОКТ · 19:00»), раскрытая строка и данные её панели приходят пропсами,
 * действия уходят колбэками. Раскрыта не больше одной строки.
 *
 * Тип дела — кнопка в верхней строке, она открывает KindPicker над полями. Строки: КОГДА, КОНЕЦ, ПОВТОР, УЧАСТНИКИ, КТО ВИДИТ (своё дело), НАПОМНИТЬ, ОПИСАНИЕ, ПОДЗАДАЧИ. Строку подзадач вызывающий
 * не передаёт у повторяющегося дела (subtasks undefined) — у серии нет плана.
 */
import { memo, useCallback, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, View, type TextInput } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import type { PersonColor, TaskKind } from '@/lib/types';
import { useStore } from '@/lib/store';
import { Icon, KIND_LABEL, fonts, size as S, type as T, useTheme } from '@/ui';
import { EditorScaffold, Notice, type EditorInsets, type EditorNotice } from './components/EditorScaffold';
import {
  ExpandedPanel,
  FieldDescription,
  FieldInputRow,
  FieldPeople,
  FieldRow,
  FieldTable,
  FieldValue,
  type EditorPerson,
} from './components/FieldTable';
import { CelebrantRow, type CelebrantField } from './components/CelebrantRow';
import { KindPicker } from './components/KindPicker';
import { NOTE_MAX } from './components/limits';
import { DatePicker, type DatePickerProps } from './panels/DatePanel';
import { RemindPanel, type RemindPanelProps } from './panels/RemindPanel';
import { RepeatPanel, type RepeatPanelProps } from './panels/RepeatPanel';
import { VisiblePanel, type VisiblePanelProps } from './panels/VisiblePanel';
import { WhoPanel, type WhoPanelProps } from './panels/WhoPanel';
import { controlSize, spacing, radius } from '@/ui/tokens';

export type TaskField = 'when' | 'end' | 'repeat' | 'who' | 'visible' | 'remind' | 'note' | 'subtasks';

/** Выбранный человек в строке «КТО» */
export type EditorPersonRef = {
  id: string;
  /** Имя участника */
  name: string;
  color: PersonColor;
};

export type TaskEditorScreenProps = {
  /** Тип записи и группа */
  caption: string;
  title: string;
  /** Тип дела; нет — выбора типа нет, сверху обычный TopBar */
  kind?: TaskKind;
  /** «ИМЕНИННИК» — только у дня рождения */
  celebrant?: CelebrantField;
  /** Цвета участников — полоса у заголовка */
  colors: readonly PersonColor[];
  /** «СБ 10 ОКТ · 19:00» */
  when: string;
  /** Время разошлось с группой */
  whenNotice?: { text: string; action: string; onPress: () => void };
  /** «11:30»; null — «+ КОНЕЦ» */
  end: string | null;
  /** «КАЖДУЮ НЕДЕЛЮ: СБ · ДО 31 ДЕК»; null — «НЕ ПОВТОРЯЕТСЯ» */
  repeat: string | null;
  /** Выбранные участники */
  people: readonly EditorPersonRef[];
  /** «ЗА 2 Ч · НАКАНУНЕ В 20:00»; null — «НЕ НАПОМИНАТЬ» */
  remind: string | null;
  /** null — «+ ОПИСАНИЕ» */
  note: string | null;
  /** Сводка подзадач «05 · 1 СДЕЛАНО»; null — «+ ПЛАН»; undefined — строки нет */
  subtasks?: string | null;
  /** Плашка под полями о пересечении дел */
  notice?: EditorNotice | null;

  /** Раскрытая строка */
  expanded: TaskField | null;
  /** Данные панелей — нужны только для раскрытой строки */
  whenPanel?: DatePickerProps;
  repeatPanel?: RepeatPanelProps;
  remindPanel?: RemindPanelProps;
  whoPanel?: WhoPanelProps;
  /** «ДРУЗЬЯ, СЕМЬЯ» — кому видно; null — «ТОЛЬКО Я»; undefined — строки нет (чужое дело: видимость меняет владелец) */
  visible?: string | null;
  visiblePanel?: VisiblePanelProps;

  /** «СОХРАНИТЬ» недоступна: нет названия */
  saveDisabled?: boolean;
  /** Поля названия и описания — фокус снаружи (назвать дело перед «Сделать планом», открыть план сразу на описании) */
  titleRef?: RefObject<TextInput | null>;
  noteRef?: RefObject<TextInput | null>;

  insets?: EditorInsets;
  onBack?: () => void;
  onMore?: () => void;
  /** Название правится прямо в заголовке (без колбэка заголовок только текст) */
  onChangeTitle?: (title: string) => void;
  /** Описание правится прямо в строке «ОПИСАНИЕ» (без колбэка строка открывает onField('note')) */
  onChangeNote?: (note: string) => void;
  /** Тап по строке: раскрыть/свернуть (или открыть отдельное окно — описание, подзадачи) */
  onField?: (field: TaskField) => void;
  onClearEnd?: () => void;
  /** Выбор типа; нет — тип только показан */
  onKind?: (kind: TaskKind) => void;
  /** Именинник: вписали имя / выбрали участника */
  onCelebrantName?: (name: string) => void;
  onCelebrantPick?: (id: string, name: string) => void;
  /** Новая запись: вместо «Удалить» — «Отмена» (onBack) */
  creating?: boolean;
  onQuickMove?: (target: 'today' | 'tomorrow' | 'hour') => void;
  canMoveHour?: boolean;
  /** Дело выполнено */
  done?: boolean;
  /** Отметка выполнения; окно не закрывает и не сохраняет */
  onToggleDone?: () => void;
  /** Есть несохранённые правки — вместо обычной отметки совместное действие onSaveDone */
  dirty?: boolean;
  /** Сохранить правки и сменить отметку выполнения */
  onSaveDone?: () => void;
  onDelete?: () => void;
  onSave?: () => void;
  /** Блок «Связи» (у сохранённой записи) — под полями */
  links?: ReactNode;
};

export const TaskEditorScreen = memo(function TaskEditorScreen(props: TaskEditorScreenProps) {
  const { expanded, onField, people, colors, kind, onKind } = props;
  const meId = useStore((s) => s.me?.id);
  const [kindOpen, setKindOpen] = useState(false);
  const kindShown = kindOpen && !!onKind;
  const toggleKind = useCallback(() => setKindOpen((open) => !open), []);
  const pickKind = useCallback(
    (next: TaskKind) => {
      setKindOpen(false);
      onKind?.(next);
    },
    [onKind],
  );
  const { person, c } = useTheme();
  const styles = useStyles();
  const tap = useCallback((field: TaskField) => (onField ? () => onField(field) : undefined), [onField]);
  const stripColors = useMemo(() => colors.map(person), [colors, person]);
  const tags = useMemo<EditorPerson[]>(
    () => people.map((p) => ({ id: p.id, name: p.id === meId ? 'Я' : p.name, color: person(p.color) })),
    [people, person, meId],
  );

  return (
    <EditorScaffold
      caption={props.caption}
      kindSwitch={
        kind
          ? { label: kind === 'trip' ? 'Поездка' : KIND_LABEL[kind], open: kindShown, disabled: !onKind, onPress: toggleKind }
          : undefined
      }
      title={props.title}
      colors={stripColors}
      insets={props.insets}
      saveDisabled={props.saveDisabled}
      titleRef={props.titleRef}
      onBack={props.onBack}
      onMore={props.onMore}
      onChangeTitle={props.onChangeTitle}
      creating={props.creating}
      done={props.done}
      onToggleDone={props.onToggleDone}
      dirty={props.dirty}
      onSaveDone={props.onSaveDone}
      onDelete={props.onDelete}
      onSave={props.onSave}
    >
      {kind && kindShown ? <KindPicker value={kind} onChange={pickKind} /> : null}
      <FieldTable>
        {props.celebrant ? (
          <CelebrantRow {...props.celebrant} first onChangeName={props.onCelebrantName} onPick={props.onCelebrantPick} />
        ) : null}
        <FieldRow label="Когда" first={!props.celebrant} expanded={expanded === 'when'} onPress={tap('when')}>
          <FieldValue text={props.when} />
        </FieldRow>
        {props.whenNotice ? (
          <Pressable accessibilityRole="button" onPress={props.whenNotice.onPress} style={[styles.notice, { borderTopColor: c.hair, backgroundColor: c.alt }]}>
            <Text numberOfLines={2} style={[styles.noticeT, { color: c.text }]}>{props.whenNotice.text}</Text>
            <Text style={[T.small, { color: c.text }]}>{props.whenNotice.action}</Text>
            <Icon name="chevronRight" size={14} color={c.text} />
          </Pressable>
        ) : null}
        {expanded === 'when' && props.whenPanel ? (
          <ExpandedPanel>
            <DatePicker {...props.whenPanel} />
          </ExpandedPanel>
        ) : null}

        <FieldRow
          label="Конец"
          expanded={expanded === 'end'}
          trailing={props.end ? 'clear' : 'chevron'}
          onClear={props.onClearEnd}
          onPress={tap('end')}
        >
          <FieldValue text={props.end ?? 'Добавить'} muted={!props.end} />
        </FieldRow>

        {props.onQuickMove ? (
          <View style={[styles.moves, { borderTopColor: c.hair }]}>
            {MOVES.map(([target, label]) => {
              const disabled = target === 'hour' && !props.canMoveHour;
              return (
                <Pressable key={target} accessibilityRole="button" disabled={disabled}
                  accessibilityState={{ disabled }} onPress={() => props.onQuickMove?.(target)}
                  style={({ pressed }) => [styles.move, { borderColor: disabled ? c.hair : c.border, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}>
                  <Text style={[T.small, { color: disabled ? c.muted : c.text }]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <FieldRow label="Повтор" expanded={expanded === 'repeat'} onPress={tap('repeat')}>
          <FieldValue text={props.repeat ?? 'Не повторяется'} muted={!props.repeat} />
        </FieldRow>
        {expanded === 'repeat' && props.repeatPanel ? (
          <ExpandedPanel>
            <RepeatPanel {...props.repeatPanel} />
          </ExpandedPanel>
        ) : null}

        <FieldRow label="Участники" expanded={expanded === 'who'} onPress={tap('who')}>
          <FieldPeople people={tags} />
        </FieldRow>
        {expanded === 'who' && props.whoPanel ? (
          <ExpandedPanel>
            <WhoPanel {...props.whoPanel} />
          </ExpandedPanel>
        ) : null}

        {props.visible !== undefined ? (
          <FieldRow label="Кто видит" expanded={expanded === 'visible'} onPress={tap('visible')}>
            <FieldValue text={props.visible ?? 'Только я'} muted={props.visible === null} />
          </FieldRow>
        ) : null}
        {expanded === 'visible' && props.visiblePanel ? (
          <ExpandedPanel>
            <VisiblePanel {...props.visiblePanel} />
          </ExpandedPanel>
        ) : null}

        <FieldRow label="Напомнить" expanded={expanded === 'remind'} onPress={tap('remind')}>
          <FieldValue text={props.remind ?? 'Не напоминать'} muted={!props.remind} />
        </FieldRow>
        {expanded === 'remind' && props.remindPanel ? (
          <ExpandedPanel>
            <RemindPanel {...props.remindPanel} />
          </ExpandedPanel>
        ) : null}

        {props.onChangeNote ? (
          <FieldInputRow
            label="Описание"
            value={props.note}
            empty="Добавить"
            maxLength={NOTE_MAX}
            inputRef={props.noteRef}
            onChangeText={props.onChangeNote}
          />
        ) : (
          <FieldRow label="Описание" onPress={tap('note')}>
            {props.note ? <FieldDescription text={props.note} /> : <FieldValue text="Добавить" muted />}
          </FieldRow>
        )}

        {props.subtasks !== undefined ? (
          <FieldRow label="Подзадачи" onPress={tap('subtasks')}>
            <FieldValue text={props.subtasks ?? 'Добавить'} muted={props.subtasks === null} />
          </FieldRow>
        ) : null}
        {props.links}
      </FieldTable>
      {props.notice ? <Notice {...props.notice} /> : null}
    </EditorScaffold>
  );
});

const MOVES = [['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['hour', '+1 час']] as const;
const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  notice: { minHeight: hit(controlSize[44]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]), paddingHorizontal: px(spacing[8]), borderTopWidth: S.hairline },
  noticeT: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 13, lineHeight: 17 },
  moves: { flexDirection: 'row', gap: px(spacing[6]), padding: px(spacing[8]), borderTopWidth: S.hairline },
  move: { flex: 1, minHeight: hit(controlSize[40]), alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, borderWidth: S.border },
}));
