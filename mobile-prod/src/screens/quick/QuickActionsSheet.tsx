/**
 * Быстрые действия по удержанию (C-QuickTask, C-QuickWish, C-QuickWatch, C-QuickIdea). Презентационный экран поверх
 * всего: затемнение, нижнее окно (ручка, карточка записи, плитки, необязательный ряд «Перенести» / «В тему»,
 * «Закрыть» / «Удалить») и нажатый элемент, поднятый над затемнением (lift). Окно: тонкая линия и скругление сверху,
 * поля 8 / 16 / 18 + safe area, между блоками 10.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { Icon, LIFT_GAP, MENU_WIDTH, fonts, liftFrame, liftShift, size as S, space, useDesktop, useEscape, useTheme } from '@/ui';
import { QuickCard } from './components/QuickCard';
import { QuickLift } from './components/QuickLift';
import { QuickSegments, QuickTiles } from './components/QuickTiles';
import { FilmPreview, capitalize } from './components/LinkCards';
import type { QuickActionsSheetProps } from './types';
import { KIND_LABEL, type WatchItem } from '@/lib/types';

type FilmDetails = { item: WatchItem; group: string; author: string };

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

export const QuickActionsSheet = memo(function QuickActionsSheet(props: QuickActionsSheetProps & { film?: FilmDetails }) {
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
}));
