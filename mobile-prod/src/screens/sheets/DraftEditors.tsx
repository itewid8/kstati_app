/**
 * Правка записи в окне (хотелка, «Смотреть», идея, тема — без макета, из src/ui и блоков C-Voice / C-Quick*):
 * карточка с полем названия вверху, ниже — таблица полей и плитки выбора. Дело правится в полном окне дела.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addWishLink, editWishNote, isSeparateLink, LINK_EXISTS, removeWishLink, safeLink, wishLinks } from '@/adapters/lists/wishes';
import { FilmPreview, LinkCards } from '../quick/components/LinkCards';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { fonts, Icon, size as S, type as T, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import { GENRE_LABEL, KIND_LABEL, ORIGIN_LABEL, type Genre, type IdeaDraft, type Kind, type Origin, type PersonColor, type TopicDraft, type WatchDraft, type WatchItem, type WishDraft } from '@/lib/types';
import type { ChipItem } from '../editors/components/ChipGrid';
import { ChoiceSection } from './components/ChoiceSection';
import { FieldBlock, FieldBox, FieldInput, FieldLine, FieldText } from './components/FieldRows';
import { SheetCard } from './components/SheetCard';
import { controlSize, spacing, radius } from '@/ui/tokens';

/** Карточка записи: ярлык типа, подпись (кто и когда добавил), цвет автора, «×» — убрать из ответа */
export type DraftHead = {
  tag: string;
  meta?: string;
  colors: readonly PersonColor[];
  onRemove?: () => void;
  /** Фокус в название при открытии (новая запись без названия) */
  autoFocus?: boolean;
};

const TITLE_MAX = 200;
const NOTE_MAX = 2000;
/** Жанров не больше трёх */
export const GENRES_MAX = 3;

const keysOf = <K extends string>(labels: Record<K, string>): K[] => Object.keys(labels).filter((k): k is K => k in labels);

type EditorProps<D> = { head: DraftHead; value: D; onChange: (value: D) => void };

/** Счётчик описания виден с этой длины */
const NOTE_COUNT_FROM = 1750;
/** Лимит названия проверяем сами: поле не должно молча обрезать вставку */
const INPUT_MAX = 100000;

/** Слишком длинный прежний текст можно сокращать */
const limitError = (next: string, prev: string, max: number) =>
  next.length > max && next.length > prev.length ? `Текст не вставлен. Сократите его на ${next.length - max} симв.` : '';

function WishAction({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={wishStyles.action}>
      <Text style={[T.action, { color: c.text }]}>{label}</Text>
    </Pressable>
  );
}

function WishError({ text }: { text: string }) {
  const { c } = useTheme();
  return text ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[wishStyles.message, { color: c.red }]}>{text}</Text> : null;
}

