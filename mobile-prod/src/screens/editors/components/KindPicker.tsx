/**
 * Тип дела в окне дела: четыре плитки — мини-иконка и подпись мелким шрифтом (ДЕЛО, ДЕНЬ РОЖДЕНИЯ, ВАЖНЫЙ ДЕНЬ,
 * ПУТЕШЕСТВИЕ). Выбранная залита цветом текста. Без onChange — только показывает (чужое дело).
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { TASK_KINDS, type TaskKind } from '@/lib/types';
import { Icon, KIND_ICON, KIND_LABEL, fonts, size as S, useTheme } from '@/ui';
import { spacing, controlSize, radius } from '@/ui/tokens';

export const KindPicker = memo(function KindPicker({ value, onChange }: { value: TaskKind; onChange?: (kind: TaskKind) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {TASK_KINDS.map((k) => {
        const on = k === value;
        const ink = on ? c.bg : c.text;
        return (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={KIND_LABEL[k].charAt(0) + KIND_LABEL[k].slice(1).toLowerCase()}
            disabled={!onChange}
            onPress={onChange && !on ? () => onChange(k) : undefined}
            style={[styles.tile, { borderColor: c.border, backgroundColor: on ? c.text : c.panel }]}
          >
            <Icon name={KIND_ICON[k]} size={16} color={ink} />
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.9} style={[styles.label, { color: ink }]}>
              {k === 'trip' ? 'Поездка' : KIND_LABEL[k].charAt(0) + KIND_LABEL[k].slice(1).toLowerCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  row: { flexDirection: 'row', gap: px(spacing[6]) },
  tile: { flex: 1, height: hit(controlSize[56]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center', gap: px(spacing[4]), paddingHorizontal: px(spacing[2]) },
  label: { fontFamily: fonts.mono600, fontSize: 8, letterSpacing: 0.2, textAlign: 'center', lineHeight: 10, textTransform: 'uppercase' },
}));
