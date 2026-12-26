/**
 * Подсказка «Как перенести заметки» (значок «?» на экране «Перенести заметки»): основной способ — «Поделиться»,
 * по шагам; несколько заметок сразу; закрепить «Кстати» в списке; запасной способ — файл из Google Takeout.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Platform } from 'react-native';
import { fonts, size as S, useTheme } from '@/ui';
import { Sheet } from './Sheet';
import { spacing, radius, controlSize } from '@/ui/tokens';

const STEPS = [
  'Откройте заметку в Google Keep, Samsung Notes, Xiaomi Notes или другом приложении',
  'Нажмите «Поделиться»',
  'В списке приложений выберите «Кстати»',
  'Проверьте название и тему, нажмите «Сохранить»',
];

const TIPS = [
  'Чтобы перенести несколько заметок, выделите их долгим нажатием и поделитесь. Откроется список: можно выбрать одну тему на всех или сделать каждую заметку отдельной темой',
  'Чтобы «Кстати» была первой в списке «Поделиться», удерживайте её значок и выберите «Закрепить»',
  'Списки с галочками переносятся пунктами. Картинки и вложения не переносятся',
  'Чтобы перенести весь Google Keep, выгрузите на takeout.google.com только Keep и выберите полученный архив кнопкой «Выбрать файл»',
];

export function NoteShareHelp({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { c } = useTheme();
  const footer = (
    <Pressable accessibilityRole="button" onPress={onClose} style={[styles.button, { borderColor: c.text, backgroundColor: c.text }]}>
      <Text style={[styles.buttonText, { color: c.bg }]}>Понятно</Text>
    </Pressable>
  );
  if (!visible) return null;
  return (
    <Sheet visible onClose={onClose} footer={footer} inset>
      <View style={styles.gap4}>
        <Text style={[styles.cap, { color: c.muted }]}>Подсказка</Text>
        <Text style={[styles.title, { color: c.text }]}>Как перенести заметки</Text>
      </View>
      <View style={[styles.box, { borderColor: c.border, backgroundColor: c.panel }]}>
        <View style={[styles.head, { backgroundColor: c.text }]}>
          <Text style={[styles.headText, { color: c.bg }]}>Поделиться → Кстати</Text>
        </View>
        {STEPS.map((t, i) => (
          <View key={t} style={[styles.step, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
            <Text style={[styles.num, { color: c.text }]}>{String(i + 1).padStart(2, '0')}</Text>
            <Text style={[styles.text, { color: c.text }]}>{t}</Text>
          </View>
        ))}
      </View>
      <View style={styles.tips}>
        {TIPS.map((t) => (
          <View key={t} style={styles.tip}>
            <Text style={[styles.dot, { color: c.muted }]}>•</Text>
            <Text style={[styles.tipText, { color: c.muted }]}>{t}</Text>
          </View>
        ))}
        {Platform.OS === 'ios' ? (
          <View style={styles.tip}>
            <Text style={[styles.dot, { color: c.muted }]}>•</Text>
            <Text style={[styles.tipText, { color: c.muted }]}>На iPhone «Поделиться → Кстати» появится в следующих версиях</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap4: { gap: spacing[4] },
  cap: { fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.72 },
  title: { fontFamily: fonts.sans700, fontSize: 24, lineHeight: 28, letterSpacing: -0.9 },
  box: { borderRadius: radius.control, borderWidth: S.border },
  head: { height: S.sectionHeader, paddingHorizontal: spacing[8], justifyContent: 'center' },
  headText: { fontFamily: fonts.mono600, fontSize: 9, letterSpacing: 0.72 },
  step: { paddingHorizontal: spacing[10], paddingVertical: spacing[10], flexDirection: 'row', gap: spacing[10] },
  num: { width: controlSize[20], fontFamily: fonts.mono600, fontSize: 11, lineHeight: 19 },
  text: { flex: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  tips: { gap: spacing[6] },
  tip: { flexDirection: 'row', gap: spacing[6] },
  dot: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  tipText: { flex: 1, fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  button: { height: controlSize[44], marginTop: spacing[10], borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.mono600, fontSize: 10.5, letterSpacing: 1 },
});