export const WishDraftEditor = memo(function WishDraftEditor({ head, value, onChange }: EditorProps<WishDraft>) {
  const { c } = useTheme();
  const [titleError, setTitleError] = useState('');
  const [noteError, setNoteError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [address, setAddress] = useState<string | null>(null);
  // Отдельная старая ссылка: не теряем, даже если набираемый адрес на миг с ней совпал
  const kept = useRef('');
  const set = (p: Partial<WishDraft>) => onChange({ ...value, ...p });
  const setTitle = (title: string) => {
    const error = limitError(title, value.title, TITLE_MAX);
    setTitleError(error);
    if (!error) set({ title });
  };
  const setNote = (note: string): string => {
    const error = limitError(note, value.note, NOTE_MAX);
    if (error) return error;
    if (isSeparateLink(value)) kept.current = value.link;
    set(editWishNote(value, note, kept.current));
    setNoteError('');
    return '';
  };
  const insert = () => {
    const added = addWishLink(value, address ?? '');
    const error = 'error' in added ? added.error : setNote(added.note) ? 'Ссылка не поместится. Сократите описание.' : '';
    setLinkError(error);
    if (!error || error === LINK_EXISTS) setAddress(null);
  };
  const toggle = (open: boolean) => {
    setAddress(open ? '' : null);
    setLinkError('');
  };
  const remove = (url: string) => {
    const next = removeWishLink(value, url);
    if (next.link !== value.link) kept.current = '';
    setNoteError('');
    setLinkError('');
    set(next);
  };
  const invalid = safeLink(value.link) ? '' : value.link.trim();
  return (
    <>
      <SheetCard
        title={value.title}
        tag={head.tag}
        meta={head.meta}
        colors={head.colors}
        onRemove={head.onRemove}
        input={{ value: value.title, onChangeText: setTitle, accessibilityLabel: 'Название', autoFocus: head.autoFocus, maxLength: INPUT_MAX }}
      />
      <WishError text={titleError} />
      <FieldBox>
        <FieldBlock label="Описание" first>
          <FieldInput
            value={value.note}
            onChangeText={(note) => { setNoteError(setNote(note)); setLinkError(''); }}
            accessibilityLabel="Описание"
            placeholder="Описание"
            multiline
          />
        </FieldBlock>
        <WishError text={noteError} />
        {value.note.length >= NOTE_COUNT_FROM ? (
          <Text style={[wishStyles.message, wishStyles.count, { color: c.muted }]}>{`${value.note.length} / ${NOTE_MAX}`}</Text>
        ) : null}
        <View style={wishStyles.actions}>
          <WishAction label={address === null ? 'Добавить ссылку' : 'Скрыть поле'} onPress={() => toggle(address === null)} />
        </View>
        {address !== null ? (
          <>
            <FieldBlock label="Адрес ссылки">
              <FieldInput
                value={address}
                onChangeText={(text) => { setAddress(text.replace(/\n/g, ' ')); setLinkError(''); }}
                accessibilityLabel="Адрес ссылки"
                placeholder="https://…"
                keyboardType="url"
                autoFocus
                mono
                multiline
              />
            </FieldBlock>
            <View style={wishStyles.actions}>
              <WishAction label="Вставить" onPress={insert} />
            </View>
          </>
        ) : null}
        <WishError text={linkError} />
      </FieldBox>
      {invalid ? (
        <View style={wishStyles.invalid}>
          <Text numberOfLines={2} style={[wishStyles.invalidText, { color: c.muted }]}>{`Нельзя открыть: ${invalid}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Убрать недействительную ссылку" onPress={() => remove(invalid)} style={wishStyles.close}>
            <Icon name="close" size={18} color={c.muted} />
          </Pressable>
        </View>
      ) : null}
      <LinkCards urls={wishLinks(value.link, value.note)} onRemove={remove} previews="known" />
    </>
  );
});

const wishStyles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  action: { minHeight: controlSize[44], minWidth: controlSize[44], paddingHorizontal: spacing[12], justifyContent: 'center' },
  message: { ...T.rowMeta, paddingHorizontal: spacing[12], paddingVertical: spacing[4] },
  count: { textAlign: 'right' },
  invalid: { flexDirection: 'row', alignItems: 'center', marginTop: spacing[6] },
  invalidText: { flex: 1, minWidth: 0, ...T.rowMeta, paddingLeft: spacing[12] },
  close: { width: controlSize[44], minHeight: controlSize[44], alignItems: 'center', justifyContent: 'center' },
});

const KINDS = keysOf<Kind>(KIND_LABEL);
const GENRES = keysOf<Genre>(GENRE_LABEL);
const ORIGINS = keysOf<Origin>(ORIGIN_LABEL);

/** Сохранённый фильм (данные Кинопоиска подтягивает сервер): постер, рейтинг, описание, «похоже, имели в виду» */
export type WatchFilm = WatchItem;

/** Мобильная правка одной записи: группы для выбора; без onGroup видна только текущая */
export type WatchOptions = {
  groups: readonly { id: string; name: string }[];
  groupId: string | null;
  onGroup?: (id: string) => void;
  /** Попытка сохранить неверный год: фокус и подсказка под полем */
  yearError?: boolean;
};

type WatchChoice<K extends string> = { key: K; label: string; selected: boolean; disabled?: boolean };

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Секция мобильной правки: подпись и кнопки рядами. stretch — неполный ряд тянется на всю ширину */
function WatchSection<K extends string>({ label, items, columns, stretch, fluidPadding, onPress }: {
  label: string;
  items: readonly WatchChoice<K>[];
  /** Кнопок в ряду; массив — по рядам, последнее число повторяется */
  columns: number | readonly number[];
  stretch?: boolean;
  /** Ширина кнопок по длине подписи, с этим боковым отступом */
  fluidPadding?: number;
  onPress?: (key: K) => void;
}) {
  const { c } = useTheme();
  const sizes = typeof columns === 'number' ? [columns] : columns;
  const rows: WatchChoice<K>[][] = [];
  for (let i = 0; i < items.length; ) {
    const size = sizes[Math.min(rows.length, sizes.length - 1)]!;
    rows.push(items.slice(i, i + size));
    i += size;
  }
  return (
    <View style={watchStyles.section}>
      <Text style={[T.fieldLabel, { color: c.muted }]}>{label}</Text>
      <View style={watchStyles.rows}>
        {rows.map((row) => (
          <View key={row[0]!.key} style={watchStyles.row}>
            {row.map((item) => {
              const disabled = !onPress || !!item.disabled;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}: ${item.label}`}
                  accessibilityState={{ selected: item.selected, disabled }}
                    aria-selected={item.selected}
                  disabled={disabled}
                  onPress={() => onPress?.(item.key)}
                  style={[
                    watchStyles.button,
                    fluidPadding === undefined ? watchStyles.equal : [watchStyles.fluid, { paddingHorizontal: fluidPadding }],
                    { borderColor: c.border, backgroundColor: item.selected ? c.text : c.panel },
                    item.disabled ? watchStyles.dimmed : null,
                  ]}
                >
                  <Text style={[T.small, watchStyles.buttonText, { color: item.selected ? c.bg : c.text }]}>{item.label}</Text>
                </Pressable>
              );
            })}
            {stretch ? null : Array.from({ length: sizes[0]! - row.length }, (_, i) => <View key={`empty-${i}`} style={watchStyles.spacer} />)}
          </View>
        ))}
      </View>
    </View>
  );
}

