/**
 * Быстрые действия по удержанию (C-QuickTask, C-QuickWish, C-QuickWatch, C-QuickIdea). Презентационный экран поверх
 * всего: затемнение, нижнее окно (ручка, карточка записи, плитки, необязательный ряд «Перенести» / «В тему»,
 * «Закрыть» / «Удалить») и нажатый элемент, поднятый над затемнением (lift). Окно: тонкая линия и скругление сверху,
 * поля 8 / 16 / 18 + safe area, между блоками 10.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { LIFT_GAP, MENU_WIDTH, fonts, liftFrame, liftShift, size as S, space, useDesktop, useEscape, useTheme } from '@/ui';
import { QuickCard } from './components/QuickCard';
import { QuickLift } from './components/QuickLift';
import { QuickSegments, QuickTiles } from './components/QuickTiles';
import type { QuickActionsSheetProps } from './types';

const SCRIM_MS = 140;
const SHEET_MS = 220;

export const QuickActionsSheet = memo(function QuickActionsSheet(props: QuickActionsSheetProps) {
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
}));
