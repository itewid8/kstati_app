import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { createDensityStyles } from './density';
import { DIALOG_WIDTH, useDesktop } from './desktop';
import { SheetHead } from './SheetHead';
import { Text } from './ScaledText';
import { fonts, radius, size as S, space, spacing } from './tokens';
import { useTheme } from './useTheme';

type Props = {
  title: string;
  /** Последствия действия под названием */
  text?: string;
  bottom?: number;
  visible?: boolean;
  animation?: 'none' | 'fade' | 'slide';
  /** Имя затемнения для чтения с экрана */
  backdropLabel?: string;
  closeLabel?: string;
  onClose: () => void;
  children?: ReactNode;
};

/** Нижнее окно в своём Modal: рамка сверху, ручка, название с «Закрыть» и кнопки действий */
export function ModalSheet({ title, text, bottom = 0, visible = true, animation = 'fade', backdropLabel = 'Закрыть окно', closeLabel, onClose, children }: Props) {
  const { c } = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType={animation} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.root, desktop && s.center]}>
        <Pressable accessibilityRole="button" accessibilityLabel={backdropLabel} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View accessibilityViewIsModal style={[s.sheet, { backgroundColor: c.bg, borderColor: c.border }, desktop && s.dialog]}>
          <ScrollView
            key={title}
            style={s.scroll}
            contentContainerStyle={[s.body, { paddingBottom: 18 + bottom }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {desktop ? null : <View style={[s.grabber, { backgroundColor: c.hairStrong }]} />}
            <SheetHead title={title} closeLabel={closeLabel} onClose={onClose} lines={3} />
            {text ? <Text style={[s.text, { color: c.muted }]}>{text}</Text> : null}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center' },
  sheet: { maxHeight: '92%', borderTopWidth: S.border, borderTopLeftRadius: radius.section, borderTopRightRadius: radius.section },
  dialog: { width: DIALOG_WIDTH, maxWidth: '92%', borderWidth: S.border, borderRadius: radius.section },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingTop: spacing[8], paddingHorizontal: space.side, gap: px(spacing[10]) },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, marginBottom: px(spacing[4]) },
  text: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20, marginBottom: px(spacing[4]) },
}));