const watchStyles = StyleSheet.create({
  title: { minHeight: controlSize[46], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[12], paddingVertical: spacing[8], marginBottom: spacing[10], fontFamily: fonts.sans600, fontSize: 16, lineHeight: 21 },
  suggestion: { minHeight: controlSize[44], justifyContent: 'center' },
  suggestionText: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16 },
  preview: { paddingTop: spacing[5], paddingBottom: spacing[4] },
  section: { paddingBottom: spacing[12], gap: spacing[6] },
  rows: { gap: spacing[5] },
  row: { flexDirection: 'row', gap: spacing[5] },
  button: { minWidth: 0, minHeight: controlSize[40], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[4], paddingVertical: spacing[6], alignItems: 'center', justifyContent: 'center' },
  equal: { flex: 1 },
  fluid: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  buttonText: { textAlign: 'center' },
  dimmed: { opacity: 0.4 },
  spacer: { flex: 1, minWidth: 0 },
  yearSection: { paddingTop: spacing[1], paddingBottom: spacing[11], gap: spacing[4] },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  year: { width: 96, height: controlSize[40], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[8], paddingVertical: 0, textAlign: 'center', fontFamily: fonts.mono600, fontSize: 14, lineHeight: 21 },
  yearError: { ...T.rowMeta, textAlign: 'right' },
});

type WatchProps = EditorProps<WatchDraft> & { film?: WatchFilm; watchOptions?: WatchOptions };

