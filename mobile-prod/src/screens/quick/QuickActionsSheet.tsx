/**
 * Быстрые действия по удержанию (C-QuickTask, C-QuickWish, C-QuickWatch, C-QuickIdea). Презентационный экран поверх
 * всего: затемнение, нижнее окно (ручка, карточка записи, плитки, необязательный ряд «Перенести» / «В тему»,
 * «Закрыть» / «Удалить») и нажатый элемент, поднятый над затемнением (lift). Окно: линия 1.5 сверху,
 * поля 8 / 16 / 18 + safe area, между блоками 10.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { Icon, LIFT_GAP, MENU_WIDTH, fonts, liftFrame, liftShift, size as S, space, type as T, useDesktop, useEscape, useTheme } from '@/ui';
import { QuickCard } from './components/QuickCard';
import { QuickLift } from './components/QuickLift';
import { QuickSegments, QuickTiles } from './components/QuickTiles';
import { FilmPreview, LinkCards, capitalize } from './components/LinkCards';
import type { QuickActionsSheetProps } from './types';
import { KIND_LABEL, type WatchItem } from '@/lib/types';
import { spacing, radius, controlSize } from '@/ui/tokens';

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
  const { c } = useTheme();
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
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(SHEET_MS)}
        accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), borderTopColor: c.border, backgroundColor: c.bg, paddingBottom: (narrow ? 14 : 17) + bottomInset }]}
      >
        <View style={[styles.filmGrabber, { backgroundColor: c.hairStrong }]} />
        <View style={[styles.filmHeader, narrow && { marginBottom: spacing[6] }]}>
          <Text style={[T.caption, styles.filmKind, { color: c.muted }]}>{item.kind ? capitalize(KIND_LABEL[item.kind]) : 'Фильм'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={[styles.filmClose, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Icon name="close" size={S.iconSmall} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <FilmPreview item={item} />
          <View style={[styles.filmFacts, narrow && styles.filmFactsNarrow, { borderColor: c.border, backgroundColor: c.panel }]}>
            {rows.map(([label, value], i) => (
              <View key={label} style={[styles.filmFact, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
                <Text style={[T.fieldLabel, { color: c.muted }]}>{label}</Text>
                <Text style={[T.rowTitle, styles.filmFactValue, { color: c.text }]}>{value}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={styles.filmActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={watched ? 'В очередь' : 'Посмотрели'} onPress={() => onTile?.('watched')} style={[styles.filmButton, { borderColor: c.border, backgroundColor: c.panel }]}>
            {!watched && <Icon name="check" size={16} color={c.success} />}
            <Text style={[T.action, styles.label, { color: c.text }]}>{watched ? 'В очередь' : 'Посмотрели'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onTile?.('edit')} style={[styles.filmButton, { borderColor: c.border, backgroundColor: c.text }]}>
            <Text style={[T.action, styles.label, { color: c.bg }]}>Изменить</Text>
          </Pressable>
        </View>
        {deletable ? (
          <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.filmDelete, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text style={[T.action, styles.label, { color: c.red }]}>Удалить</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Желание на телефоне: описание целиком, все ссылки, получение или подарок */
