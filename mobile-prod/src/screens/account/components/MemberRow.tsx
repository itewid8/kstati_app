import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { PersonColor } from '@/lib/types';
import { Icon, Marquee, fonts, size as S, type as T, useTheme } from '@/ui';
import { accountText } from './accountTheme';
import { spacing, controlSize, radius } from '@/ui/tokens';

type Props = {
  /** «Саня (вы)» */
  name: string;
  /** «@SASHA»; пусто — строки нет */
  nick?: string;
  color: PersonColor;
  /** Имя для чтения с экрана */
  label?: string;
  /** Символ на квадрате */
  symbol: string;
  /** «СОЗДАТЕЛЬ», «АДМИН»; нет — без плашки */
  role?: string;
  onPress?: () => void;
};

/** Участник группы 44px: квадрат цвета человека 28×28, имя и ник, плашка роли */
export const MemberRow = memo(function MemberRow({ name, label, nick, color, symbol, role, onPress }: Props) {
  const styles = useStyles();
  const { c, person, personInk } = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label ?? (role ? `${name}, ${role}` : name)}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}
    >
      <View style={[styles.avatar, { backgroundColor: person(color) }]}>
        <Text style={[styles.symbol, { color: personInk(color) }]}>{symbol}</Text>
      </View>
      <View style={styles.main}>
        <Marquee style={[styles.name, { color: c.text }]}>
          {name}
        </Marquee>
        {nick ? (
          <Marquee style={[accountText.rowMeta, { color: c.muted }]}>
            {nick}
          </Marquee>
        ) : null}
      </View>
      {role ? (
        <View style={[styles.role, { borderColor: c.border }]}>
          <Text style={[T.section, { color: c.text }]}>{role}</Text>
        </View>
      ) : null}
      {onPress ? <Icon name="chevronRight" size={12} color={c.muted} strokeWidth={2.2} /> : null}
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: {
    minHeight: hit(S.row),
    paddingHorizontal: px(spacing[8]),
    borderTopWidth: S.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[10]),
  },
  avatar: { width: controlSize[28], height: controlSize[28], flexShrink: 0, alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  symbol: { fontFamily: fonts.mono600, fontSize: 13 },
  main: { flex: 1, gap: px(spacing[1]) },
  name: T.rowTitle,
  role: { height: controlSize[20], paddingHorizontal: px(spacing[6]), borderRadius: radius.control, borderWidth: S.border, justifyContent: 'center' },
}));