export const WatchDraftEditor = memo(function WatchDraftEditor({ head, value, film, watchOptions, onChange }: WatchProps) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const yearRef = useRef<TextInput>(null);
  const yearError = !!watchOptions?.yearError;
  useEffect(() => {
    if (yearError) yearRef.current?.focus();
  }, [yearError]);
  const set = useCallback((p: Partial<WatchDraft>) => onChange({ ...value, ...p }), [value, onChange]);
  const kinds = useMemo<ChipItem<Kind>[]>(
    () => KINDS.map((k) => ({ key: k, label: KIND_LABEL[k], state: value.kind === k ? 'selected' : 'normal' })),
    [value.kind],
  );
  const full = value.genres.length >= GENRES_MAX;
  const genres = useMemo<ChipItem<Genre>[]>(
    () =>
      GENRES.map((g) => {
        const on = value.genres.includes(g);
        return { key: g, label: GENRE_LABEL[g], state: on ? 'selected' : full ? 'used' : 'normal' };
      }),
    [value.genres, full],
  );
  const origins = useMemo<ChipItem<Origin>[]>(
    () => ORIGINS.map((o) => ({ key: o, label: ORIGIN_LABEL[o], state: value.origin === o ? 'selected' : 'normal' })),
    [value.origin],
  );
  const toggleGenre = useCallback(
    (g: Genre) => {
      if (value.genres.includes(g)) set({ genres: value.genres.filter((x) => x !== g) });
      else if (value.genres.length < GENRES_MAX) set({ genres: [...value.genres, g] });
    },
    [value.genres, set],
  );
  const suggestion = film?.suggestion ?? null;
  const suggestionText = suggestion ? `«${suggestion.title}»${suggestion.year ? `, ${suggestion.year}` : ''} · исправить` : '';
  const applySuggestion = () => {
    if (suggestion) set({ title: suggestion.title, year: suggestion.year ?? value.year });
  };

  if (watchOptions) {
    const { groups, groupId, onGroup } = watchOptions;
    const shownGroups = onGroup ? groups : groups.filter((g) => g.id === groupId);
    return (
      <View>
        <TextInput
          value={value.title}
          onChangeText={(title) => set({ title })}
          accessibilityLabel="Название"
          placeholder="Название"
          placeholderTextColor={c.muted}
          autoFocus={head.autoFocus}
          maxLength={TITLE_MAX}
          style={[watchStyles.title, { color: c.text, borderColor: c.border, backgroundColor: c.panel }]}
        />
        {suggestion ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Исправить на «${suggestion.title}»`} onPress={applySuggestion} style={watchStyles.suggestion}>
            <Text style={[watchStyles.suggestionText, { color: c.muted }]}>{`Возможно: ${suggestionText}`}</Text>
          </Pressable>
        ) : null}
        {film ? (
          <View style={watchStyles.preview}>
            <FilmPreview item={film} editing />
          </View>
        ) : null}
        <WatchSection
          label="Вид"
          columns={3}
          stretch
          items={KINDS.map((k) => ({ key: k, label: capitalize(KIND_LABEL[k]), selected: value.kind === k }))}
          onPress={(k) => set({ kind: value.kind === k ? null : k })}
        />
        {shownGroups.length ? (
          <WatchSection
            label="Группа"
            columns={2}
            stretch
            fluidPadding={10}
            items={shownGroups.map((g) => ({ key: g.id, label: g.name, selected: g.id === groupId }))}
            onPress={onGroup}
          />
        ) : null}
        <View style={watchStyles.yearSection}>
          <View style={watchStyles.yearRow}>
            <Text style={[T.fieldLabel, { color: c.muted }]}>Год</Text>
            <TextInput
              ref={yearRef}
              value={value.year ? String(value.year) : ''}
              onChangeText={(t) => set({ year: Number(t.replace(/\D/g, '').slice(0, 4)) || null })}
              accessibilityLabel="Год"
              placeholder="—"
              placeholderTextColor={c.muted}
              keyboardType="number-pad"
              maxLength={4}
              style={[watchStyles.year, { color: c.text, backgroundColor: c.panel, borderColor: yearError ? c.red : c.border }]}
            />
          </View>
          {yearError ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[watchStyles.yearError, { color: c.red }]}>
              {String(value.year ?? '').length === 4
                ? 'Укажите год от 1880 до 2100 или очистите поле.'
                : 'Введите четыре цифры года или очистите поле.'}
            </Text>
          ) : null}
        </View>
        <WatchSection
          label="Жанры · до трёх"
          columns={width > 350 ? [3, 3, 2, 2] : 2}
          stretch
          fluidPadding={4}
          items={GENRES.map((g) => {
            const selected = value.genres.includes(g);
            return { key: g, label: capitalize(GENRE_LABEL[g]), selected, disabled: full && !selected };
          })}
          onPress={toggleGenre}
        />
        <WatchSection
          label="Страна"
          columns={2}
          items={ORIGINS.map((o) => ({ key: o, label: capitalize(ORIGIN_LABEL[o]), selected: value.origin === o }))}
          onPress={(o) => set({ origin: value.origin === o ? null : o })}
        />
      </View>
    );
  }

  return (
    <>
      <SheetCard
        title={value.title}
        tag={head.tag}
        meta={head.meta}
        colors={head.colors}
        onRemove={head.onRemove}
        input={{ value: value.title, onChangeText: (title) => set({ title }), accessibilityLabel: 'Название', autoFocus: head.autoFocus, maxLength: TITLE_MAX }}
      />
      {suggestion ? (
        <FieldBox>
          <Pressable accessibilityRole="button" accessibilityLabel={`Исправить на «${suggestion.title}»`} onPress={applySuggestion}>
            <FieldLine label="Возможно" first>
              <FieldText text={suggestionText} />
            </FieldLine>
          </Pressable>
        </FieldBox>
      ) : null}
      {film ? <FilmPreview item={film} editing /> : null}
      <ChoiceSection label="Вид" items={kinds} onPress={(k) => set({ kind: value.kind === k ? null : k })} />
      <ChoiceSection label="Жанры" items={genres} onPress={toggleGenre} />
      <ChoiceSection label="Страна" items={origins} columns={2} onPress={(o) => set({ origin: value.origin === o ? null : o })} />
      <FieldBox>
        <FieldLine label="Год" first>
          <FieldInput
            value={value.year ? String(value.year) : ''}
            onChangeText={(t) => set({ year: t ? Number(t.replace(/\D/g, '')) || null : null })}
            accessibilityLabel="Год"
            keyboardType="number-pad"
            maxLength={4}
            mono
          />
        </FieldLine>
      </FieldBox>
    </>
  );
});

/** Тема для выбора: своя тема */
export type TopicChoice = { id: string; title: string };

/** Ключи плиток темы, кроме id тем */
const NO_TOPIC = '__none';
const NEW_TOPIC = '__new';

type IdeaProps = EditorProps<IdeaDraft> & { topics: readonly TopicChoice[] };

export const IdeaDraftEditor = memo(function IdeaDraftEditor({ head, value, topics, onChange }: IdeaProps) {
  const set = useCallback((p: Partial<IdeaDraft>) => onChange({ ...value, ...p }), [value, onChange]);
  const creating = value.newTopic !== null;
  const items = useMemo<ChipItem<string>[]>(
    () => [
      { key: NO_TOPIC, label: 'Без темы', state: !creating && !value.topicId ? 'selected' : 'normal' },
      ...topics.map((t): ChipItem<string> => ({ key: t.id, label: t.title, state: !creating && value.topicId === t.id ? 'selected' : 'normal' })),
      { key: NEW_TOPIC, label: '+ Новая', state: creating ? 'selected' : 'normal' },
    ],
    [topics, creating, value.topicId],
  );
  const pick = useCallback(
    (key: string) => {
      if (key === NO_TOPIC) set({ topicId: null, newTopic: null });
      else if (key === NEW_TOPIC) set({ topicId: null, newTopic: creating ? null : '' });
      else set({ topicId: key, newTopic: null });
    },
    [creating, set],
  );
  return (
    <>
      <SheetCard
        title={value.title}
        tag={head.tag}
        meta={head.meta}
        colors={head.colors}
        onRemove={head.onRemove}
        input={{
          value: value.title,
          onChangeText: (title) => set({ title }),
          accessibilityLabel: 'Заметка',
          multiline: true,
          autoFocus: head.autoFocus,
          maxLength: NOTE_MAX,
        }}
      />
      <ChoiceSection label="Тема" items={items} columns={2} onPress={pick} />
      {creating ? (
        <FieldBox>
          <FieldLine label="Новая тема" first>
            <FieldInput
              value={value.newTopic ?? ''}
              onChangeText={(newTopic) => set({ newTopic })}
              accessibilityLabel="Новая тема"
              autoFocus={!value.newTopic}
              maxLength={TITLE_MAX}
            />
          </FieldLine>
        </FieldBox>
      ) : null}
    </>
  );
});

export const TopicDraftEditor = memo(function TopicDraftEditor({ head, value, onChange }: EditorProps<TopicDraft>) {
  return (
    <SheetCard
      title={value.title}
      tag={head.tag}
      meta={head.meta}
      colors={head.colors}
      onRemove={head.onRemove}
      input={{ value: value.title, onChangeText: (title) => onChange({ title }), accessibilityLabel: 'Название темы', autoFocus: head.autoFocus, maxLength: TITLE_MAX }}
    />
  );
});