function WishSheet({ wish, card, tiles, deletable, bottomInset = 0, onTile, onClose, onDelete }: QuickActionsSheetProps & { wish: WishDetails }) {
  const styles = useStyles();
  const { c } = useTheme();
  const win = useWindowDimensions();
  useEscape(onClose, true);
  const narrow = win.width < 350;
  const main = tiles.find((t) => t.key === 'received' || t.key === 'gift');
  const second = tiles.find((t) => t.key === 'edit') ?? tiles.find((t) => t.key === 'toTask');
  const links = card.links ?? [];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(SHEET_MS)} accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), borderTopColor: c.border, backgroundColor: c.bg, paddingBottom: (narrow ? 12 : 15) + bottomInset }]}>
        <View style={[styles.filmGrabber, { backgroundColor: c.hairStrong }]} />
        <View style={[styles.filmHeader, { marginBottom: 0 }]}>
          <View style={[styles.wishMark, { backgroundColor: wish.color }]} />
          <Text style={[T.caption, styles.filmKind, { color: c.muted }]}>{wish.own ? 'Моё желание' : `Желание ${wish.ownerOf}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={[styles.filmClose, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Icon name="close" size={S.iconSmall} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <Text accessibilityRole="header" style={[styles.taskKind, { color: c.text }]}>{card.title}</Text>
          {wish.own && card.meta ? <Text style={[T.rowMeta, styles.taskMeta, { color: c.muted }]}>{card.meta}</Text> : null}
          {card.description ? (
            <>
              <Text style={[T.section, styles.wishLabel, { color: c.muted }]}>Описание</Text>
              <Text style={[styles.wishText, { color: c.text }]}>{card.description}</Text>
            </>
          ) : null}
          {links.length ? (
            <>
              <Text style={[T.section, styles.wishLabel, { color: c.muted }]}>{links.length > 1 ? `Ссылки · ${links.length}` : 'Ссылка'}</Text>
              <LinkCards urls={links} outlined previews="load" />
            </>
          ) : null}
          {!wish.own && main && !main.disabled ? <Text style={[T.rowMeta, styles.wishHint, { color: c.muted }]}>{`Ваш выбор увидят все участники группы, кроме ${wish.ownerOf}.`}</Text> : null}
        </ScrollView>
        <View style={styles.filmActions}>
          {main ? (
            <Pressable accessibilityRole="button" disabled={main.disabled} accessibilityState={{ disabled: !!main.disabled }} onPress={() => onTile?.(main.key)}
              style={[styles.filmButton, { borderColor: c.border, backgroundColor: wish.own ? c.panel : c.text }, main.disabled && styles.taskDisabled]}>
              {!wish.own || wish.received || main.disabled ? null : <Icon name="check" size={16} color={c.success} />}
              <Text style={[T.action, styles.label, { color: wish.own ? c.text : c.bg }]}>{main.label}</Text>
            </Pressable>
          ) : null}
          {second && (wish.own || !main) ? (
            <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={[styles.filmButton, { borderColor: c.border, backgroundColor: c.text }]}>
              <Text style={[T.action, styles.label, { color: c.bg }]}>{second.label}</Text>
            </Pressable>
          ) : null}
        </View>
        {second && !wish.own && main ? (
          <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={[styles.filmDelete, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text style={[T.action, styles.label, { color: c.text }]}>{second.label}</Text>
          </Pressable>
        ) : null}
        {deletable ? (
          <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.filmDelete, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text style={[T.action, styles.label, { color: c.red }]}>Удалить</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Дело на телефоне: шапка и «Ещё» закреплены, остальное прокручивается. Набор действий — строго из tiles и section. */
function TaskSheet({ task, card, tiles, section, deletable, bottomInset = 0, onTile, onSegment, onClose, onDelete, onUndo }: QuickActionsSheetProps & { task: TaskDetails }) {
  const styles = useStyles();
  const { c } = useTheme();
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
      <Animated.View entering={FadeIn.duration(SCRIM_MS)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(SHEET_MS)}
        accessibilityViewIsModal
        style={[styles.filmSheet, narrow && styles.filmNarrow, { maxHeight: Math.round(win.height * 0.9), borderTopColor: c.border, backgroundColor: c.bg, paddingBottom: (narrow ? 10 : 13) + bottomInset }]}
      >
        <View style={[styles.filmGrabber, { backgroundColor: c.hairStrong }]} />
        <View style={styles.filmHeader}>
          <Text accessibilityRole="header" style={[styles.taskKind, { color: c.text }]}>Дело</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={[styles.filmClose, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Icon name="close" size={S.iconSmall} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.filmScroll}>
          <Text style={[styles.taskTitle, { color: c.text }]}>{card.title}</Text>
          {meta ? <Text style={[T.rowMeta, styles.taskMeta, { color: c.muted }]}>{meta}</Text> : null}
          {note ? <Text style={[styles.taskNote, { color: c.text }]}>{note}</Text> : null}
          {task.locked ? (
            <View style={[styles.taskLocked, { borderTopColor: c.hair }]}>
              <Icon name="lock" size={16} strokeWidth={1.8} color={c.muted} />
              <Text style={[styles.taskLockedT, { color: c.muted }]}>{task.locked}</Text>
            </View>
          ) : null}
          {task.unsent ? (
            <Pressable accessibilityRole="button" onPress={task.unsent.onPress} style={[styles.taskUnsent, { borderColor: c.border, backgroundColor: c.panel }]}>
              <View style={styles.taskUnsentText}>
                <Text style={[T.rowMeta, styles.taskMeta, { color: c.text, marginTop: 0 }]}>Мой текст · Не отправлен</Text>
                <Text numberOfLines={3} style={[styles.taskLockedT, { color: c.text }]}>{task.unsent.text}</Text>
              </View>
              <Icon name="chevronRight" size={16} color={c.text} />
            </Pressable>
          ) : null}
          {remindRow && second ? (
            <Pressable accessibilityRole="button" onPress={() => onTile?.(second.key)} style={[styles.taskRemind, { borderColor: c.border, backgroundColor: c.panel }]}>
              <Icon name="bell" size={18} strokeWidth={1.7} color={c.text} />
              <Text style={[T.rowTitle, styles.taskRemindT, { color: c.text }]}>Напомнить мне</Text>
              {task.remind ? <Text numberOfLines={3} style={[T.rowMeta, styles.taskRemindV, { color: c.muted }]}>{task.remind}</Text> : null}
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
                  style={[styles.taskButton, styles.taskDone, { borderColor: c.border, backgroundColor: c.panel }, done.disabled && styles.taskDisabled]}
                >
                  <Icon name={isDone ? 'undo' : 'check'} size={16} color={c.success} />
                  <Text style={[T.action, styles.label, { color: c.text }]}>{isDone ? 'Отменить выполнение' : 'Отметить выполненным'}</Text>
                </Pressable>
              ) : null}
              {second && !remindRow ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(second.disabled) }}
                  disabled={second.disabled}
                  onPress={() => onTile?.(second.key)}
                  style={[styles.taskButton, { borderColor: c.border, backgroundColor: c.text }, second.disabled && styles.taskDisabled]}
                >
                  <Text style={[T.action, styles.label, { color: c.bg }]}>{second.key === 'edit' ? 'Изменить' : second.label}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {moves.length || onUndo ? (
            <View style={styles.taskMoveHeader}>
              <Text style={[T.section, { color: c.text }]}>Перенести</Text>
              {onUndo ? (
                <Pressable accessibilityRole="button" onPress={onUndo} style={styles.taskUndo}>
                  <Text style={[T.small, styles.label, { color: c.text }]}>Отменить</Text>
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
                  style={[styles.taskMove, x.key === 'date' && styles.taskMoveWide, { borderColor: c.border, backgroundColor: c.panel }, x.disabled && styles.taskDisabled]}
                >
                  <Text style={[T.small, styles.label, { color: c.text }]}>{TASK_LABEL[x.key] ?? x.label}</Text>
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
                style={[styles.taskMoreButton, { borderColor: c.border, backgroundColor: c.panel }, t.disabled && styles.taskDisabled]}
              >
                <Text style={[T.small, styles.label, { color: c.text }]}>{TASK_LABEL[t.key] ?? t.label}</Text>
              </Pressable>
            ))}
            {moreSegments.map((x) => (
              <Pressable
                key={x.key}
                accessibilityRole="button"
                accessibilityState={{ disabled: Boolean(x.disabled) }}
                disabled={x.disabled}
                onPress={() => onSegment?.(x.key)}
                style={[styles.taskMoreButton, { borderColor: c.border, backgroundColor: c.panel }, x.disabled && styles.taskDisabled]}
              >
                <Text style={[T.small, styles.label, { color: c.text }]}>{TASK_LABEL[x.key] ?? x.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
          <View style={styles.taskFoot}>
            {hasMore ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Ещё" accessibilityState={{ expanded }} onPress={() => setExpanded((v) => !v)} style={[styles.taskFootButton, { borderColor: c.border, backgroundColor: c.panel }]}>
                <Text style={[T.action, styles.label, { color: c.text }]}>{expanded ? 'Свернуть' : 'Ещё'}</Text>
              </Pressable>
            ) : null}
            {deletable ? (
              <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.taskFootButton, { borderColor: c.border, backgroundColor: c.panel }]}>
                <Text style={[T.action, styles.label, { color: c.red }]}>Удалить</Text>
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
      style={[styles.button, styles.menuDelete, { borderColor: c.border, backgroundColor: c.panel }]}>
      <Text style={[T.action, { color: c.text }]}>Сделать темой</Text>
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
          style={[styles.menu, { top, left, borderColor: c.border, backgroundColor: c.bg, opacity: menuH ? 1 : 0 }]}
        >
          <QuickTiles tiles={tiles} onTile={onTile} />
        {promote}
          {section ? <QuickSegments section={section} onSegment={onSegment} onUndo={props.onUndo} /> : null}
          {deletable ? (
            <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.button, styles.menuDelete, { borderColor: c.border, backgroundColor: c.panel }]}>
              <Text style={[T.action, { color: c.red }]}>Удалить</Text>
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
        style={[styles.sheet, { borderTopColor: c.border, backgroundColor: c.bg, paddingBottom: 18 + bottomInset }]}
      >
        <View style={[styles.grabber, { backgroundColor: c.hairStrong }]} />
        <QuickCard card={card} />
        <QuickTiles tiles={tiles} onTile={onTile} />
        {promote}
        {section ? <QuickSegments section={section} onSegment={onSegment} onUndo={props.onUndo} /> : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.button, { borderColor: c.border, backgroundColor: c.panel }]}
          >
            <Text style={[T.action, { color: c.text }]}>Закрыть</Text>
          </Pressable>
          {deletable ? (
            <Pressable accessibilityRole="button" onPress={onDelete} style={[styles.button, { borderColor: c.border, backgroundColor: c.panel }]}>
              <Text style={[T.action, { color: c.red }]}>Удалить</Text>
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
    borderTopWidth: S.border,
    paddingTop: px(spacing[8]),
    paddingHorizontal: px(space.side),
    borderRadius: radius.section,
    gap: px(spacing[10]),
  },
  menu: { position: 'absolute', width: MENU_WIDTH, borderRadius: radius.control, borderWidth: S.border, padding: px(spacing[10]), gap: px(spacing[10]) },
  menuDelete: { flexGrow: 0, flexBasis: 'auto', height: hit(controlSize[44]) },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight,},
  actions: { flexDirection: 'row', gap: px(spacing[8]), height: hit(controlSize[44]) },
  button: { flex: 1, borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  filmSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: S.border,
    paddingTop: px(spacing[8]),
    borderRadius: radius.section,
    paddingHorizontal: px(space.side),
  },
  filmNarrow: { paddingHorizontal: px(spacing[12]) },
  filmFactsNarrow: { marginTop: px(spacing[12]) },
  filmGrabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, marginBottom: px(spacing[8]) },
  filmHeader: { minHeight: S.iconButton, gap: px(spacing[8]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: px(spacing[8]) },
  filmKind: { flex: 1, minWidth: 0 },
  filmClose: { width: S.iconButton, height: S.iconButton, borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  filmScroll: { flexGrow: 0, flexShrink: 1 },
  filmFacts: { marginTop: px(spacing[14]), borderRadius: radius.control, borderWidth: S.border },
  filmFact: { minHeight: px(controlSize[34]), paddingVertical: px(spacing[6]), paddingHorizontal: px(spacing[8]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[12]) },
  filmFactValue: { flex: 1, minWidth: 0, textAlign: 'right' },
  filmActions: { flexDirection: 'row', gap: px(spacing[8]), marginTop: px(spacing[12]) },
  filmButton: { flex: 1, borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', gap: px(spacing[5]), minHeight: hit(controlSize[46]), paddingHorizontal: px(spacing[6]), alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, textAlign: 'center' },
  filmDelete: { marginTop: px(spacing[8]), minHeight: controlSize[46], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  wishMark: { width: 8, height: 8, marginRight: spacing[8] },
  wishLabel: { marginTop: px(spacing[16]), marginBottom: px(spacing[4]) },
  wishHint: { marginTop: px(spacing[12]) },
  wishText: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 },
  taskKind: { flex: 1, minWidth: 0, fontFamily: fonts.sans700, fontSize: 24, lineHeight: 28, letterSpacing: -0.96 },
  taskFoot: { flexDirection: 'row', gap: px(spacing[8]), marginTop: px(spacing[12]) },
  taskFootButton: { flex: 1, minHeight: controlSize[46], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  taskMore: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[5], marginTop: px(spacing[12]) },
  taskMoreButton: { flexGrow: 1, minHeight: controlSize[40], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[12], paddingVertical: spacing[4], alignItems: 'center', justifyContent: 'center' },
  taskTitle: { fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  taskMeta: { marginTop: px(spacing[4]) },
  taskNote: { marginTop: px(spacing[10]), fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  taskLocked: { marginTop: px(spacing[14]), paddingTop: px(spacing[12]), borderTopWidth: S.hairline, flexDirection: 'row', gap: px(spacing[8]) },
  taskLockedT: { flexShrink: 1, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  taskUnsent: { marginTop: px(spacing[12]), borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[12]), paddingVertical: px(spacing[9]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  taskUnsentText: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  taskRemind: { marginTop: px(spacing[12]), minHeight: hit(controlSize[46]), paddingHorizontal: px(spacing[10]), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  taskRemindV: { flexShrink: 1, textAlign: 'right' },
  taskRemindT: { flexGrow: 1, flexShrink: 0 },
  taskActions: { flexDirection: 'row', gap: spacing[8], marginTop: px(spacing[16]) },
  taskButton: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: 'row', gap: spacing[6], minHeight: controlSize[46], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[6], paddingVertical: spacing[6], alignItems: 'center', justifyContent: 'center' },
  taskDone: { flexGrow: 1.35 },
  taskDisabled: { opacity: 0.4 },
  taskMoveHeader: { minHeight: controlSize[28], marginTop: px(spacing[10]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  taskUndo: { minHeight: controlSize[44], paddingLeft: spacing[12], justifyContent: 'center' },
  taskMoves: { flexDirection: 'row', gap: spacing[5] },
  taskMove: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: controlSize[40], borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: spacing[4], paddingVertical: spacing[4], alignItems: 'center', justifyContent: 'center' },
  taskMoveWide: { flexGrow: 1.7 },
  taskLinks: { marginTop: px(spacing[16]), paddingTop: px(spacing[4]), borderTopWidth: S.hairline },
}));
