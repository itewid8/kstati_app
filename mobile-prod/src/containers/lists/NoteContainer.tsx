/**
 * Заметка внутри темы (C-Note, src/screens/lists/NoteScreen) — как «Заметки» на iPhone: своя правится в одном поле,
 * первая строка — название; сохраняется сама — на ходу, по ГОТОВО и при уходе с экрана (назад, жест, вкладка), без вопросов.
 * Очистили и вышли — спрашиваем: вернуть или удалить; новая (id NEW_NOTE) появляется в теме topicId при первом сохранении.
 * Чужая — только читать. «Скопировать» — текст без разметки в буфер обмена, «⋯» — быстрые действия (в дела, удалить).
 */
import * as Clipboard from 'expo-clipboard';
import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { isTopicRoot, noteTopicBlock, revertNoteTopic } from '@/lib/noteTopic';
import { NoteChildren } from './NoteChildren';
import { uid } from '@/lib/ids';
import { isBlankNote, notePlain, parseNote } from '@/lib/note';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { NoteScreen } from '@/screens/lists/NoteScreen';
import { noteRef } from '@/lib/linked';
import { LinksContainer } from '../links';
import { NEW_NOTE, nav, signedInOnly, useInsets } from '../common';
import { openMenu } from '@/components/ActionMenu';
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
  const [{ text: initial, revision }, setRestored] = useState(() => ({
    text: !idea || (idea.text === PHOTO_TEXT && idea.photos?.length) ? NEW_TEXT : idea.text,
    revision: 0,
  }));
  const original = useRef(initial);
  // Что в хранилище после нашей записи: отличается — заметку изменили параллельно
  const stored = useRef(idea?.text);
  // Последнее фото заметки без текста: скрыто сразу, из хранилища уходит с текстом или вместе с заметкой
  const [hidden, setHidden] = useState<string[]>([]);
  const hiddenRef = useRef(hidden);
  const hide = useCallback((list: string[]) => {
    hiddenRef.current = list;
    setHidden(list);
  }, []);
  const visible = useCallback(
    (note?: { photos?: string[] }) => (note?.photos ?? []).filter((p) => !hiddenRef.current.includes(p)),
    [],
  );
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
      const kept = photos ?? (hiddenRef.current.length ? visible(live) : undefined);
      st.putNote(id, live ? live.topicId : topicId, isBlankNote(parseNote(next)) ? PHOTO_TEXT : next, kept);
      if (hiddenRef.current.length) hide([]);
      if (!live || text !== saved.current) stored.current = useStore.getState().ideas.find((x) => x.id === id)?.text;
      saved.current = text;
      // Сразу, не дожидаясь рендера: удалённую после этого заметку нельзя создать заново
      if (useStore.getState().ideas.some((x) => x.id === id)) existed.current = true;
    },
    [hide, id, topicId, visible],
  );

  /**
   * В хранилище (оттуда — на сервер): пустая новая не создаётся,
   * очищенная не сохраняется — при уходе решает askEmpty
   */
  const commit = useCallback(
    () => {
      if (!editable) return;
      const target = writable();
      if (!target) return;
      const text = current.current;
      const photos = visible(target.live);
      if (isBlankNote(parseNote(text)) && !photos.length) return;
      if (text !== saved.current || hiddenRef.current.length) put(target);
    },
    [editable, put, visible, writable],
  );

  // Удалённые фото по шагам: до pos — удалены, после — возвращены
  const log = useRef<{ items: { photo: string; index: number }[]; pos: number }>({ items: [], pos: 0 });
  const [steps, setSteps] = useState({ undo: false, redo: false });
  const track = useCallback((items: { photo: string; index: number }[], pos: number) => {
    log.current = { items, pos };
    setSteps({ undo: pos > 0, redo: pos < items.length });
  }, []);
  const removeAt = useCallback(
    (target: NonNullable<ReturnType<typeof writable>>, now: string[], at: number) => {
      const rest = now.filter((_, i) => i !== at);
      if (rest.length || !isBlankNote(parseNote(current.current))) put(target, rest);
      else hide([...hiddenRef.current, ...now]);
    },
    [hide, put],
  );
  const stepPhoto = useCallback(
    (undo: boolean) => {
      const { items, pos } = log.current;
      const item = items[undo ? pos - 1 : pos];
      const target = writable();
      if (!item || !target?.live) return;
      const now = visible(target.live);
      if (undo) {
        if (now.length >= MAX_PHOTOS) {
          target.st.notice(`Можно добавить до ${MAX_PHOTOS} фото`);
          return;
        }
        put(target, [...now.slice(0, item.index), item.photo, ...now.slice(item.index)]);
        track(items, pos - 1);
        return;
      }
      const at = now[item.index] === item.photo ? item.index : now.indexOf(item.photo);
      if (at < 0) return track(items.slice(0, pos), pos);
      removeAt(target, now, at);
      track(items, pos + 1);
    },
    [put, removeAt, track, visible, writable],
  );
  const onUndoPhoto = useCallback(() => stepPhoto(true), [stepPhoto]);
  const onRedoPhoto = useCallback(() => stepPhoto(false), [stepPhoto]);

  /** Сохранённую заметку опустошили — спросить, что с ней делать; false — спрашивать не о чем */
  const askEmpty = useCallback((): boolean => {
    const emptied = () => {
      const target = editable ? writable() : null;
      if (!target?.live || !isBlankNote(parseNote(current.current)) || visible(target.live).length) return null;
      if (current.current === saved.current && !hiddenRef.current.length) return null;
      const { st, live } = target;
      const own = live.text === stored.current && !isBlankNote(parseNote(original.current)) ? original.current : live.text;
      return { st, live, text: own === PHOTO_TEXT && live.photos?.length ? '' : own };
    };
    const now = emptied();
    if (!now) return false;
    const restore = () => {
      const target = emptied();
      if (!target) return;
      if (target.text) {
        current.current = target.text;
        saved.current = target.live.text;
        setHasContent(true);
        setRestored((r) => ({ text: target.text, revision: r.revision + 1 }));
        commit();
      } else stepPhoto(true);
      if (!mounted.current) router.push(nav.note(id));
    };
    Keyboard.dismiss();
    openMenu({
      title: 'В заметке ничего не осталось',
      actions: [
        { label: now.text ? 'Вернуть текст' : 'Вернуть фото', onPress: restore },
        { label: 'Удалить', danger: true, onPress: () => { emptied()?.st.deleteIdeas([id]); } },
      ],
    });
    return true;
  }, [commit, editable, id, stepPhoto, visible, writable]);

  // Сохраняется на ходу — через секунду после последней правки, как на iPhone
  const [hasContent, setHasContent] = useState(() => !isBlankNote(parseNote(initial)));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChange = useCallback(
    (text: string) => {
      current.current = text;
      setHasContent(!isBlankNote(parseNote(text)));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => commit(), AUTOSAVE_MS);
    },
    [commit],
  );

  // Уход с экрана любым способом — сохранить (на iPhone заметка сохраняется сама)
  const navigation = useNavigation();
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const askRef = useRef(askEmpty);
  askRef.current = askEmpty;
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    commitRef.current();
    if (askRef.current()) e.preventDefault();
  }), [navigation]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      commitRef.current();
      askRef.current();
    };
  }, []);

  const allPhotos = idea?.photos;
  const photos = useMemo(() => (hidden.length ? allPhotos?.filter((p) => !hidden.includes(p)) : allPhotos), [allPhotos, hidden]);
  // Системный свайп не остановить из beforeRemove — на опустевшей заметке он выключен
  const lockGesture = editable && !!idea && !hasContent && !photos?.length;
  useEffect(() => {
    if (!lockGesture) return;
    navigation.setOptions({ gestureEnabled: false });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [lockGesture, navigation]);
  const picking = useRef(false);
  const pickPhoto = useCallback(async (replace?: { index: number; photo: string }) => {
    if (picking.current || !writable()) return;
    picking.current = true;
    Keyboard.dismiss();
    try {
      const photo = await pickNotePhoto();
      if (!photo || !mounted.current) return;
      // Пока выбирали, заметку могли удалить или изменить, а аккаунт — сменить
      const target = writable();
      if (!target) return;
      const now = visible(target.live);
      if (replace) {
        const at = now[replace.index] === replace.photo ? replace.index : now.indexOf(replace.photo);
        if (at < 0) target.st.notice('Этого фото уже нет в заметке');
        else put(target, now.map((p, i) => (i === at ? photo : p)));
        return;
      }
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
  }, [put, visible, writable]);
  const onSketchSave = useCallback((jpeg: string) => {
    if (!jpeg) return;
    // Пока рисовали, могли смениться аккаунт, заметка или число фото
    const target = writable();
    if (!target) {
      useStore.getState().notice('Рисунок не добавлен: заметка недоступна');
      return;
    }
    const now = visible(target.live);
    if (now.length >= MAX_PHOTOS) {
      target.st.notice(`Можно добавить до ${MAX_PHOTOS} фото`);
      return;
    }
    put(target, [...now, jpeg]);
  }, [put, visible, writable]);
  const onAddPhoto = useCallback(() => void pickPhoto(), [pickPhoto]);
  const onReplacePhoto = useCallback(
    (index: number) => {
      const photo = photos?.[index];
      if (photo) void pickPhoto({ index, photo });
    },
    [photos, pickPhoto],
  );
  const onRemovePhoto = useCallback(
    (index: number) => {
      const photo = photos?.[index];
      const target = writable();
      if (!photo || !target?.live) return;
      // Список мог сдвинуться (двойное нажатие, другой телефон) — убираем именно то фото, на котором крестик
      const now = visible(target.live);
      const at = now[index] === photo ? index : now.indexOf(photo);
      if (at < 0) return;
      removeAt(target, now, at);
      const { items, pos } = log.current;
      track([...items.slice(0, pos), { photo, index: at }], pos + 1);
    },
    [photos, removeAt, track, visible, writable],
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
    commit();
  }, [commit]);
  const onBack = useCallback(() => back(topicId), [topicId]);
  const onRevert = useCallback(() => {
    commit();
    const result = { error: '' };
    useStore.setState((s) => {
      if (!accountId || s.me?.id !== accountId) {
        result.error = 'Аккаунт сменился — откройте заметку заново';
        return s;
      }
      result.error = noteTopicBlock(s, accountId, id) ?? '';
      return revertNoteTopic(s, accountId, id, new Date().toISOString()) ?? s;
    });
    useStore.getState().notice(result.error || 'Возвращено в заметки');
  }, [accountId, commit, id]);
  const onMore = useCallback(() => {
    Keyboard.dismiss();
    commit();
    if (askEmpty()) return;
    const st = useStore.getState();
    const live = st.ideas.find((x) => x.id === id);
    if (!live) return;
    const rootTopic = st.topics.find((t) => t.id === live.topicId);
    if (!editable || !writable() || !rootTopic || !isTopicRoot(live, rootTopic)) {
      holdIdea(id);
      return;
    }
    const alone = !st.ideas.some((x) => x.id !== id && x.topicId === rootTopic.id);
    openMenu({
      title: rootTopic.title,
      actions: [
        {
          label: 'Добавить заметку',
          onPress: () => {
            if (writable()?.live?.topicId === rootTopic.id) router.push(nav.note(NEW_NOTE, rootTopic.id));
          },
        },
        ...(alone ? [{ label: 'Вернуть в заметки', onPress: onRevert }] : []),
        { label: 'Другие действия', onPress: () => { if (writable()?.live) holdIdea(id); } },
      ],
    });
  }, [askEmpty, id, commit, editable, onRevert, writable]);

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
      revision={revision}
      autoFocus={!idea || revision > 0}
      insets={insets}
      onChange={onChange}
      onBack={onBack}
      onMore={idea || hasContent ? onMore : undefined}
      onCopy={onCopy}
      onDone={onDone}
      links={links}
      photos={photos}
      onAddPhoto={editable && (photos?.length ?? 0) < MAX_PHOTOS ? onAddPhoto : undefined}
      onSketchSave={editable ? onSketchSave : undefined}
      onRemovePhoto={editable ? onRemovePhoto : undefined}
      onReplacePhoto={editable ? onReplacePhoto : undefined}
      onUndoPhoto={editable && steps.undo ? onUndoPhoto : undefined}
      onRedoPhoto={editable && steps.redo ? onRedoPhoto : undefined}
    />
  );
});
