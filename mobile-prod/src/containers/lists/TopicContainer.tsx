/**
 * Тема заметок (C-Topic, src/screens/sheets/TopicScreen). Тема — сама заметка: своя пишется сразу (название в заголовке,
 * текст — строками заметки, useNoteEditor), сохраняется по ГОТОВО (уйти с правками — «Сохранить изменения?»).
 * Новая тема (id NEW_NOTE) появляется при сохранении; нет названия — берётся первая строка текста. «+» — заметка внутри темы (C-Note),
 * своя тема — удалять заметки смахиванием, открывать группам, меню «⋯». Чужая открытая тема — только читать.
 * Пока экран открыт, голосовая заметка без названной темы ложится сюда. Потянуть вниз — обновить.
 */
import * as Clipboard from 'expo-clipboard';
import type { SelectAction } from '@/ui';
import { copyIdeasMany, moveIdeasMany } from './bulk';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { topicForId, topicProps, type TopicSnapshot } from '@/adapters/lists/topic';
import { PullScreen, PullScrollView } from '@/components/PullRefresh';
import { TopicShareSheet } from '@/components/TopicShareSheet';
import { openConfirm, openMenu } from '@/components/ActionMenu';
import { topicMenu } from '@/lib/ideas';
import { uid } from '@/lib/ids';
import { notePlain, parseNote, plainLine } from '@/lib/note';
import { noteDestinations, topicSheets } from '@/lib/noteTopic';
import { useStore } from '@/lib/store';
import { INBOX, type ID } from '@/lib/types';
import { TopicScreen } from '@/screens/sheets';
import type { LiftTarget } from '@/ui';
import { NEW_NOTE, NO_ME, nav, signedInOnly, useChrome, useClock, useInsets, usePersonColors, type StoreState } from '../common';
import { holdIdea } from '../quick/quickStore';
import { useSelection } from '../common/useSelection';
import { preloadNote } from './noteLoader';
import { useNoteEditor } from './useNoteEditor';
import { useUnsavedGuard } from './useUnsavedGuard';
import { noteRef } from '@/lib/linked';
import { LinksContainer, useHasLinks } from '../links';

/** Полный редактор заметки — грузится только по «Форматировать текст» */
const loadNoteScreen = () => import('@/screens/lists/NoteScreen').then((m) => ({ default: m.NoteScreen }));
const NoteScreen = lazy(loadNoteScreen);

const pickTopic = (s: StoreState): TopicSnapshot & { groups: StoreState['groups'] } => ({
  me: s.me ?? NO_ME,
  users: s.users,
  groups: s.groups,
  topics: s.topics,
  ideas: s.ideas,
});

const back = () => (router.canGoBack() ? router.back() : router.navigate(nav.tab('ideas')));
const deleteIdea = (id: ID) => useStore.getState().deleteIdea(id);
const hold = (id: ID, lift: LiftTarget) => holdIdea(id, lift);

/** Название новой темы без названия — первая строка текста */
const titleOf = (title: string, body: string) => title.trim() || (parseNote(body).map((b) => plainLine(b.text)).find(Boolean) ?? '').slice(0, 80);

export const TopicContainer = signedInOnly(function TopicRoute({ id: routeId }: { id: ID }) {
  const isNew = routeId === NEW_NOTE;
  // Новая тема получает id сразу: с первым словом она уже в списке
  const [id] = useState(() => (isNew ? uid() : routeId));
  // После форматирования поле темы создаётся заново — из сохранённого текста
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return <Topic key={version} id={id} isNew={isNew} onReload={reload} />;
});

