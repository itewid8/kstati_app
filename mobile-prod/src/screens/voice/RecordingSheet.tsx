/**
 * Окно записи голосовой команды и разбора (без макета, в стиле C-Voice). Лежит над нижней навигацией, а не поверх неё:
 * кнопка REC остаётся видна и нажимается — в затемнении над ней прорезь.
 *   hold (палец на REC): шапка «Запись 00:04» + волна и подсказка; на месте кнопок разделов — полоса «‹ Отмена», она едет за пальцем.
 *     Кнопок нет: отпустить — готово, увести палец влево или вверх — отмена.
 *   tap: шапка и кнопки ОТМЕНА / ГОТОВО (REC ещё раз — тоже ГОТОВО).
 *   Разбор (header.live = false): записанная волна, «Разбираю запись…» и только «Отмена»; затемнение сплошное.
 */
import { createDensityStyles, useDensity } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { dragProgress } from '@/adapters/voice/recording';
import { DIALOG_WIDTH, WIN, fonts, size as S, space, useDesktop, useTheme } from '@/ui';
import type { RecDrag } from '@/ui/BottomNav';
import { SheetActions } from './components/SheetActions';
import { VoiceHeader } from './components/VoiceHeader';
import type { RecordingMode, SheetAction, VoiceSheetHeader } from './types';

export type RecordingSheetProps = {
  /** live — идёт запись; иначе разбор */
  header: VoiceSheetHeader;
  mode: RecordingMode;
  /** Ряд кнопок; пусто — без ряда (запись пальцем) */
  actions: readonly SheetAction[];
  /** Сдвиг пальца на REC (UI-поток): «‹ ОТМЕНА» едет за ним. Нет — стоит на месте */
  drag?: RecDrag | null;
  bottomInset?: number;
  /** Нажатие на затемнение */
  onClose?: () => void;
};

/** Зазор между окном и навигацией */
const GAP = 8;
/** BottomNav на телефоне: поля по бокам и 7 равных ячеек высотой navButton по центру; последняя — REC */
const NAV_PAD = 6;
const CELLS = 7;
/** На сколько «‹ ОТМЕНА» блекнет у порога отмены */
const FADE = 0.65;

/** «‹ ОТМЕНА» в полосе на месте кнопок разделов: едет влево за пальцем и блекнет к порогу */
const CancelTrack = memo(function CancelTrack({ drag, bottom, width }: { drag?: RecDrag | null; bottom: number; width: number }) {
  const styles = useStyles();
  const { c } = useTheme();
  const label = useAnimatedStyle(() => {
    const x = drag ? drag.x.value : 0;
    const y = drag ? drag.y.value : 0;
    return { opacity: 1 - FADE * dragProgress(x, y), transform: [{ translateX: x }] };
  });
  return (
    <View
      pointerEvents="none"
      style={[styles.track, { bottom, width, borderColor: c.hair, backgroundColor: c.panel }]}
    >
      <Animated.View style={label}>
        <Text style={[styles.cancel, { color: c.text }]}>‹ Отмена</Text>
      </Animated.View>
    </View>
  );
});

export const RecordingSheet = memo(function RecordingSheet({
  header,
  mode,
  actions,
  drag,
  bottomInset = 0,
  onClose,
}: RecordingSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const live = header.live === true;
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  /** Низ навигации и её верх (над ним — окно) */
  const { nav, navButton } = useDensity();
  const navBottom = bottomInset + S.navBottom;
  const navTop = navBottom + nav + WIN.nav;
  /** Прорезь — ровно последняя ячейка (REC) */
  const holeBottom = navBottom + (nav - navButton) / 2;
  const holeTop = holeBottom + navButton;
  const holeLeft = NAV_PAD + ((width - 2 * NAV_PAD) * (CELLS - 1)) / CELLS;
  const scrim = { backgroundColor: c.scrim };
  // Компьютер: нижней навигации нет — окно записи по центру, затемнение целиком
  if (desktop)
    return (
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Отмена" onPress={onClose} style={[StyleSheet.absoluteFill, scrim]} />
        <View style={[styles.dialog, { borderColor: c.hair, backgroundColor: c.bg }]}>
          <VoiceHeader header={header} />
          {live ? null : <Text style={[styles.wait, { color: c.muted }]}>Разбираю запись…</Text>}
          {actions.length ? <SheetActions actions={actions} /> : null}
        </View>
      </View>
    );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {live ? (
        <>
          {/* Затемнение с прорезью над REC: четыре куска вокруг кнопки */}
          <Pressable accessibilityRole="button" accessibilityLabel="Отмена" onPress={onClose} style={[styles.above, scrim, { bottom: holeTop }]} />
          <Pressable onPress={onClose} style={[styles.below, scrim, { height: holeBottom }]} />
          <Pressable onPress={onClose} style={[styles.beside, scrim, { bottom: holeBottom, width: holeLeft }]} />
          <Pressable onPress={onClose} style={[styles.edge, scrim, { bottom: holeBottom }]} />
        </>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Отмена" onPress={onClose} style={[StyleSheet.absoluteFill, scrim]} />
      )}
      {live && mode === 'hold' ? <CancelTrack drag={drag} bottom={holeBottom} width={holeLeft - NAV_PAD} /> : null}
      <View style={[styles.sheet, { bottom: navTop + GAP, borderColor: c.hair, backgroundColor: c.bg }]}>
        <VoiceHeader header={header} />
        {live && mode === 'hold' ? (
          <Text style={[styles.hint, { color: c.muted }]}>Отпустите — готово, сдвиньте влево — отмена</Text>
        ) : null}
        {live ? null : <Text style={[styles.wait, { color: c.muted }]}>Разбираю запись…</Text>}
        {actions.length ? <SheetActions actions={actions} /> : null}
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ navButton, px }) => StyleSheet.create({
  above: { position: 'absolute', left: 0, right: 0, top: 0 },
  below: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  /** Слева от REC: ячейки разделов и поле навигации (ширина — по экрану) */
  beside: { position: 'absolute', left: 0, height: navButton },
  /** Справа от REC: поле навигации */
  edge: { position: 'absolute', right: 0, width: NAV_PAD, height: navButton },
  track: {
    position: 'absolute',
    left: NAV_PAD,
    height: navButton,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: px(18),
  },
  sheet: {
    position: 'absolute',
    left: px(space.side),
    right: px(space.side),
    borderWidth: 1,
    borderRadius: 10,
    padding: px(12),
    gap: px(10),
  },
  cancel: { fontFamily: fonts.sans500, fontSize: 14 },
  hint: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  wait: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  center: { alignItems: 'center', justifyContent: 'center' },
  dialog: { width: DIALOG_WIDTH, maxWidth: '92%', borderWidth: 1, borderRadius: 10, padding: px(16), gap: px(12) },
}));
