/**
 * Правка записи в окне (хотелка, «Смотреть», идея, тема — без макета, из src/ui и блоков C-Voice / C-Quick*):
 * карточка с полем названия вверху, ниже — таблица полей и плитки выбора. Дело правится в полном окне дела.
 */
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { addWishLink, editWishNote, isSeparateLink, LINK_EXISTS, removeWishLink, safeLink, wishLinks } from '@/adapters/lists/wishes';
import { LinkCards } from '../quick/components/LinkCards';
import { Pressable, StyleSheet, View } from 'react-native';
import { fonts, Icon, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { GENRE_LABEL, KIND_LABEL, ORIGIN_LABEL, type Genre, type IdeaDraft, type Kind, type Origin, type PersonColor, type TopicDraft, type WatchDraft, type WishDraft } from '@/lib/types';
import type { ChipItem } from '../editors/components/ChipGrid';
import { ChoiceSection } from './components/ChoiceSection';
import { FieldBlock, FieldBox, FieldInput, FieldLine, FieldText } from './components/FieldRows';
import { SheetCard } from './components/SheetCard';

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
      <Text style={[wishStyles.actionText, { color: c.accent }]}>{label}</Text>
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
            placeholder="Цвет, размер, пожелания. Сюда же можно вставить ссылки."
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
      <LinkCards urls={wishLinks(value.link, value.note)} onRemove={remove} />
    </>
  );
});

const wishStyles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center' },
  actionText: { fontFamily: fonts.sans600, fontSize: 13 },
  message: { fontFamily: fonts.sans400, fontSize: 12, paddingHorizontal: 12, paddingVertical: 4 },
  count: { textAlign: 'right' },
  invalid: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  invalidText: { flex: 1, minWidth: 0, fontFamily: fonts.sans400, fontSize: 12, paddingLeft: 12 },
  close: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});

const KINDS = keysOf<Kind>(KIND_LABEL);
const GENRES = keysOf<Genre>(GENRE_LABEL);
const ORIGINS = keysOf<Origin>(ORIGIN_LABEL);

/** Фильм с Кинопоиска (подтягивает сервер): рейтинг, описание, «похоже, имели в виду» */
export type WatchFilm = { rating: number | null; description: string; suggestion: { title: string; year: number | null } | null };

export const WatchDraftEditor = memo(function WatchDraftEditor({ head, value, film, onChange }: EditorProps<WatchDraft> & { film?: WatchFilm }) {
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
      {film && (film.rating || film.description || film.suggestion) ? (
        <FieldBox>
          {film.suggestion ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Исправить на «${film.suggestion.title}»`}
              onPress={() => set({ title: film.suggestion!.title, year: film.suggestion!.year ?? value.year })}
            >
              <FieldLine label="Возможно" first>
                <FieldText text={`«${film.suggestion.title}»${film.suggestion.year ? `, ${film.suggestion.year}` : ''} · исправить`} />
              </FieldLine>
            </Pressable>
          ) : null}
          {film.rating ? (
            <FieldLine label="Рейтинг" first={!film.suggestion}>
              <FieldText text={`Кинопоиск ${film.rating.toFixed(1)}`} />
            </FieldLine>
          ) : null}
          {film.description ? (
            <FieldLine label="Описание" first={!film.suggestion && !film.rating}>
              <FieldText text={film.description} plain />
            </FieldLine>
          ) : null}
        </FieldBox>
      ) : null}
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
