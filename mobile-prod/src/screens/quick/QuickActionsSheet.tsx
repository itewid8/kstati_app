/**
 * Быстрые действия по удержанию (C-QuickTask, C-QuickWish, C-QuickWatch, C-QuickIdea). Презентационный экран поверх
 * всего: затемнение, нижнее окно (ручка, карточка записи, плитки, необязательный ряд «Перенести» / «В тему»,
 * «Закрыть» / «Удалить») и нажатый элемент, поднятый над затемнением (lift). Окно: тонкая линия и скругление сверху,
 * поля 8 / 16 / 18 + safe area, между блоками 10.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { Icon, LIFT_GAP, MENU_WIDTH, fonts, liftFrame, liftShift, size as S, space, useDesktop, useEscape, useTheme } from '@/ui';
import { QuickCard } from './components/QuickCard';
import { QuickLift } from './components/QuickLift';
import { QuickSegments, QuickTiles } from './components/QuickTiles';
import { FilmPreview, LinkCards, capitalize } from './components/LinkCards';
import type { QuickActionsSheetProps } from './types';
import { KIND_LABEL, type WatchItem } from '@/lib/types';

type FilmDetails = { item: WatchItem; group: string; author: string };
/** Подробности дела для телефона; links — готовая кнопка связи с окном выбора */
type TaskDetails = { note?: string | null; group: string; period: string; done: boolean; links?: ReactNode;
  /** Почему менять нельзя; unsent — своя правка, которую сервер не принял */
  locked?: string;
  /** Своё напоминание: «За 30 минут» */
  remind?: string; unsent?: { text: string; onPress: () => void } };

/** Подробности желания для телефона */
/** ownerOf — «Олега»: чьё желание */
type WishDetails = { own: boolean; ownerOf: string; color: string; received: boolean };

/** Полные подписи в шторке дела; чего здесь нет — подпись из данных */
const TASK_LABEL: Partial<Record<string, string>> = {
  copy: 'Скопировать',
  plan: 'В план',
  openPlan: 'Открыть план',
  tomorrow: 'Завтра',
  hour: '+1 час',
  date: 'Выбрать дату…',
  weekend: 'Выходные',
};
const MOVE_KEYS: readonly string[] = ['tomorrow', 'hour', 'date'];

const SCRIM_MS = 140;
const SHEET_MS = 220;

