/**
 * Список строк в тонкой рамке через линию 1px:
 *  action — пункты меню 44px (удаление — красным);
 *  radio  — выбор одного: название + подпись, выбранный на мягком фоне с галочкой справа;
 *  check  — несколько: квадрат-галочка слева, название + подпись.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Checkbox, Marquee, fonts, size as S, useTheme } from '@/ui';

export type OptionItem = {
  key: string;
  label: string;
  meta?: string;
  selected?: boolean;
  danger?: boolean;
};

type Props = {
  options: readonly OptionItem[];
  variant?: 'action' | 'radio' | 'check';
  onPress?: (key: string) => void;
};

export const OptionList = memo(function OptionList({ options, variant = 'action', onPress }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.box, { borderColor: c.hair, backgroundColor: c.panel }]}>
      {options.map((o, i) => {
        const on = variant === 'radio' && !!o.selected;
        const ink = o.danger ? c.red : c.text;
        const press = onPress ? () => onPress(o.key) : undefined;
        return (
          <Pressable
            key={o.key}
            accessibilityRole={variant === 'action' ? 'button' : variant === 'radio' ? 'radio' : 'checkbox'}
            accessibilityState={variant === 'action' ? undefined : variant === 'radio' ? { selected: on, checked: on } : { checked: !!o.selected }}
            accessibilityLabel={o.label}
            onPress={press}
            disabled={!press}
            style={[styles.row, i > 0 && [styles.divided, { borderTopColor: c.hair }], on && { backgroundColor: c.alt }]}
          >
            {variant === 'check' ? (
              <Checkbox checked={!!o.selected} onPress={press} accessibilityLabel={o.label} style={styles.check} />
            ) : null}
            {variant === 'action' ? (
              <Marquee style={[styles.label, styles.flex, { color: ink }]}>{o.label}</Marquee>
            ) : (
              <View style={styles.flex}>
                <Marquee style={[styles.label, { color: ink }]}>{o.label}</Marquee>
                {o.meta ? <Marquee style={[styles.meta, { color: c.muted }]}>{o.meta}</Marquee> : null}
              </View>
            )}
            {on ? <Text style={[styles.mark, { color: c.accent }]}>✓</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
});

/** Пустой список: одна строка с текстом */
export const OptionEmpty = memo(function OptionEmpty({ text }: { text: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.box, styles.row, { borderColor: c.hair, backgroundColor: c.panel }]}>
      <Text style={[styles.meta, styles.flex, { color: c.muted }]}>{text}</Text>
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  box: { borderWidth: S.hairline, borderRadius: 10, overflow: 'hidden' },
  label: { fontFamily: fonts.sans500, fontSize: 14 },
  meta: { fontFamily: fonts.sans500, fontSize: 13 },
  mark: { fontFamily: fonts.sans600, fontSize: 14 },
  row: { minHeight: hit(S.row), flexDirection: 'row', alignItems: 'center', gap: px(8), paddingHorizontal: px(12), paddingVertical: px(4) },
  divided: { minHeight: S.row + S.hairline, borderTopWidth: S.hairline },
  check: { marginLeft: -7 },
  flex: { flex: 1, minWidth: 0 },
}));