function Topic({ id, isNew, onReload }: { id: ID; isNew: boolean; onReload: () => void }) {
  const s = useStore(useShallow(pickTopic));
  const insets = useInsets();
  const { onNavigate, onRec, me, hasNews, groupLabel, onPickGroup, onOpenFeed, onOpenSettings } = useChrome('ideas');
  const colors = usePersonColors(s);
  const { today } = useClock();
  const topic = topicForId(s, id);
  const params = useLocalSearchParams<{ sheet?: string }>();
  const inside = !!topic && !isNew && params.sheet === 'inside';
  // Тот же вид при входе с рабочего стола и по сохранённой ссылке.
  const direct = useMemo(() => !!topic && !isNew && !inside && topicSheets(s).has(topic), [s, topic, isNew, inside]);
  const sheet = inside || direct;
  const data = useMemo<ReturnType<typeof topicProps>>(() => {
    const full = topicProps(s, colors, id, today);
    // Лист — без заметок внутри: ни списка, ни выбора, ни копирования
    return sheet ? { ...full, ideas: [] } : full;
  }, [s, colors, id, today, sheet]);
  // В листе внутри папки название не правится — всегда текущее название папки
  const fixedTitle = inside ? topic?.title : undefined;
  const [sharing, setSharing] = useState(false);
  const inbox = id === INBOX && data.bodyText === null;
  // Новая — своя, даже пока её нет в хранилище
  const own = data.own || isNew;
  const exists = data.exists || isNew;
  const editable = own && !inbox;

  const [title, setTitle] = useState(() => topic?.title ?? '');
  const titleRef = useRef(title);
  const savedTitle = useRef(title);
  const ed = useNoteEditor(data.bodyText ?? '');
  const onChangeTitle = useCallback((t: string) => {
    const one = t.replace(/\s*\n\s*/g, ' ');
    titleRef.current = one;
    setTitle(one);
  }, []);
  // Форматирование: текст при открытии (null — закрыто) и текущий черновик
  const [format, setFormat] = useState<string | null>(null);
  const draft = useRef<{ base: string; text: string } | null>(null);
  const draftDirty = () => !!draft.current && draft.current.text !== draft.current.base;
  const dirty = useCallback(() => editable && (draftDirty() || ed.dirty() || titleRef.current !== savedTitle.current), [editable, ed]);
  /** Сохранить тему — по ГОТОВО (и перед заметкой внутри): без названия — первая строка текста; пустая не создаётся */
  const commit = useCallback(() => {
    if (!dirty()) return;
    const d = draft.current;
    const body = d ? d.text : ed.text();
    const typed = titleOf(fixedTitle ?? titleRef.current, body);
    // Всё очищено — у старой темы остаётся прежнее название
    const name = typed || (topic?.title ?? '');
    if (!name) return;
    useStore.getState().putTopic(id, name, body);
    if (!typed) {
      titleRef.current = name;
      setTitle(name);
    }
    if (d) d.base = d.text;
    ed.markSaved();
    savedTitle.current = titleRef.current;
  }, [dirty, ed, id, topic, fixedTitle]);
  const discard = useCallback(() => {
    ed.revert();
    titleRef.current = savedTitle.current;
    setTitle(savedTitle.current);
    draft.current = null;
    setFormat(null);
  }, [ed]);
  useUnsavedGuard(dirty, commit, discard);
  const done = useCallback(() => {
    Keyboard.dismiss();
    commit();
  }, [commit]);

  const bodyText = data.bodyText;
  const canFormat = editable && !!topic && bodyText !== null;
  const openFormat = useCallback(() => {
    if (!canFormat) return;
    loadNoteScreen()
      .then(() => {
        // Без правок — исходный текст: разбор по строкам не должен задеть форматирование
        const text = ed.dirty() ? ed.text() : (bodyText ?? '');
        draft.current = { base: text, text };
        setFormat(text);
      })
      .catch(() => useStore.getState().notice('Не удалось открыть редактор'));
  }, [canFormat, ed, bodyText]);
  const onFormatChange = useCallback((text: string) => {
    if (draft.current) draft.current.text = text;
  }, []);
  const formatDone = useCallback(() => {
    done();
    onReload();
  }, [done, onReload]);
  const formatBack = useCallback(() => {
    Keyboard.dismiss();
    const close = () => {
      draft.current = null;
      setFormat(null);
    };
    if (!draftDirty()) return close();
    openMenu({
      title: 'Сохранить изменения?',
      actions: [
        { label: 'Сохранить', onPress: formatDone },
        { label: 'Не сохранять', onPress: close },
      ],
    });
  }, [formatDone]);
  // «Назад» Android из форматирования — к теме
  useEffect(() => {
    if (format === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      formatBack();
      return true;
    });
    return () => sub.remove();
  }, [format, formatBack]);

  // Голос, начатый на этом экране, кладёт заметки в эту тему
  const voiceTopic = own && !inbox && !sheet && topic ? topic.id : null;
  useFocusEffect(
    useCallback(() => {
      useStore.getState().setVoiceTopic(voiceTopic);
      return () => useStore.getState().setVoiceTopic(null);
    }, [voiceTopic]),
  );

  const share = useCallback(() => setSharing(true), []);
  const closeShare = useCallback(() => setSharing(false), []);
  // Заметка внутри: новой темы ещё может не быть — сохраняем (без названия — «Новая тема»)
  const add = useCallback(() => {
    if (inbox) return router.push(nav.note(NEW_NOTE, null));
    if (!titleOf(titleRef.current, ed.text())) {
      const name = topic?.title || 'Новая папка';
      titleRef.current = name;
      setTitle(name);
    }
    // Заметка внутри — тема должна быть: сохраняем
    if (dirty() || !useStore.getState().topics.some((t) => t.id === id)) {
      const body = ed.text();
      useStore.getState().putTopic(id, titleOf(titleRef.current, body), body);
      ed.markSaved();
      savedTitle.current = titleRef.current;
    }
    router.push(nav.note(NEW_NOTE, id));
  }, [inbox, id, ed, dirty, topic]);
  // Выбор заметок — только в своей теме и в «Без темы»; в чужой удержание открывает просмотр
  const hasIdeas = data.ideas.length > 0;
  const canSelect = hasIdeas && ((own && !!topic) || inbox);
  const pickable = useMemo<ID[]>(() => (canSelect ? data.ideas.map((x) => x.id) : []), [canSelect, data.ideas]);
  const sel = useSelection(pickable, { resetKey: id });
  const { selected, cancel: cancelSelect } = sel;
  const deleteSelected = useCallback(() => {
    if (!selected?.length) return;
    openConfirm({
      title: `Удалить выбранные заметки: ${selected.length}?`,
      action: 'Удалить',
      onConfirm: () => {
        useStore.getState().deleteIdeas(selected);
        cancelSelect();
      },
    });
  }, [selected, cancelSelect]);
  // Действия выбранного: в другую тему, скопировать текст, удалить
  const chosen = selected ?? [];
  const selectActions: SelectAction[] = [
    {
      label: 'В папку',
      n: chosen.length,
      onPress: () => {
        const st = useStore.getState();
        const here = topic?.id ?? null;
        const targets = [
          ...(here ? [{ id: null as string | null, title: 'Без папки' }] : []),
          ...noteDestinations(st, st.me?.id).filter(t => t.id !== here).map((t) => ({ id: t.id as string | null, title: t.title })),
        ];
        const moveTo = (to: string | null, name: string) => {
          const move = () => {
            moveIdeasMany(chosen, to);
            cancelSelect();
          };
          // Тема открыта группам — заметки станут видны их участникам
          if (to && topicProps(s, colors, to).shared) {
            openConfirm({ title: `Папка «${name}» открыта группам: их участники увидят заметки (${chosen.length}). Перенести?`, action: 'Перенести', danger: false, onConfirm: move });
          } else move();
        };
        openMenu({ title: `В папку: ${chosen.length}`, actions: targets.map((t) => ({ label: t.title, onPress: () => moveTo(t.id, t.title) })) });
      },
    },
    { label: 'Копировать', n: chosen.length, onPress: () => (copyIdeasMany(chosen), cancelSelect()) },
    { label: 'Удалить', n: chosen.length, danger: true, onPress: deleteSelected },
  ];
  useEffect(() => {
    preloadNote().catch(() => {});
  }, []);
  // Тема целиком: название, её текст и заметки внутри (в порядке списка), через пустую строку
  const copy = useCallback(() => {
    const body = ed.text();
    const name = titleOf(fixedTitle ?? titleRef.current, body);
    const head = notePlain([name, body].filter((x) => x.trim()).join('\n'));
    const all = useStore.getState().ideas;
    const notes = data.ideas.flatMap((r) => {
      const idea = all.find((x) => x.id === r.id);
      const t = idea ? notePlain(idea.text) : '';
      return t ? [t] : [];
    });
    const text = [head, ...notes].filter(Boolean).join('\n\n');
    if (!text) return;
    Clipboard.setStringAsync(text)
      .then(() => useStore.getState().notice('Скопировано'))
      .catch(() => useStore.getState().notice('Не скопировалось'));
  }, [ed, data.ideas, fixedTitle]);
  const pickLink = useRef<(() => void) | null>(null);
  const more = useCallback(() => {
    Keyboard.dismiss();
    const linkItem = { label: 'Связать с записью', onPress: () => pickLink.current?.() };
    const copyItem = { label: 'Скопировать', onPress: copy };
    if (topic && own) {
      openMenu({
        title: topic.title,
        actions: [
          ...(canFormat ? [{ label: 'Форматировать текст', onPress: openFormat }] : []),
          copyItem,
          linkItem,
          // Архив и удаление — действия папки, в листе их нет; доступ самостоятельного листа — через onShare
          ...(sheet ? [] : [{ label: 'Другие действия', onPress: () => topicMenu(topic, share) }]),
        ],
      });
    } else if (topic) openMenu({ title: topic.title, actions: [copyItem, linkItem] });
  }, [topic, own, sheet, share, canFormat, openFormat, copy]);
  const open = useCallback((ideaId: ID) => router.push(nav.note(ideaId)), []);
  // Связи — у сохранённой темы
  const linkSelf = useMemo(() => (topic ? noteRef(topic) : null), [topic]);
  const hasLinks = useHasLinks(linkSelf);
  const links = useMemo(() => (linkSelf && hasLinks ? <LinksContainer self={linkSelf} /> : null), [linkSelf, hasLinks]);
  // Название показываем своё (правится), пока темы нет — пустое
  const shownTitle = editable && !inside ? title : data.title;

  if (format !== null)
    return (
      <View style={styles.fill}>
        <Suspense fallback={<View style={styles.fill} />}>
          <NoteScreen
            caption={shownTitle.trim() || data.title}
            initial={format}
            editable={canFormat}
            insets={insets}
            onChange={onFormatChange}
            onDone={formatDone}
            onBack={formatBack}
          />
        </Suspense>
      </View>
    );

  return (
    <PullScreen>
      <View style={styles.fill}>
        {linkSelf ? <LinksContainer self={linkSelf} pickRef={pickLink} /> : null}
        <TopicScreen
          {...data}
          title={shownTitle}
          caption={isNew && !topic ? 'Папка' : direct && own ? 'Заметка' : data.caption}
          onChangeTitle={editable && !inside ? onChangeTitle : undefined}
          focusTitle={isNew && !topic}
          body={
            data.bodyText !== null || isNew
              ? {
                  blocks: ed.blocks,
                  editable,
                  active: ed.active,
                  caret: ed.caret,
                  onChangeText: ed.onChangeText,
                  onBackspace: ed.onBackspace,
                  onToggleCheck: ed.onToggleCheck,
                  onFocus: ed.onFocus,
                  onTool: ed.onTool,
                  onStart: ed.focusEnd,
                }
              : undefined
          }
          insets={insets}
          Scroll={PullScrollView}
          sheet={sheet}
          onBack={back}
          access={!topic ? undefined : !topic.groupIds.length ? 'Только я' : topic.groupIds.map((g) => s.groups.find((x) => x.id === g)?.name).filter(Boolean).join(', ')}
          onShare={own && topic && !inside ? share : undefined}
          onAdd={own && exists ? (sheet ? () => router.push(nav.note(NEW_NOTE)) : add) : undefined}
          onMore={topic ? more : undefined}
          selected={selected}
          onToggleSelect={sel.toggle}
          onCancelSelect={cancelSelect}
          onDeleteSelected={deleteSelected}
          selectActions={selectActions}
          onSelectAll={sel.selectAll}
          allSelected={sel.allSelected}
          onDone={editable ? done : undefined}
          links={links}
          onCopy={data.bodyText !== null || isNew ? copy : undefined}
          onOpenIdea={open}
          onHoldIdea={canSelect ? sel.start : hold}
          onDeleteIdea={own ? deleteIdea : undefined}
          groupLabel={groupLabel}
          me={me}
          hasNews={hasNews}
          onPickGroup={onPickGroup}
          onOpenFeed={onOpenFeed}
          onOpenSettings={onOpenSettings}
          onNavigate={onNavigate}
          onRec={onRec}
        />
        <TopicShareSheet topicId={sharing && topic ? topic.id : null} onClose={closeShare} />
      </View>
    </PullScreen>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
