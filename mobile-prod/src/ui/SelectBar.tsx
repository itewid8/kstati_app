/**
 * Панель действий режима выбора — на месте нижней навигации: «×» (выйти из выбора) и до трёх действий,
 * характерных для типа записей, с числом записей, к которым действие применится («ЗАКРЫТЬ 3»).
 * Число 0 — кнопка бледная; опасное действие — красная рамка. Одна на все экраны с выбором.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon } from './Icon';
import { fonts } from './tokens';
import { WIN } from './winter/season';
import { useTheme } from './useTheme';

/** n — к скольким применится (нет — без числа, например «ПЕРЕНЕСТИ…» с выбором) */
export type SelectAction = { label: string; n?: number; onPress?: () => void; danger?: boolean };

type Props = { actions: readonly SelectAction[]; onCancel?: () => void; style?: StyleProp<ViewStyle> };

/** «КОПИРОВАТЬ» → «Копировать»; метки в смешанном регистре не трогаем */
const normalCase = (label: string) =>
  label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label;

export const SelectBar = memo(function SelectBar({ actions, onCancel, style }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.bar, style]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Выйти из выбора" onPress={onCancel} style={[styles.cancel, { borderColor: c.border, backgroundColor: c.alt }]}>
        <Icon name="close" size={16} color={c.text} />
      </Pressable>
      {actions.map((a) => {
        const off = a.n === 0;
        const label = normalCase(a.label);
        const color = a.danger ? c.red : c.text;
        return (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            accessibilityLabel={a.n ? `${label} ${a.n}` : label}
            accessibilityState={{ disabled: off }}
            disabled={off}
            onPress={a.onPress}
            style={[styles.button, { borderColor: a.danger ? c.red : c.border, backgroundColor: c.panel }, off && styles.off]}
          >
            <View style={styles.content}>
              <Text maxFontSizeMultiplier={1.15} style={[styles.text, { color }]}>{label}</Text>
              {a.n ? <Text maxFontSizeMultiplier={1.15} style={[styles.text, { color }]}>{a.n}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

const useStyles = createDensityStyles(({ nav, px, hit }) => StyleSheet.create({
  bar: { height: Math.max(40, nav + WIN.nav - 10), marginBottom: px(6), flexDirection: 'row', gap: px(6), alignItems: 'stretch' },
  cancel: { width: hit(44), borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  button: { flex: 1, minWidth: 0, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: px(2) },
  // Счётчик — отдельный элемент: при нехватке ширины целиком уходит на вторую строку
  content: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: px(3) },
  text: { maxWidth: '100%', fontFamily: fonts.sans500, fontSize: 11, lineHeight: 14, textAlign: 'center' },
  off: { opacity: 0.4 },
}));