/** Карточка фильма на телефоне: шапка и кнопки закреплены, середина прокручивается. */
function FilmSheet({ film, deletable, bottomInset = 0, onTile, onClose, onDelete }: QuickActionsSheetProps & { film: FilmDetails }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const win = useWindowDimensions();
  useEscape(onClose, true);
  const { item, group, author } = film;
  const watched = Boolean(item.watchedAt);
  const narrow = win.width < 350;
  const rows = [
    ['Группа', group || '—'],
    ['Кто добавил', author || '—'],
    ['Статус', watched ? 'Посмотрели' : 'В очереди'],
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: dark ? c.scrim : 'rgba(20,20,20,0.23)' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(SHEET_MS)}
        accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), backgroundColor: c.bg, paddingBottom: (narrow ? 14 : 17) + bottomInset }]}
      >
        <View style={[styles.filmGrabber, { backgroundColor: c.border }]} />
        <View style={[styles.filmHeader, narrow && { marginBottom: 6 }]}>
          <Text style={[styles.filmKind, { color: c.muted }]}>{item.kind ? capitalize(KIND_LABEL[item.kind]) : 'Фильм'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.filmClose}>
            <Icon name="close" size={22} strokeWidth={1.7} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <FilmPreview item={item} />
          <View style={[styles.filmFacts, narrow && styles.filmFactsNarrow, { borderColor: c.hair }]}>
            {rows.map(([label, value]) => (
              <View key={label} style={[styles.filmFact, narrow && styles.filmFactNarrow]}>
                <Text style={[styles.filmFactText, { color: c.muted }]}>{label}</Text>
                <Text style={[styles.filmFactText, styles.filmFactValue, { color: c.text }]}>{value}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={styles.filmActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={watched ? 'В очередь' : 'Посмотрели'} onPress={() => onTile?.('watched')} style={[styles.filmButton, { backgroundColor: dark ? '#213f30' : '#dcefe5' }]}>
            {!watched && <Icon name="check" size={20} strokeWidth={1.9} color={c.success} />}
            <Text style={[styles.filmButtonLabel, { color: c.success }]}>{watched ? 'В очередь' : 'Посмотрели'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onTile?.('edit')} style={[styles.filmButton, { backgroundColor: c.text }]}>
            <Text style={[styles.filmButtonLabel, { color: c.bg }]}>Изменить</Text>
          </Pressable>
        </View>
        {deletable ? (
          <Pressable accessibilityRole="button" onPress={onDelete} style={styles.filmDelete}>
            <Text style={[styles.filmButtonLabel, { color: c.red }]}>Удалить</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Желание на телефоне: описание целиком, все ссылки, получение или подарок */
function WishSheet({ wish, card, tiles, deletable, bottomInset = 0, onTile, onClose, onDelete }: QuickActionsSheetProps & { wish: WishDetails }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const win = useWindowDimensions();
  useEscape(onClose, true);
  const narrow = win.width < 350;
  const main = tiles.find((t) => t.key === 'received' || t.key === 'gift');
  const second = tiles.find((t) => t.key === 'edit') ?? tiles.find((t) => t.key === 'toTask');
  const links = card.links ?? [];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: dark ? c.scrim : 'rgba(20,20,20,0.23)' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(SHEET_MS)} accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), backgroundColor: c.bg, paddingBottom: (narrow ? 12 : 15) + bottomInset }]}>
        <View style={[styles.filmGrabber, { backgroundColor: c.border }]} />
        <View style={[styles.filmHeader, { marginBottom: 0 }]}>
          <View style={[styles.wishMark, { backgroundColor: wish.color }]} />
          <Text style={[styles.filmKind, { color: c.muted }]}>{wish.own ? 'Моё желание' : `Желание ${wish.ownerOf}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.filmClose}>
            <Icon name="close" size={22} strokeWidth={1.7} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <Text accessibilityRole="header" style={[styles.taskKind, { color: c.text }]}>{card.title}</Text>
          {wish.own && card.meta ? <Text style={[styles.taskMeta, { color: c.muted }]}>{card.meta}</Text> : null}
          {card.description ? (
            <>
              <Text style={[styles.wishLabel, { color: c.muted }]}>Описание</Text>
              <Text style={[styles.wishText, { color: c.text }]}>{card.description}</Text>
            </>
          ) : null}
          {links.length ? (
            <>
              <Text style={[styles.wishLabel, { color: c.muted }]}>{links.length > 1 ? `Ссылки · ${links.length}` : 'Ссылка'}</Text>
              <LinkCards urls={links} outlined previews="load" />
            </>
          ) : null}
          {!wish.own && main && !main.disabled ? <Text style={[styles.wishLabel, { color: c.muted }]}>{`Ваш выбор увидят все участники группы, кроме ${wish.ownerOf}.`}</Text> : null}
        </ScrollView>
        <View style={styles.filmActions}>
          {main ? (
            <Pressable accessibilityRole="button" disabled={main.disabled} accessibilityState={{ disabled: !!main.disabled }} onPress={() => onTile?.(main.key)}
              style={[styles.filmButton, { backgroundColor: !wish.own ? c.text : dark ? '#213f30' : '#dcefe5' }, main.disabled && styles.taskDisabled]}>
              {!wish.own || wish.received || main.disabled ? null : <Icon name="check" size={20} strokeWidth={1.9} color={c.success} />}
              <Text style={[styles.filmButtonLabel, { color: wish.own ? c.success : c.bg }]}>{main.label}</Text>
            </Pressable>
          ) : null}
          {second && (wish.own || !main) ? (
            <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={[styles.filmButton, { backgroundColor: c.text }]}>
              <Text style={[styles.filmButtonLabel, { color: c.bg }]}>{second.label}</Text>
            </Pressable>
          ) : null}
        </View>
        {second && !wish.own && main ? (
          <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={styles.filmDelete}>
            <Text style={[styles.filmButtonLabel, { color: c.accent }]}>{second.label}</Text>
          </Pressable>
        ) : null}
        {deletable ? (
          <Pressable accessibilityRole="button" onPress={onDelete} style={styles.filmDelete}>
            <Text style={[styles.filmButtonLabel, { color: c.red }]}>Удалить</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Дело на телефоне: шапка и «Ещё» закреплены, остальное прокручивается. Набор действий — строго из tiles и section. */
function TaskSheet({ task, card, tiles, section, deletable, bottomInset = 0, onTile, onSegment, onClose, onDelete, onUndo }: QuickActionsSheetProps & { task: TaskDetails }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const win = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  useEscape(onClose, true);
  const narrow = win.width < 350;

  const done = tiles.find((t) => t.key === 'done');
  const isDone = task.done;
  // Без права правки рядом с выполнением — «Напомнить»
  const second = tiles.find((t) => t.key === 'edit') ?? tiles.find((t) => t.key === 'remind');
  const moreTiles = tiles.filter((t) => t !== done && t !== second);
  const segments = section?.segments ?? [];
  const moves = MOVE_KEYS.flatMap((key) => segments.filter((x) => x.key === key));
  const moreSegments = segments.filter((x) => !MOVE_KEYS.includes(x.key));
  const hasMore = moreTiles.length + moreSegments.length > 0;

  const meta = [task.period, task.group, card.tag].filter(Boolean).join(' · ');
  // Менять дело нельзя: напоминание своё, поэтому отдельной строкой, а не главной кнопкой
  const remindRow = !!task.locked && !!second && second.key !== 'edit';
  const note = task.note?.trim();

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: dark ? c.scrim : 'rgba(20,20,20,0.23)' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(SHEET_MS)}
        accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), backgroundColor: c.bg, paddingBottom: (narrow ? 10 : 13) + bottomInset }]}
      >
        <View style={[styles.filmGrabber, { backgroundColor: c.border }]} />
        <View style={styles.filmHeader}>
          <Text accessibilityRole="header" style={[styles.taskKind, { color: c.text }]}>Дело</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.filmClose}>
            <Icon name="close" size={22} strokeWidth={1.7} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <Text style={[styles.taskTitle, { color: c.text }]}>{card.title}</Text>
          {meta ? <Text style={[styles.taskMeta, { color: c.muted }]}>{meta}</Text> : null}
          {note ? <Text style={[styles.taskNote, { color: c.text }]}>{note}</Text> : null}
          {task.locked ? (
            <View style={[styles.taskLocked, { borderTopColor: c.hair }]}>
              <Icon name="lock" size={16} strokeWidth={1.8} color={c.muted} />
              <Text style={[styles.taskLockedT, { color: c.muted }]}>{task.locked}</Text>
            </View>
          ) : null}
          {task.unsent ? (
            <Pressable accessibilityRole="button" onPress={task.unsent.onPress} style={[styles.taskUnsent, { backgroundColor: c.accentSoft }]}>
              <View style={styles.taskUnsentText}>
                <Text style={[styles.taskMeta, { color: c.accent, marginTop: 0 }]}>Мой текст · Не отправлен</Text>
                <Text numberOfLines={3} style={[styles.taskLockedT, { color: c.text }]}>{task.unsent.text}</Text>
              </View>
              <Icon name="chevronRight" size={16} color={c.accent} />
            </Pressable>
          ) : null}
          {remindRow && second ? (
            <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={[styles.taskRemind, { borderColor: c.hair }]}>
              <Icon name="bell" size={18} strokeWidth={1.7} color={c.text} />
              <Text style={[styles.taskRemindT, { color: c.text }]}>Напомнить мне</Text>
              {task.remind ? <Text numberOfLines={1} style={[styles.taskMeta, styles.taskRemindV, { color: c.muted }]}>{task.remind}</Text> : null}
              <Icon name="chevronRight" size={16} color={c.muted} />
            </Pressable>
          ) : null}
          {done || (second && !remindRow) ? (
            <View style={styles.taskActions}>
              {done ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(done.disabled) }}
                  disabled={done.disabled}
                  onPress={() => onTile?.(done.key)}
                  style={[styles.taskButton, styles.taskDone, { backgroundColor: dark ? '#213f30' : '#dcefe5' }, done.disabled && styles.taskDisabled]}
                >
                  <Icon name={isDone ? 'undo' : 'check'} size={20} strokeWidth={1.9} color={c.success} />
                  <Text style={[styles.filmButtonLabel, { color: c.success }]}>{isDone ? 'Отменить выполнение' : 'Отметить выполненным'}</Text>
                </Pressable>
              ) : null}
              {second && !remindRow ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(second.disabled) }}
                  disabled={second.disabled}
                  onPress={() => onTile?.(second.key)}
                  style={[styles.taskButton, { backgroundColor: c.text }, second.disabled && styles.taskDisabled]}
                >
                  <Text style={[styles.filmButtonLabel, { color: c.bg }]}>{second.key === 'edit' ? 'Изменить' : second.label}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {moves.length || onUndo ? (
            <View style={styles.taskMoveHeader}>
              <Text style={[styles.taskMoveTitle, { color: c.text }]}>Перенести</Text>
              {onUndo ? (
                <Pressable accessibilityRole="button" onPress={onUndo} style={styles.taskUndo}>
                  <Text style={[styles.taskSmallLabel, { color: c.accent }]}>Отменить</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {moves.length ? (
            <View style={styles.taskMoves}>
              {moves.map((x) => (
                <Pressable
                  key={x.key}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(x.disabled) }}
                  disabled={x.disabled}
                  onPress={() => onSegment?.(x.key)}
                  style={[styles.taskMove, x.key === 'date' && styles.taskMoveWide, { backgroundColor: c.alt }, x.disabled && styles.taskDisabled]}
                >
                  <Text style={[styles.taskSmallLabel, { color: c.text }]}>{TASK_LABEL[x.key] ?? x.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {task.links ? <View style={[styles.taskLinks, { borderTopColor: c.hair }]}>{task.links}</View> : null}
        {expanded && hasMore ? (
          <View style={styles.taskMore}>
            {moreTiles.map((t) => (
              <Pressable
                key={t.key}
                accessibilityRole="button"
                accessibilityState={{ disabled: Boolean(t.disabled) }}
                disabled={t.disabled}
                onPress={() => onTile?.(t.key)}
                style={[styles.taskMoreButton, { backgroundColor: c.alt }, t.disabled && styles.taskDisabled]}
              >
                <Text style={[styles.taskSmallLabel, { color: c.text }]}>{TASK_LABEL[t.key] ?? t.label}</Text>
              </Pressable>
            ))}
            {moreSegments.map((x) => (
              <Pressable
                key={x.key}
                accessibilityRole="button"
                accessibilityState={{ disabled: Boolean(x.disabled) }}
                disabled={x.disabled}
                onPress={() => onSegment?.(x.key)}
                style={[styles.taskMoreButton, { backgroundColor: c.alt }, x.disabled && styles.taskDisabled]}
              >
                <Text style={[styles.taskSmallLabel, { color: c.text }]}>{TASK_LABEL[x.key] ?? x.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
          <View style={styles.taskFoot}>
            {hasMore ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Ещё" accessibilityState={{ expanded }} onPress={() => setExpanded((v) => !v)} style={styles.taskFootButton}>
                <Text style={[styles.filmButtonLabel, { color: c.accent }]}>{expanded ? 'Свернуть' : 'Ещё'}</Text>
              </Pressable>
            ) : null}
            {deletable ? (
              <Pressable accessibilityRole="button" onPress={onDelete} style={styles.taskFootButton}>
                <Text style={[styles.filmButtonLabel, { color: c.red }]}>Удалить</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

export const QuickActionsSheet = memo(function QuickActionsSheet(props: QuickActionsSheetProps & { film?: FilmDetails; task?: TaskDetails; wish?: WishDetails }) {
  const styles = useStyles();
  const { card, tiles, section, deletable, lift, bottomInset = 0, onTile, onSegment, onClose, onDelete } = props;
  const { c } = useTheme();
  const [sheetTop, setSheetTop] = useState(0);
  const onSheetLayout = useCallback((e: LayoutChangeEvent) => setSheetTop(e.nativeEvent.layout.y), []);
  const desktop = useDesktop();
  const win = useWindowDimensions();
  const [menuH, setMenuH] = useState(0);
  useEscape(onClose, desktop);
  const shift = lift && !desktop ? liftShift(liftFrame(lift.rect, lift.shape), sheetTop - LIFT_GAP) : 0;

  const promote = props.onPromoteNote ? (
    <Pressable accessibilityRole="button" onPress={props.onPromoteNote}
      style={[styles.button, styles.menuDelete, { borderColor: c.hair, backgroundColor: c.panel }]}>
      <Text style={[styles.buttonLabel, { color: c.accent }]}>Сделать темой</Text>
    </Pressable>
  ) : null;

  if (desktop) {
    // Меню у дела: под ним, а если не влезает — над ним; не за краем окна
    const r = lift?.rect;
    const gap = 6;
    const below = r ? r.y + r.height + gap : (win.height - menuH) / 2;
    const top = r && below + menuH > win.height - 8 ? Math.max(8, r.y - gap - menuH) : below;
    const left = Math.min(Math.max(8, r ? r.x : (win.width - MENU_WIDTH) / 2), win.width - MENU_WIDTH - 8);
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        {lift ? <QuickLift lift={lift} shift={0} /> : null}
        <Animated.View
          entering={FadeIn.duration(SCRIM_MS)}
          accessibilityViewIsModal
          onLayout={(e) => setMenuH(e.nativeEvent.layout.height)}
          style={[styles.menu, { top, left, borderColor: c.hair, backgroundColor: c.bg, opacity: menuH ? 1 : 0 }]}
        >
          <QuickTiles tiles={tiles} onTile={onTile} />
        {promote}
          {section ? <QuickSegments section={section} onSegment={onSegment} onUndo={props.onUndo} /> : null}
          {deletable ? (
            <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.button, styles.menuDelete, { borderColor: c.hair, backgroundColor: c.panel }]}>
              <Text style={[styles.buttonLabel, { color: c.red }]}>Удалить</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      </View>
    );
  }

  if (props.film) return <FilmSheet {...props} film={props.film} />;
  if (props.wish) return <WishSheet {...props} wish={props.wish} />;
  if (props.task) return <TaskSheet {...props} task={props.task} />;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(SHEET_MS)}
        accessibilityViewIsModal
        onLayout={onSheetLayout}
        style={[styles.sheet, { borderTopColor: c.hair, backgroundColor: c.bg, paddingBottom: 18 + bottomInset }]}
      >
        <View style={[styles.grabber, { backgroundColor: c.hair }]} />
        <QuickCard card={card} />
        <QuickTiles tiles={tiles} onTile={onTile} />
        {promote}
        {section ? <QuickSegments section={section} onSegment={onSegment} onUndo={props.onUndo} /> : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.button, { borderColor: c.hair, backgroundColor: c.panel }]}
          >
            <Text style={[styles.buttonLabel, { color: c.text }]}>Закрыть</Text>
          </Pressable>
          {deletable ? (
            <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.button, { borderColor: c.hair, backgroundColor: c.panel }]}>
              <Text style={[styles.buttonLabel, { color: c.red }]}>Удалить</Text>
            </Pressable>
          ) : null}
        </View>
      </Animated.View>
      {lift ? <QuickLift lift={lift} shift={shift} /> : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: S.hairline,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    paddingTop: px(8),
    paddingHorizontal: px(space.side),
    gap: px(10),
  },
  menu: { position: 'absolute', width: MENU_WIDTH, borderWidth: S.hairline, borderRadius: 10, padding: px(10), gap: px(10) },
  menuDelete: { flexGrow: 0, flexBasis: 'auto', height: hit(44) },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, borderRadius: S.grabberHeight / 2 },
  actions: { flexDirection: 'row', gap: px(8), height: hit(44) },
  button: { flex: 1, borderWidth: S.hairline, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontFamily: fonts.sans500, fontSize: 14 },
  filmSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: px(10),
    paddingHorizontal: px(17),
  },
  filmNarrow: { paddingHorizontal: px(13) },
  filmFactsNarrow: { marginTop: px(12), paddingVertical: px(5) },
  filmFactNarrow: { minHeight: px(27), paddingVertical: px(4) },
  filmGrabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginBottom: 3 },
  filmHeader: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: px(8) },
  filmKind: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  filmClose: { width: 44, height: 44, marginRight: -9, alignItems: 'center', justifyContent: 'center' },
  filmScroll: { flexGrow: 0, flexShrink: 1 },
  filmFacts: { marginTop: px(15), paddingVertical: px(6), borderTopWidth: S.hairline, borderBottomWidth: S.hairline },
  filmFact: { minHeight: px(29), paddingVertical: px(5), flexDirection: 'row', alignItems: 'flex-start', gap: px(12) },
  filmFactText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  filmFactValue: { flex: 1, minWidth: 0, textAlign: 'right' },
  filmActions: { flexDirection: 'row', gap: px(8), marginTop: px(16) },
  filmButton: { flex: 1, flexDirection: 'row', gap: px(5), minHeight: hit(46), borderRadius: 7, paddingHorizontal: px(6), alignItems: 'center', justifyContent: 'center' },
  filmButtonLabel: { flexShrink: 1, textAlign: 'center', fontFamily: fonts.sans500, fontSize: 15, lineHeight: 19 },
  filmDelete: { marginTop: px(5), minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  wishMark: { width: 8, height: 8, borderRadius: 2, marginRight: 8 },
  wishLabel: { marginTop: px(16), marginBottom: px(4), fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  wishText: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  taskKind: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  taskFoot: { flexDirection: 'row', marginTop: px(5) },
  taskFootButton: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  taskMore: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: px(12) },
  taskMoreButton: { flexGrow: 1, minHeight: 44, borderRadius: 7, paddingHorizontal: 12, paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
  taskTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  taskMeta: { marginTop: px(4), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  taskNote: { marginTop: px(10), fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  taskLocked: { marginTop: px(14), paddingTop: px(12), borderTopWidth: S.hairline, flexDirection: 'row', gap: px(8) },
  taskLockedT: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  taskUnsent: { marginTop: px(12), borderRadius: 8, paddingHorizontal: px(12), paddingVertical: px(9), flexDirection: 'row', alignItems: 'center', gap: px(8) },
  taskUnsentText: { flex: 1, minWidth: 0, gap: px(2) },
  taskRemind: { marginTop: px(12), minHeight: hit(48), borderTopWidth: S.hairline, borderBottomWidth: S.hairline, flexDirection: 'row', alignItems: 'center', gap: px(10) },
  taskRemindV: { marginTop: 0, flexShrink: 1 },
  taskRemindT: { flexGrow: 1, flexShrink: 0, fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  taskActions: { flexDirection: 'row', gap: 8, marginTop: px(16) },
  taskButton: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: 'row', gap: 5, minHeight: 54, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  taskDone: { flexGrow: 1.35 },
  taskDisabled: { opacity: 0.4 },
  taskMoveHeader: { minHeight: 44, marginTop: px(8), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  taskMoveTitle: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  taskUndo: { minHeight: 44, paddingLeft: 12, justifyContent: 'center' },
  taskMoves: { flexDirection: 'row', gap: 8 },
  taskMove: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 44, borderRadius: 7, paddingHorizontal: 4, paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
  taskMoveWide: { flexGrow: 1.7 },
  taskSmallLabel: { textAlign: 'center', fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  taskLinks: { marginTop: px(16), paddingTop: px(4), borderTopWidth: S.hairline },
}));
