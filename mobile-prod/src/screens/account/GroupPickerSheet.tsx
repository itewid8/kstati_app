/**
 * Выбор группы (группа в верхней панели списков и календаря): «Все группы» и мои группы, текущая с галочкой,
 * ниже «Управление группами». Групп нет — создание и вступление по коду.
 * Презентационный нижний лист: занимает весь Modal родителя.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ID } from '@/lib/types';
import { Icon, PushButton, SheetHead, size as S, space, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { GroupInvitation } from './GroupInvitation';
import { radius, spacing } from '@/ui/tokens';

export type PickerGroup = {
  id: ID;
  name: string;
  /** Для совместимости, в окне не показывается */
  meta: string;
  current: boolean;
};

export type GroupPickerSheetProps = {
  visible: boolean;
  groups: PickerGroup[];
  bottomInset?: number;
  onClose?: () => void;
  onPick?: (id: ID) => void;
  /** Страница управления группами */
  onManage?: () => void;
  onCreate?: () => void;
  onJoin?: () => void;
};

function Row({ label, divided, checked, onPress }: { label: string; divided: boolean; checked: boolean; onPress?: () => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={checked}
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, { backgroundColor: checked ? c.text : c.panel }, divided && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}
    >
      <Text style={[T.rowTitle, styles.rowText, { color: checked ? c.bg : c.text }]}>{label}</Text>
      {checked ? <Icon name="check" size={14} color={c.bg} /> : null}
    </Pressable>
  );
}

export const GroupPickerSheet = memo(function GroupPickerSheet(props: GroupPickerSheetProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const { visible, groups, bottomInset = 0, onClose, onPick, onManage, onCreate, onJoin } = props;
  if (!visible) return null;

  const hasGroups = groups.length > 0;
  return (
    <View style={styles.root}>
      <Pressable
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
      />
      <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg, borderTopColor: c.border, paddingBottom: 18 + bottomInset }]}>
        <View style={[styles.grabber, { backgroundColor: c.hairStrong }]} />
        <SheetHead title={hasGroups ? 'Какие записи показать?' : 'Группа'} onClose={onClose} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} alwaysBounceVertical={false} keyboardShouldPersistTaps="handled">
          <View accessibilityRole={hasGroups ? 'radiogroup' : undefined} style={{ borderRadius: radius.control, borderWidth: S.border, borderColor: c.border, backgroundColor: c.panel }}>
            {hasGroups ? groups.map((g, i) => (
              <Row key={g.id} label={g.name} divided={i > 0} checked={g.current} onPress={onPick ? () => onPick(g.id) : undefined} />
            )) : <GroupInvitation onCreate={() => onCreate?.()} onJoin={() => onJoin?.()} />}
          </View>
          {hasGroups ? <PushButton label="Управление группами" onPress={onManage} /> : null}
        </ScrollView>
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '94%', borderTopWidth: S.border, paddingTop: spacing[8], paddingHorizontal: space.side, borderRadius: radius.section, gap: px(spacing[10]) },
  grabber: { alignSelf: 'center', width: S.grabberWidth, height: S.grabberHeight, marginBottom: px(spacing[4]) },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: px(spacing[10]) },
  row: { minHeight: hit(S.row), paddingHorizontal: px(spacing[12]), paddingVertical: px(spacing[6]), flexDirection: 'row', alignItems: 'center', borderRadius: radius.control, gap: px(spacing[10]) },
  rowText: { flex: 1 },
}));
