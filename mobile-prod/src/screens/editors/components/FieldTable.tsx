/**
 * Таблица полей дела: рамка 1.5, строки ≥ 46px, слева моноширинная подпись (104px), за ней значение.
 * Раскрытая строка: подпись залита цветом текста со стрелкой вверх, под ней ExpandedPanel.
 * Строка с expanded раскрывается на месте (стрелка вниз), без него — переход (стрелка вправо).
 * Тап по строке закрывает клавиатуру; FieldInputRow — строка, которая правится прямо в ней (описание).
 */
import { createDensityStyles } from '@/ui/density';
import { createContext, memo, useCallback, useContext, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Keyboard, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import { Icon, size as S, type as T, useInputColors, useTheme } from '@/ui';
import { useKeyboardTarget } from './keyboard';
import { ET } from './text';
import { useWebAutoHeight } from './webAutoHeight';
import { controlSize, spacing, radius } from '@/ui/tokens';

/**
 * Системный текст в обычном регистре: «КОНЕЦ» → «Конец», «+ ПЛАН» → «+ План», «05 · 1 СДЕЛАНО» → «05 · 1 сделано».
 * Не для пользовательских данных
 */
const sentence = (s: string) => s.toLowerCase().replace(/^[^a-zа-яё0-9]*[a-zа-яё]/, (start) => start.toUpperCase());

/** Межстрочный интервал описания */
const VALUE_LINE = 17;

/** Строки, где значение целиком собрано приложением. «КТО ВИДИТ» сюда не входит: там могут быть названия групп */
const SYSTEM_VALUE_LABELS: readonly string[] = ['Когда', 'Конец', 'Повтор', 'Напомнить', 'Подзадачи'];

/** Значение внутри строки системное — FieldValue показывает его в обычном регистре */
const SystemValueContext = createContext(false);

export const FieldTable = memo(function FieldTable({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ borderWidth: S.border, borderColor: c.border, backgroundColor: c.panel, borderRadius: radius.section, overflow: 'hidden' }, style]}>{children}</View>;
});

/** Справа в строке: стрелка (вниз — раскрыть, вправо — перейти), «×» — очистить, пусто */
export type FieldTrailing = 'chevron' | 'clear' | 'none';

type FieldRowProps = {
  label: string;
  /** Первая строка таблицы — без разделителя сверху */
  first?: boolean;
  expanded?: boolean;
  trailing?: FieldTrailing;
  onPress?: () => void;
  onClear?: () => void;
  children: ReactNode;
};

/**
 * Строка — View, внутри нажимаемая часть (подпись, значение) и правый край. Кнопка «×» стоит рядом с нажимаемой частью,
 * а не внутри неё: кнопка в кнопке ломает доступность (и даёт <button> в <button> в react-native-web)
 */
