/**
 * Заметка внутри темы (C-Note, src/screens/lists/NoteScreen) — как «Заметки» на iPhone: своя правится в одном поле,
 * первая строка — название; сохраняется сама — на ходу, по ГОТОВО и при уходе с экрана (назад, жест, вкладка), без вопросов.
 * Очистили и вышли — заметка удаляется; новая (id NEW_NOTE) появляется в теме topicId при первом сохранении.
 * Чужая — только читать. «Скопировать» — текст без разметки в буфер обмена, «⋯» — быстрые действия (в дела, удалить).
 */
import * as Clipboard from 'expo-clipboard';
import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { isTopicRoot } from '@/lib/noteTopic';
import { NoteChildren } from './NoteChildren';
import { uid } from '@/lib/ids';
import { isBlankNote, notePlain, parseNote } from '@/lib/note';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { NoteScreen } from '@/screens/lists/NoteScreen';
import { noteRef } from '@/lib/linked';
import { LinksContainer } from '../links';
import { NEW_NOTE, nav, signedInOnly, useInsets } from '../common';
import { holdIdea } from '../quick/quickStore';
import { pickNotePhoto } from './pickNotePhoto';

const back = (topicId: ID | null) => (router.canGoBack() ? router.back() : router.navigate(topicId ? nav.topic(topicId) : nav.tab('ideas')));

const AUTOSAVE_MS = 1000;

/** Новая заметка начинается с названия */
const NEW_TEXT = '# ';

const MAX_PHOTOS = 3;

/** Текст заметки, в которой только фото */
const PHOTO_TEXT = 'Фото';

