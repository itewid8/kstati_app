/**
 * Заметка внутри темы (C-Note, src/screens/lists/NoteScreen) — как «Заметки» на iPhone: своя правится в одном поле,
 * первая строка — название; сохраняется сама — на ходу, по ГОТОВО и при уходе с экрана (назад, жест, вкладка), без вопросов.
 * Очистили и вышли — спрашиваем: вернуть или удалить; новая (id NEW_NOTE) появляется в теме topicId при первом сохранении.
 * Чужая — только читать. «Скопировать» — текст без разметки в буфер обмена, «⋯» — быстрые действия (в дела, удалить).
 */
import * as Clipboard from 'expo-clipboard';
import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, Platform, Share } from 'react-native';
import { isTopicRoot, noteDestinations, noteTopicBlock, revertNoteTopic } from '@/lib/noteTopic';
import { NoteChildren } from './NoteChildren';
import { uid } from '@/lib/ids';
import { isBlankNote, notePlain, parseNote } from '@/lib/note';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { NoteScreen } from '@/screens/lists/NoteScreen';
import type { NoteEditorHandle } from '@/screens/lists/components/NoteEditor';
import { noteRef } from '@/lib/linked';
import { LinksContainer, useHasLinks } from '../links';
import { NEW_NOTE, nav, signedInOnly, useInsets } from '../common';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { holdIdea } from '../quick/quickStore';
import { dateOfStamp, dayMonthShort, timeOfStamp } from '@/adapters/common/when';
import { moveIdeasMany } from './bulk';
import { pickNotePhoto } from './pickNotePhoto';

const back = (topicId: ID | null) => (router.canGoBack() ? router.back() : router.navigate(topicId ? nav.topic(topicId) : nav.tab('ideas')));

const AUTOSAVE_MS = 1000;

/** Новая заметка начинается с названия */
const NEW_TEXT = '# ';

const MAX_PHOTOS = 3;

/** Текст заметки, в которой только фото */
const PHOTO_TEXT = 'Фото';

const blank = (text: string) => isBlankNote(parseNote(text));
const sameText = (a = '', b = '') => a.trim() === b.trim();
/** Текст для поля: у заметки только с фото он пустой */
const shownText = (note: { text: string; photos?: string[] }) => (note.text === PHOTO_TEXT && note.photos?.length ? NEW_TEXT : note.text);
/** Обе версии в одной заметке; если одна уже содержит другую — без повтора */
const bothTexts = (live: string, mine: string) => {
  if (blank(mine) || live.includes(mine.trim())) return live;
  if (blank(live) || mine.includes(live.trim())) return mine;
  return `${live}\n\n${mine}`;
};

/** «20 дек 2026 · 10:24» */
const stampText = (stamp: string) => {
  const day = dateOfStamp(stamp);
  // Год нужен только у прошлогодних заметок
  const year = day.slice(0, 4) === String(new Date().getFullYear()) ? '' : ` ${day.slice(0, 4)}`;
  return `${dayMonthShort(day).toLowerCase()}${year}, ${timeOfStamp(stamp)}`;
};

