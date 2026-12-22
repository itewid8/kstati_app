import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { fonts, Icon, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';

type Props = {
  bottom: number;
  onStay: () => void;
} & (
  | { mode: 'changes'; canSave: boolean; onSave: () => void; onDiscard: () => void }
  | { mode: 'confirm'; danger?: boolean; info?: boolean; title: string; message: string; label: string; onConfirm: () => void }
);

export function AccountDialog(props: Props) {
  const { bottom, onStay } = props;
  const confirm = props.mode === 'confirm';
  const styles = useStyles();
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  const danger = dark ? '#ff9488' : '#b53224';
  const button = (label: string, onPress: () => void, color: string, backgroundColor?: string) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.sheetButton, { backgroundColor }]}>
      <Text style={[styles.sheetButtonText, { color, fontSize: narrow ? 13 : 14 }]}>{label}</Text>
    </Pressable>
  );
  // Без анимации: закрытие панели не должно накладываться на переход экрана
  return (
    <Modal transparent statusBarTranslucent animationType="none" onRequestClose={onStay}>
      <View style={styles.sheetRoot}>
        <Pressable
          accessible={false}
          onPress={onStay}
          style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#00000099' : '#12141159' }]}
        />
        <ScrollView
          accessibilityViewIsModal
          style={{ flexGrow: 0, maxHeight: '94%', backgroundColor: c.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}
          contentContainerStyle={[styles.sheet, narrow && { paddingHorizontal: 13 }, { paddingBottom: bottom + 17 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.sheetHeader}>
            <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.text }]}>
              {confirm ? props.title : 'Сохранить изменения?'}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onStay} style={styles.close}>
              <Icon name="close" size={20} color={c.text} />
            </Pressable>
          </View>
          <Text style={[styles.sheetText, { color: c.muted }, confirm && { marginBottom: 0 }]}>
            {confirm ? props.message : props.canSave ? 'Если выйти без сохранения, правки пропадут.' : 'Проверьте поля перед сохранением.'}
          </Text>
          {confirm ? button(props.label, props.onConfirm, c.bg, props.danger === false ? c.text : danger) : (
            <>
              {props.canSave ? button('Сохранить', props.onSave, c.bg, c.text) : null}
              {button('Выйти без сохранения', props.onDiscard, danger, dark ? '#2c2e2e' : '#e7e7e0')}
            </>
          )}
          {(!confirm || !props.info) && button(confirm ? 'Отмена' : 'Продолжить редактирование', onStay, c.text)}
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheet: { paddingHorizontal: px(18), paddingTop: px(18), gap: px(8) },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', marginRight: -px(8), gap: px(8) },
  close: { width: 44, height: 44, marginVertical: -6, alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { flex: 1, fontFamily: fonts.sans600, fontSize: 21, lineHeight: 24, letterSpacing: -0.55 },
  sheetText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19.6, letterSpacing: -0.09, marginBottom: px(10) },
  sheetButton: { minHeight: hit(45), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  sheetButtonText: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18 },
}));
