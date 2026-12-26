/**
 * Рамка голосового окна поверх затемнённого экрана (C-Voice, C-Ask*):
 * ручка, шапка (длительность + волна + ярлык действия), фраза, содержимое, ряд кнопок.
 * Окно и затемнение — BottomSheet из src/ui; между блоками 10.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { BottomSheet, fonts, size as S, useTheme } from '@/ui';
import type { SheetAction, VoiceSheetHeader } from '../types';
import { SheetActions } from './SheetActions';
import { VoiceHeader } from './VoiceHeader';
import { spacing, radius } from '@/ui/tokens';

export type VoiceSheetProps = {
  header: VoiceSheetHeader;
  /** Распознанная фраза */
  phrase: string;
  /** Взять фразу в «ёлочки» (законченная команда); во время записи — без кавычек */
  quoted?: boolean;
  actions: readonly SheetAction[];
  /** Содержимое между фразой и кнопками; каждый ребёнок — отдельный блок с отступом 10 */
  children?: ReactNode;
  visible?: boolean;
  /** Нажатие на затемнение */
  onClose?: () => void;
  bottomInset?: number;
};

export const VoiceSheet = memo(function VoiceSheet({
  header,
  phrase,
  quoted = true,
  actions,
  children,
  visible = true,
  onClose,
  bottomInset,
}: VoiceSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  /** Расход с лимитом — две строки: показываем отдельным блоком, а не в шапке */
  const lines = header.note?.split('\n');
  const spend = lines?.length === 2 ? lines : null;
  return (
    <BottomSheet visible={visible} onClose={onClose} bottomInset={bottomInset}>
      <VoiceHeader header={spend ? { ...header, note: undefined } : header} />
      <Text style={[styles.phrase, { color: c.text }]}>{quoted ? `«${phrase}»` : phrase}</Text>
      {children}
      {spend ? (
        <View style={[styles.spend, { borderColor: c.border, backgroundColor: c.panel }]}>
          <Text style={[styles.spendTitle, { color: c.text }]}>{spend[0]}</Text>
          <Text style={[styles.spendText, { color: c.muted }]}>{spend[1]}</Text>
        </View>
      ) : null}
      <SheetActions actions={actions} />
    </BottomSheet>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  phrase: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 22, letterSpacing: -0.36 },
  spend: { gap: px(spacing[2]), borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[12]), paddingVertical: px(spacing[10]),},
  spendTitle: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  spendText: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
}));