export const NoteContainer = signedInOnly(function Note({ id: routeId, topicId: routeTopic }: { id: ID; topicId: ID | null }) {
  // Новая заметка получает id сразу: при сохранении она уже в теме
  const [id] = useState(() => (routeId === NEW_NOTE ? uid() : routeId));
  const idea = useStore((s) => s.ideas.find((x) => x.id === id));
  const meId = useStore((s) => s.me?.id);
  const [voiceDraft] = useState(() => {
    const seed = useStore.getState().voiceNoteSeed;
    return !idea && seed?.id === id && seed.ownerId === meId ? seed : null;
  });
  useEffect(() => {
    if (voiceDraft && useStore.getState().voiceNoteSeed === voiceDraft) useStore.setState({ voiceNoteSeed: null });
  }, [voiceDraft]);
  const topicId = idea ? idea.topicId : routeTopic;
  const topic = useStore((s) => topicId ? s.topics.find((t) => t.id === topicId && t.ownerId === (idea?.ownerId ?? meId)) : undefined);
  const root = idea && isTopicRoot(idea, topic);
  const topicTitle = topic?.title ?? (!idea ? voiceDraft?.newTopic : null);
  const insets = useInsets();
  // Аккаунт, под которым открыли экран: после смены аккаунта отсюда ничего не пишем
  const [accountId] = useState(meId);
  const editable = meId === accountId && (!idea || idea.ownerId === meId);
  const existed = useRef(!!idea);
  if (idea) existed.current = true;

  // Текст при открытии; дальше его хранит поле, сюда приходит каждая правка
  const [{ text: initial, revision }, setRestored] = useState(() => ({
    text: idea ? shownText(idea) : voiceDraft?.text || NEW_TEXT,
    revision: 0,
  }));
  // Последний непустой текст поля — его возвращает «Вернуть текст»
  const lastText = useRef(initial);
  const editor = useRef<NoteEditorHandle>(null);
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
  const saved = useRef(voiceDraft ? NEW_TEXT : initial);
  /** Показать в поле текст, пришедший не от человека */
  const load = useCallback((text: string) => {
    current.current = text;
    lastText.current = text;
    setHasContent(!blank(text));
    editor.current?.setText(text);
  }, []);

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
      let text = current.current;
      if (live && text !== saved.current && !sameText(live.text, stored.current)) {
        // Изменили и здесь, и снаружи: ничего не теряем
        text = bothTexts(shownText(live), text);
        stored.current = live.text;
        if (text !== current.current) load(text);
        st.notice('Заметку изменили параллельно — проверьте текст');
      }
      const next = live && text === saved.current ? live.text : text;
      const kept = photos ?? (hiddenRef.current.length ? visible(live) : undefined);
      const destination = live ? live.topicId : voiceDraft?.newTopic ? st.createTopic(voiceDraft.newTopic) : topicId;
      st.putNote(id, destination, isBlankNote(parseNote(next)) ? PHOTO_TEXT : next, kept);
      if (hiddenRef.current.length) hide([]);
      if (!live || text !== saved.current) stored.current = useStore.getState().ideas.find((x) => x.id === id)?.text;
      saved.current = text;
      // Сразу, не дожидаясь рендера: удалённую после этого заметку нельзя создать заново
      if (useStore.getState().ideas.some((x) => x.id === id)) existed.current = true;
    },
    [hide, id, load, topicId, visible, voiceDraft],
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
      const own = sameText(live.text, stored.current) && !blank(lastText.current) ? lastText.current : live.text;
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
        stored.current = target.live.text;
        setHasContent(true);
        setRestored((r) => ({ text: target.text, revision: r.revision + 1 }));
        commit();
      } else stepPhoto(true);
      if (!mounted.current) router.push(nav.note(id));
    };
    const remove = () => {
      const target = emptied();
      const before = now.live.photos ?? [];
      const after = target?.live.photos ?? [];
      // Пока меню было открыто, заметку могли изменить
      if (!target || target.live.text !== now.live.text || after.length !== before.length || after.some((p, i) => p !== before[i])) {
        useStore.getState().notice('Заметка изменилась — удаление отменено');
        return;
      }
      target.st.deleteIdeas([id]);
    };
    Keyboard.dismiss();
    openMenu({
      title: sameText(now.live.text, stored.current) ? 'В заметке ничего не осталось' : 'Вы очистили заметку, но её изменили в другом месте',
      actions: [
        { label: now.text ? 'Вернуть текст' : 'Вернуть фото', onPress: restore },
        { label: 'Удалить', danger: true, onPress: remove },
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
      if (!blank(text)) lastText.current = text;
      setHasContent(!blank(text));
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

  // Свернули приложение или закрыли вкладку — сохранить сразу, без вопросов
  useEffect(() => {
    const flush = () => commitRef.current();
    if (Platform.OS === 'web') {
      const onHidden = () => {
        if (document.visibilityState === 'hidden') flush();
      };
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', onHidden);
      return () => {
        window.removeEventListener('pagehide', flush);
        document.removeEventListener('visibilitychange', onHidden);
      };
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') flush();
    });
    return () => sub.remove();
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
  /** true — рисунок в заметке, окно можно закрыть */
  const onSketchSave = useCallback((jpeg: string): boolean => {
    if (!jpeg) return false;
    // Пока рисовали, могли смениться аккаунт, заметка или число фото
    const target = writable();
    if (!target) {
      useStore.getState().notice('Рисунок не добавлен: заметка недоступна');
      return false;
    }
    const now = visible(target.live);
    if (now.length >= MAX_PHOTOS) {
      target.st.notice(`Можно добавить до ${MAX_PHOTOS} фото`);
      return false;
    }
    put(target, [...now, jpeg]);
    const count = useStore.getState().ideas.find((x) => x.id === id)?.photos?.length ?? 0;
    if (count > now.length) return true;
    useStore.getState().notice('Рисунок не добавлен');
    return false;
  }, [id, put, visible, writable]);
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

  const onShare = useCallback(() => {
    const message = notePlain(current.current);
    if (!message) return;
    // В браузере без системного окна «Поделиться» текст просто копируем
    if (Platform.OS === 'web' && typeof navigator.share !== 'function') { onCopy(); return; }
    Share.share({ message }).catch((e: unknown) => {
      if (!(e instanceof Error && e.name === 'AbortError')) onCopy();
    });
  }, [onCopy]);

  // Сворачивание — личный вид, а не правка: дата заметки не меняется
  const collapsed = useStore((st) => st.collapsedSections);
  const foldPrefix = `note:${id}:`;
  const folds = useMemo(() => collapsed.filter((k) => k.startsWith(foldPrefix)).map((k) => k.slice(foldPrefix.length)), [collapsed, foldPrefix]);
  const onFold = useCallback((section: string) => useStore.getState().toggleSection(foldPrefix + section), [foldPrefix]);

  // Текст изменили снаружи: без своих правок показываем новый, со своими — обе версии сохранит put
  useEffect(() => {
    if (!idea || meId !== accountId) return;
    const live = useStore.getState().ideas.find((x) => x.id === id);
    if (!live || sameText(live.text, stored.current)) return;
    if (editable && current.current !== saved.current) return;
    const text = shownText(live);
    stored.current = live.text;
    saved.current = text;
    load(text);
  }, [accountId, editable, id, idea, load, meId]);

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
  const pickLink = useRef<(() => void) | null>(null);
  const onMore = useCallback(() => {
    Keyboard.dismiss();
    commit();
    if (askEmpty()) return;
    const st = useStore.getState();
    const live = st.ideas.find((x) => x.id === id);
    if (!live) return;
    const rootTopic = st.topics.find((t) => t.id === live.topicId);
    if (!editable || !writable() || !rootTopic || !isTopicRoot(live, rootTopic)) {
      openMenu({
        title: 'Заметка',
        actions: [
          { label: 'Связать с записью', onPress: () => pickLink.current?.() },
          { label: 'Другие действия', onPress: () => holdIdea(id) },
        ],
      });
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
        { label: 'Связать с записью', onPress: () => pickLink.current?.() },
        ...(alone ? [{ label: 'Вернуть в заметки', onPress: onRevert }] : []),
        { label: 'Другие действия', onPress: () => { if (writable()?.live) holdIdea(id); } },
      ],
    });
  }, [askEmpty, id, commit, editable, onRevert, writable]);

  const caption = root || !topicTitle ? 'Заметки' : topicTitle;
  const linkSelf = useMemo(() => (idea ? noteRef(idea) : null), [idea]);
  const hasLinks = useHasLinks(linkSelf);
  const links = useMemo(() => linkSelf && (hasLinks || root) ? (
    <>
      {root && topicId ? <NoteChildren topicId={topicId} rootId={id} editable={editable} /> : null}
      {hasLinks ? <LinksContainer self={linkSelf} /> : null}
    </>
  ) : null, [linkSelf, hasLinks, root, topicId, id, editable]);

  const groups = useStore((s) => s.groups);
  const onTopic = useCallback(() => {
    Keyboard.dismiss();
    commit();
    const st = useStore.getState();
    const live = st.ideas.find((x) => x.id === id);
    if (!live || !writable()) return;
    const targets = [
      ...(live.topicId ? [{ id: null as ID | null, title: 'Без папки', open: false }] : []),
      ...noteDestinations(st, st.me?.id).filter(t => t.id !== live.topicId).map((t) => ({ id: t.id as ID | null, title: t.title, open: t.groupIds.length > 0 })),
    ];
    if (!targets.length) return st.notice('Других папок пока нет');
    openMenu({
      title: 'Перенести в папку',
      actions: [...targets.map((t) => ({
        label: t.title,
        onPress: () => {
          const move = () => moveIdeasMany([id], t.id);
          // Тема открыта группам: заметку увидят новые люди
          if (t.open) openConfirm({ title: `Папка «${t.title}» открыта группам: их участники увидят заметку. Перенести?`, action: 'Перенести', danger: false, onConfirm: move });
          else move();
        },
      })), ...(targets.length === 1 ? [{ label: 'Оставить как есть', onPress: () => {} }] : [])],
    });
  }, [commit, id, writable]);
  const shownIn = topic?.groupIds.map((g) => groups.find((x) => x.id === g)?.name).filter(Boolean).join(', ');
  const stamp = idea ? stampText(idea.updatedAt ?? idea.createdAt) : undefined;

  return (
    <>
    <NoteScreen
      caption={caption}
      onTopic={editable && idea && !root ? onTopic : undefined}
      stamp={stamp}
      access={idea ? { label: shownIn || (idea.ownerId === meId ? 'Только я' : 'Общая папка'), shared: !!shownIn || idea.ownerId !== meId } : undefined}
      initial={initial}
      editable={editable}
      revision={revision}
      autoFocus={!idea || revision > 0}
      insets={insets}
      onChange={onChange}
      onBack={onBack}
      onMore={idea || hasContent ? onMore : undefined}
      onShare={hasContent ? onShare : undefined}
      folds={folds}
      onFold={idea ? onFold : undefined}
      onDone={onDone}
      links={links}
      photos={photos}
      onAddPhoto={editable && (photos?.length ?? 0) < MAX_PHOTOS ? onAddPhoto : undefined}
      editor={editor}
      onSketchSave={editable ? onSketchSave : undefined}
      canSketch={(photos?.length ?? 0) < MAX_PHOTOS}
      onRemovePhoto={editable ? onRemovePhoto : undefined}
      onReplacePhoto={editable ? onReplacePhoto : undefined}
      onUndoPhoto={editable && steps.undo ? onUndoPhoto : undefined}
      onRedoPhoto={editable && steps.redo ? onRedoPhoto : undefined}
    />
    {linkSelf ? <LinksContainer self={linkSelf} pickRef={pickLink} /> : null}
    </>
  );
});