export const NoteContainer = signedInOnly(function Note({ id: routeId, topicId: routeTopic }: { id: ID; topicId: ID | null }) {
  // Новая заметка получает id сразу: при сохранении она уже в теме
  const [id] = useState(() => (routeId === NEW_NOTE ? uid() : routeId));
  const idea = useStore((s) => s.ideas.find((x) => x.id === id));
  const meId = useStore((s) => s.me?.id);
  const topicId = idea ? idea.topicId : routeTopic;
  const topic = useStore((s) => topicId ? s.topics.find((t) => t.id === topicId) : undefined);
  const root = idea && isTopicRoot(idea, topic);
  const topicTitle = topic?.title;
  const insets = useInsets();
  // Аккаунт, под которым открыли экран: после смены аккаунта отсюда ничего не пишем
  const [accountId] = useState(meId);
  const editable = meId === accountId && (!idea || idea.ownerId === meId);
  const existed = useRef(!!idea);
  if (idea) existed.current = true;

  // Текст при открытии; дальше его хранит поле, сюда приходит каждая правка
  const [initial] = useState(() => idea?.text ?? NEW_TEXT);
  const current = useRef(initial);
  const saved = useRef(initial);

  /** Свежее состояние для записи; null — писать нельзя: сменился аккаунт, заметка чужая или уже удалена */
  const writable = useCallback(() => {
    const st = useStore.getState();
    if (!st.me || st.me.id !== accountId) return null;
    const live = st.ideas.find((x) => x.id === id);
    if (live ? live.ownerId !== accountId : existed.current) return null;
    return { st, live };
  }, [accountId, id]);

  /** Записать текст вместе с фото; без своих правок текст берётся из хранилища — он может быть новее */
  const put = useCallback(
    ({ st, live }: NonNullable<ReturnType<typeof writable>>, photos?: string[]) => {
      const text = current.current;
      const next = live && text === saved.current ? live.text : text;
      st.putNote(id, live ? live.topicId : topicId, isBlankNote(parseNote(next)) ? PHOTO_TEXT : next, photos);
      saved.current = text;
      // Сразу, не дожидаясь рендера: удалённую после этого заметку нельзя создать заново
      if (useStore.getState().ideas.some((x) => x.id === id)) existed.current = true;
    },
    [id, topicId],
  );

  /**
   * В хранилище (оттуда — на сервер): пустая новая не создаётся; очищенная удаляется при уходе (final),
   * а пока пишут — просто не сохраняется (иначе экран закрылся бы посреди правки)
   */
  const commit = useCallback(
    (final = true) => {
      if (!editable || current.current === saved.current) return;
      const target = writable();
      if (!target) return;
      const text = current.current;
      const photos = target.live?.photos ?? [];
      if (isBlankNote(parseNote(text)) && !photos.length) {
        if (!final) return;
        if (target.live) target.st.dropIdea(id);
        saved.current = text;
      } else put(target);
    },
    [editable, id, put, writable],
  );

  // Сохраняется на ходу — через секунду после последней правки, как на iPhone
  const [hasContent, setHasContent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChange = useCallback(
    (text: string) => {
      current.current = text;
      if (!existed.current) setHasContent(!isBlankNote(parseNote(text)));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => commit(false), AUTOSAVE_MS);
    },
    [commit],
  );

  // Уход с экрана любым способом — сохранить (на iPhone заметка сохраняется сама)
  const navigation = useNavigation();
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => navigation.addListener('beforeRemove', () => commitRef.current()), [navigation]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      commitRef.current();
    };
  }, []);

  const photos = idea?.photos;
  const picking = useRef(false);
  const onAddPhoto = useCallback(async () => {
    if (picking.current || !writable()) return;
    picking.current = true;
    Keyboard.dismiss();
    try {
      const photo = await pickNotePhoto();
      if (!photo || !mounted.current) return;
      // Пока выбирали, заметку могли удалить или изменить, а аккаунт — сменить
      const target = writable();
      if (!target) return;
      const now = target.live?.photos ?? [];
      if (now.length >= MAX_PHOTOS) {
        target.st.notice(`Можно добавить до ${MAX_PHOTOS} фото`);
        return;
      }
      put(target, [...now, photo]);
    } catch {
      if (mounted.current) useStore.getState().notice('Не удалось добавить фото');
    } finally {
      picking.current = false;
    }
  }, [put, writable]);
  const onRemovePhoto = useCallback(
    (index: number) => {
      const photo = photos?.[index];
      const target = writable();
      if (!photo || !target?.live) return;
      // Список мог сдвинуться (двойное нажатие, другой телефон) — убираем именно то фото, на котором крестик
      const now = target.live.photos ?? [];
      const at = now[index] === photo ? index : now.indexOf(photo);
      if (at < 0) return;
      put(target, now.filter((_, i) => i !== at));
    },
    [photos, put, writable],
  );

  const onCopy = useCallback(() => {
    const text = notePlain(current.current);
    if (!text) return;
    Clipboard.setStringAsync(text)
      .then(() => useStore.getState().notice('Скопировано'))
      .catch(() => useStore.getState().notice('Не скопировалось'));
  }, []);

  // Заметку удалили (быстрые действия, другой телефон) — уходим
  useEffect(() => {
    if (existed.current && !idea) back(topicId);
  }, [idea, topicId]);

  const onDone = useCallback(() => {
    Keyboard.dismiss();
    commit(false);
  }, [commit]);
  const onBack = useCallback(() => back(topicId), [topicId]);
  const onMore = useCallback(() => {
    Keyboard.dismiss();
    commit();
    if (useStore.getState().ideas.some((x) => x.id === id)) holdIdea(id);
  }, [id, commit]);

  const caption = root || !topicTitle ? 'Заметки' : topicTitle;
  const linkSelf = useMemo(() => (idea ? noteRef(idea) : null), [idea]);
  const links = useMemo(() => linkSelf ? (
    <>
      {root && topicId ? <NoteChildren topicId={topicId} rootId={id} editable={editable} /> : null}
      <LinksContainer self={linkSelf} />
    </>
  ) : null, [linkSelf, root, topicId, id, editable]);

  return (
    <NoteScreen
      caption={caption}
      initial={initial}
      editable={editable}
      autoFocus={!idea}
      insets={insets}
      onChange={onChange}
      onBack={onBack}
      onMore={idea || hasContent ? onMore : undefined}
      onCopy={onCopy}
      onDone={onDone}
      links={links}
      photos={photos}
      onAddPhoto={editable && (photos?.length ?? 0) < MAX_PHOTOS ? onAddPhoto : undefined}
      onRemovePhoto={editable ? onRemovePhoto : undefined}
    />
  );
});
