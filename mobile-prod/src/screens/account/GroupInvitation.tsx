import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { createDensityStyles, useDensity } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { Icon, fonts, useTheme } from '@/ui';

const dim = ({ pressed }: { pressed: boolean }) => (pressed ? { opacity: 0.55 } : null);
const CREATE_PATH = 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM19 7v8m-4-4h8';
const JOIN_PATH = 'M9 3 6 21M18 3l-3 18M4 9h17M3 15h17';

function InvitationRow({ label, path, onPress }: { label: string; path: string; onPress: () => void }) {
  const s = useStyles();
  const c = useTheme().c;
  const { px } = useDensity();
  return (
    <Pressable onPress={() => onPress()} style={(st) => [s.inviteRow, dim(st)]} accessibilityRole="button" accessibilityLabel={label}>
      <Svg width={px(21)} height={px(21)} viewBox="0 0 24 24" fill="none">
        <Path d={path} stroke={c.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
      <Text style={[s.inviteRowT, { color: c.text }]}>{label}</Text>
      <Svg width={px(18)} height={px(18)} viewBox="0 0 24 24" fill="none">
        <Path d="M8 4l8 8-8 8" stroke={c.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </Pressable>
  );
}

/** Создать группу, вступить по коду и пояснение о видимости записей */
export function GroupInvitation({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  const s = useStyles();
  const c = useTheme().c;
  const [privacy, setPrivacy] = useState(false);
  return (
    <View>
      <InvitationRow label="Создать группу" path={CREATE_PATH} onPress={onCreate} />
      <View style={[s.inviteLine, { backgroundColor: c.hair }]} />
      <InvitationRow label="Вступить по коду" path={JOIN_PATH} onPress={onJoin} />
      <Pressable onPress={() => setPrivacy((v) => !v)} style={(st) => [s.question, dim(st)]} accessibilityRole="button"
        accessibilityState={{ expanded: privacy }} aria-expanded={privacy}>
        <Icon name="info" size={18} color={c.accent} />
        <Text style={[s.questionT, { color: c.accent }]}>Кто увидит мои записи?</Text>
        <View style={privacy ? s.flipped : null}><Icon name="chevronDown" size={18} color={c.accent} /></View>
      </Pressable>
      {privacy ? (
        <Text style={[s.inviteText, { color: c.muted }]}>Участники увидят список «Хочу». Видимость дел вы выберете до вступления. Личные заметки останутся у вас.</Text>
      ) : null}
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  inviteText: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: px(12), minHeight: hit(51) },
  inviteRowT: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  inviteLine: { height: 1 },
  question: { flexDirection: 'row', alignItems: 'center', gap: px(7), minHeight: hit(44) },
  questionT: { flexShrink: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19, letterSpacing: -0.16 },
  flipped: { transform: [{ rotate: '180deg' }] },
}));