export const FieldRow = memo(function FieldRow({ label, first, expanded, trailing = 'chevron', onPress, onClear, children }: FieldRowProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const clear = !expanded && trailing === 'clear';
  // Открыли другую строку — печатать закончили
  const press = useCallback(() => {
    Keyboard.dismiss();
    onPress?.();
  }, [onPress]);
  const clearPress = useCallback(() => {
    Keyboard.dismiss();
    onClear?.();
  }, [onClear]);
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: c.panel },
        first ? styles.first : [styles.divided, { borderTopColor: c.hair }],
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: !!expanded }}
        onPress={press}
        disabled={!onPress}
        style={styles.main}
      >
        <View style={[styles.label, expanded && { backgroundColor: c.text, borderRadius: radius.compact }]}>
          <Text numberOfLines={1} style={[T.fieldLabel, styles.shrink, { color: expanded ? c.bg : c.muted }]}>{sentence(label)}</Text>
          {expanded ? <Icon name="chevronUp" size={12} color={c.bg} strokeWidth={2.5} /> : null}
        </View>
        <View style={styles.value}>
          <SystemValueContext.Provider value={SYSTEM_VALUE_LABELS.includes(label)}>{children}</SystemValueContext.Provider>
        </View>
        {clear ? null : (
          <View style={styles.trailing}>
            {!expanded && trailing === 'chevron' ? (
              <Icon name={expanded === undefined ? 'chevronRight' : 'chevronDown'} size={12} color={c.muted} />
            ) : null}
          </View>
        )}
      </Pressable>
      {clear ? (
        <View style={styles.clear}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Очистить: ${label}`} onPress={clearPress} style={styles.clearButton}>
            <Text style={[ET.clear, { color: c.muted }]}>×</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

type FieldInputRowProps = {
  label: string;
  /** Текст как есть; null — пусто */
  value: string | null;
  /** Что видно в пустой строке без фокуса: «+ ОПИСАНИЕ» — как у остальных пустых строк */
  empty: string;
  maxLength: number;
  inputRef?: RefObject<TextInput | null>;
  /** Первая строка таблицы — без линии сверху */
  first?: boolean;
  onChangeText: (text: string) => void;
};

/**
 * Строка, которая правится на месте (описание): тап по любой её части ставит курсор в поле, текст 13/17 — как у
 * FieldDescription. Справа «›», как у остальных строк в макете. Поле в фокусе сообщает окну (useKeyboardTarget),
 * и окно прокручивается так, чтобы строка была над клавиатурой
 */
export const FieldInputRow = memo(function FieldInputRow({ label, value, empty, maxLength, inputRef, first, onChangeText }: FieldInputRowProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  const setTarget = useKeyboardTarget();
  const row = useRef<View>(null);
  const own = useRef<TextInput>(null);
  const input = inputRef ?? own;
  const [focused, setFocused] = useState(false);
  const auto = useWebAutoHeight(VALUE_LINE);
  const focus = useCallback(() => input.current?.focus(), [input]);
  const onFocus = useCallback(() => {
    setFocused(true);
    setTarget(row.current);
  }, [setTarget]);
  const onBlur = useCallback(() => {
    setFocused(false);
    setTarget(null);
  }, [setTarget]);

  return (
    <Pressable ref={row} accessible={false} onPress={focus} style={[styles.row, first ? styles.first : [styles.divided, { borderTopColor: c.hair }], { backgroundColor: c.panel }]}>
      <View style={styles.label}>
        <Text numberOfLines={1} style={[T.fieldLabel, styles.shrink, { color: c.muted }]}>{sentence(label)}</Text>
      </View>
      <View style={styles.value}>
        <TextInput
          ref={input}
          value={value ?? ''}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          multiline
          {...auto.webProps}
          onContentSizeChange={auto.onContentSizeChange}
          maxLength={maxLength}
          textAlignVertical="top"
          underlineColorAndroid="transparent"
          selectionColor={ic.selectionColor}
          cursorColor={ic.cursorColor}
          accessibilityLabel={label}
          style={[ET.description, styles.input, auto.style, { color: c.text }]}
        />
        {value === null && !focused ? (
          <View pointerEvents="none" style={styles.empty}>
            <FieldValue text={sentence(empty)} muted />
          </View>
        ) : null}
      </View>
      <View style={styles.trailing}>
        <Icon name="chevronRight" size={12} color={c.muted} />
      </View>
    </Pressable>
  );
});

/** Значение поля; muted — пустое значение («+ КОНЕЦ», «НЕ ПОВТОРЯЕТСЯ») */
export const FieldValue = memo(function FieldValue({ text, muted }: { text: string; muted?: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  const system = useContext(SystemValueContext);
  return (
    <Text style={[T.fieldValue, styles.shrink, { color: muted ? c.muted : c.text }]}>
      {muted || system ? sentence(text) : text}
    </Text>
  );
});

/** Описание — обычный текст 13/17 */
export const FieldDescription = memo(function FieldDescription({ text }: { text: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  return <Text style={[ET.description, styles.shrink, { color: c.text }]}>{text}</Text>;
});

export type EditorPerson = {
  id: string;
  /** Имя участника */
  name: string;
  /** Цвет под тему (useTheme().person) */
  color: string;
};

/** Выбранные люди в строке «КТО»: квадрат цвета + имя, только отображение */
export const FieldPeople = memo(function FieldPeople({ people }: { people: readonly EditorPerson[] }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.people}>
      {people.map((p) => (
        <View key={p.id} style={styles.person}>
          <View style={[styles.personDot, { backgroundColor: p.color }]} />
          <Text numberOfLines={1} style={[T.fieldValue, styles.shrink, { color: c.text }]}>{p.name}</Text>
        </View>
      ))}
    </View>
  );
});

/** Раскрытая часть строки: фон экрана, поля 10/8, зазор 8 */
export const ExpandedPanel = memo(function ExpandedPanel({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const { c } = useTheme();
  return <View style={[styles.panel, { backgroundColor: c.bg, borderTopColor: c.hair }]}>{children}</View>;
});

/** Подпись группы внутри панели «КАЖДЫЕ», «ПО ДНЯМ» */
export const PanelLabel = memo(function PanelLabel({ text }: { text: string }) {
  const { c } = useTheme();
  return <Text style={[ET.panelLabel, { color: c.muted }]}>{sentence(text)}</Text>;
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  personDot: { width: 9, height: 9, flexShrink: 0 },
  clear: { width: hit(controlSize[44]) },
  clearButton: { flex: 1, minHeight: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'stretch' },
  first: { minHeight: hit(S.row) },
  /** В макете min-height 46 + разделитель 1px сверху (content-box) */
  divided: { minHeight: hit(S.row) + S.hairline, borderTopWidth: S.hairline },
  label: {
    width: 104,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: px(spacing[4]),
    paddingHorizontal: px(spacing[8]),
  },
  value: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[6]),
    paddingVertical: px(spacing[6]),
    paddingHorizontal: px(spacing[6]),
  },
  trailing: { width: controlSize[28], alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  /** Без своих отступов (Android — фон EditText, iOS — поля UITextView), до 8 строк — дальше прокрутка внутри */
  input: { flex: 1, minWidth: 0, padding: 0, margin: 0, maxHeight: VALUE_LINE * 8 },
  /** «Добавить» на месте значения (как FieldValue в обычной строке) */
  empty: { position: 'absolute', left: 6, right: 6, top: 0, bottom: 0, justifyContent: 'center' },
  people: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', rowGap: px(spacing[4]), columnGap: px(spacing[12]) },
  /** Длинное имя не шире колонки значения */
  person: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  panel: { borderTopWidth: S.hairline, paddingVertical: px(spacing[10]), paddingHorizontal: px(spacing[8]), borderRadius: radius.section, gap: px(spacing[8]) },
}));
