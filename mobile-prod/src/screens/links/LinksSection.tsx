/**
 * Блок «Связанные записи» на карточке записи: связанные дела, фильмы, хотелки и заметки; нажатие — открыть, «×» — убрать связь,
 * «Добавить» в шапке — выбрать запись. Презентационный: данные и действия — пропсами.
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LinkRow } from '@/adapters/links';
import { Icon, fonts, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { LinkRowView } from './LinkRowView';

export type LinksSectionProps = {
  rows: readonly LinkRow[];
  onOpen?: (row: LinkRow) => void;
  onUnlink?: (row: LinkRow) => void;
  onAdd?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export const LinksSection = memo(function LinksSection({ rows, onOpen, onUnlink, onAdd, disabled, style }: LinksSectionProps) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={style}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Связанные записи</Text>
        {onAdd ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Связать с записью" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onAdd} style={[s.add, disabled && s.off]}>
            <Icon name="plus" size={17} color={c.accent} />
            <Text style={[s.addT, { color: c.accent }]}>Добавить</Text>
          </Pressable>
        ) : null}
      </View>
      {rows.length ? (
        <View style={[s.box, { backgroundColor: c.alt }]}>
          {rows.map((r, i) => (
            <LinkRowView key={r.key} row={r} last={i === rows.length - 1} pressLabel="Открыть" onPress={onOpen ? () => onOpen(r) : undefined} onRemove={onUnlink && !disabled ? () => onUnlink(r) : undefined} />
          ))}
        </View>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  head: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(8) },
  title: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 17, lineHeight: 22 },
  add: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(4) },
  addT: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  off: { opacity: 0.4 },
  box: { borderRadius: 9, paddingHorizontal: px(10) },
}));
