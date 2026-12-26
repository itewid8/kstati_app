import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { fonts, Icon, size as S, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text, useRowHeight } from '@/ui/ScaledText';
import { spacing } from '@/ui/tokens';

function InvitationRow({ label, first, open, onPress }: { label: string; first?: boolean; open?: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const minHeight = useRowHeight(S.row);
  return (
    <Pressable onPress={() => onPress()} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={open === undefined ? undefined : { expanded: open }} aria-expanded={open}
      style={({ pressed }) => [s.row, { minHeight, borderTopWidth: first ? 0 : S.hairline, borderTopColor: c.hair }, pressed && s.pressed]}>
      <Text style={[s.label, { color: c.text }]}>{label}</Text>
      <Icon name={open === undefined ? 'chevronRight' : open ? 'chevronUp' : 'chevronDown'} size={12} strokeWidth={2.2} color={c.muted} />
    </Pressable>
  );
}

/** Создать группу, вступить по коду и кто увидит записи; рамку даёт владелец */
export function GroupInvitation({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [privacy, setPrivacy] = useState(false);
  return (
    <View>
      <InvitationRow first label="Создать группу" onPress={onCreate} />
      <InvitationRow label="Вступить по коду" onPress={onJoin} />
      <InvitationRow label="Кто увидит мои записи?" open={privacy} onPress={() => setPrivacy((v) => !v)} />
      {privacy ? (
        <Text style={[s.text, { color: c.muted }]}>Участники увидят список «Хочу». Видимость дел вы выберете до вступления. Личные заметки останутся у вас.</Text>
      ) : null}
    </View>
  );
}

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]) },
  pressed: { opacity: 0.6 },
  label: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  text: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18, paddingHorizontal: px(spacing[8]), paddingBottom: px(spacing[10]) },
}));
