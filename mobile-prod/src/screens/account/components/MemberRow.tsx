import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { PersonColor } from '@/lib/types';
import { Marquee, fonts, size as S, useTheme } from '@/ui';
import { accountText } from './accountTheme';

type Props = {
  /** «Саня (вы)» */
  name: string;
  /** «@SASHA»; пусто — строки нет */
  nick?: string;
  color: PersonColor;
  /** Символ на квадрате */
  symbol: string;
  /** «СОЗДАТЕЛЬ», «АДМИН»; нет — без плашки */
  role?: string;
  onPress?: () => void;
};

/** Участник группы 44px: квадрат цвета человека 28×28, имя и ник, плашка роли */
export const MemberRow = memo(function MemberRow({ name, nick, color, symbol, role, onPress }: Props) {
  const styles = useStyles();
  const { c, person, personInk } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={role ? `${name}, ${role}` : name}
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
          <Text style={[styles.roleText, { color: c.text }]}>{role}</Text>
        </View>
      ) : null}
    </Pressable>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: {
    height: hit(S.row),
    paddingHorizontal: px(8),
    borderTopWidth: S.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(10),
  },
  avatar: { width: 28, height: 28, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  symbol: { fontFamily: fonts.sans600, fontSize: 13 },
  main: { flex: 1, gap: px(1) },
  name: { fontFamily: fonts.sans600, fontSize: 13, lineHeight: 16 },
  role: { height: 23, paddingHorizontal: px(6), borderRadius: 6, borderWidth: S.hairline, justifyContent: 'center' },
  roleText: { fontFamily: fonts.sans500, fontSize: 11, lineHeight: 17 },
}));
