/**
 * Раскрытая строка «ВИДНО» (C-EditVisible): «Только я» и мои группы с отметкой и подписью режима группы.
 * Отметка у группы — решение для этого дела: режим группы на него больше не влияет.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID } from '@/lib/types';
import { Icon, Marquee, fonts, size as S, useTheme } from '@/ui';
import { PanelLabel } from '../components/FieldTable';
import { ET } from '../components/text';
import { controlSize, spacing, radius } from '@/ui/tokens';

export type VisibleGroup = {
  id: ID;
  name: string;
  /** «ВСЕ, КРОМЕ СКРЫТЫХ» / «ТОЛЬКО ВЫБРАННЫЕ» — мой режим в группе */
  mode: string;
  visible: boolean;
};

export type VisiblePanelProps = {
  onlyMe: boolean;
  groups: readonly VisibleGroup[];
  onToggleOnly?: () => void;
  onToggleGroup?: (id: ID) => void;
};

const Box = memo(function Box({ checked }: { checked: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.check, { borderColor: checked ? c.text : c.hairStrong, backgroundColor: checked ? c.text : c.bg }]}>
      {checked ? <Icon name="check" size={11} color={c.bg} /> : null}
    </View>
  );
});

export const VisiblePanel = memo(function VisiblePanel({ onlyMe, groups, onToggleOnly, onToggleGroup }: VisiblePanelProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: onlyMe }}
        accessibilityLabel="Только я"
        onPress={onToggleOnly}
        style={[styles.only, { borderColor: c.border, backgroundColor: c.panel }]}
      >
        <Icon name="lock" size={13} color={c.text} />
        <Text style={[styles.onlyText, { color: c.text }]}>Только я</Text>
        <Box checked={onlyMe} />
      </Pressable>
      <PanelLabel text="Группы" />
      <View style={[styles.box, { borderColor: c.border }]}>
        {groups.map((g, i) => (
          <Pressable
            key={g.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: g.visible }}
            accessibilityLabel={g.name}
            onPress={onToggleGroup ? () => onToggleGroup(g.id) : undefined}
            style={[styles.group, { backgroundColor: c.panel }, i > 0 && [styles.divided, { borderTopColor: c.hair }]]}
          >
            <View style={styles.text}>
              <Marquee style={[ET.memberName, { color: c.text }]}>{g.name}</Marquee>
              <Marquee style={[styles.mode, { color: c.muted }]}>{g.mode}</Marquee>
            </View>
            <Box checked={g.visible} />
          </Pressable>
        ))}
      </View>
    </>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  only: { height: hit(controlSize[40]), borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  onlyText: { flex: 1, fontFamily: fonts.mono600, fontSize: 10, letterSpacing: 0.8 },
  box: { borderRadius: radius.control, borderWidth: S.border },
  /** Кнопка 44 вместе с разделителем (border-box) */
  group: { height: hit(S.row), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]), paddingHorizontal: px(spacing[10]) },
  divided: { borderTopWidth: S.hairline },
  text: { flex: 1, minWidth: 0, gap: px(spacing[1]) },
  mode: { fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.18, lineHeight: 11 },
  check: { width: px(S.checkbox), height: px(S.checkbox), borderRadius: radius.mark, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
}));
