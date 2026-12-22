/**
 * Выбор группы (группа в верхней панели списков и календаря): «Все группы» и мои группы, текущая с галочкой,
 * ниже «Управление группами». Групп нет — создание и вступление по коду.
 * Презентационный нижний лист: занимает весь Modal родителя.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ID } from '@/lib/types';
import { Icon, fonts, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { GroupInvitation } from './GroupInvitation';
import { Mark } from './components/AccountMenu';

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

/** До этой ширины экрана — компактные отступы и заголовок */
const NARROW = 365;

type RowProps = {
  label: string;
  icon: ReactNode;
  right?: ReactNode;
  /** Линия сверху: у всех строк, кроме первой */
  divided?: boolean;
  checked: boolean;
  onPress?: () => void;
};

function Row({ label, icon, right, divided, checked, onPress }: RowProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={checked}
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, divided ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hair } : null]}
    >
      <View style={styles.rowIcon}>{icon}</View>
      <Text style={[styles.rowText, { color: c.text }]}>{label}</Text>
      {right}
    </Pressable>
  );
}

export const GroupPickerSheet = memo(function GroupPickerSheet(props: GroupPickerSheetProps) {
  const styles = useStyles();
  const { dark, c } = useTheme();
  const { width } = useWindowDimensions();
  const { visible, groups, bottomInset = 0, onClose, onPick, onManage, onCreate, onJoin } = props;
  if (!visible) return null;

  const narrow = width <= NARROW;
  const hasGroups = groups.length > 0;
  const selected = dark ? '#6cd5aa' : '#007c50';
  const buttonStyle = [styles.button, narrow ? styles.buttonNarrow : null, { backgroundColor: dark ? '#2c2e2e' : '#e7e7e0' }];
  const buttonTextStyle = [styles.buttonText, narrow ? styles.buttonTextNarrow : null, { color: c.text }];
  const noteStyle = [styles.note, { color: c.muted }];

  return (
    <View style={styles.root}>
      <Pressable
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#00000088' : '#12141140' }]}
      />
      <View accessibilityViewIsModal style={[styles.sheet, narrow ? styles.sheetNarrow : null, { backgroundColor: c.bg }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, narrow ? styles.titleNarrow : null, { color: c.text }]}>
            {hasGroups ? 'Какие записи показать?' : 'Планируйте вместе'}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
            <Icon name="close" size={18} color={c.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.scroll} alwaysBounceVertical={false} keyboardShouldPersistTaps="handled">
          {hasGroups ? (
            <>
              <View accessibilityRole="radiogroup">
                {groups.map((g, i) => (
                  <Row
                    key={g.id}
                    label={g.name}
                    divided={i > 0}
                    checked={g.current}
                    icon={<Mark name="people" size={21} color={g.current ? selected : c.text} />}
                    right={g.current ? <Icon name="check" size={18} color={selected} /> : null}
                    onPress={onPick ? () => onPick(g.id) : undefined}
                  />
                ))}
              </View>
              <Pressable accessibilityRole="button" onPress={onManage} style={buttonStyle}>
                <Text style={buttonTextStyle}>Управление группами</Text>
              </Pressable>
              <Text style={noteStyle}>
                Личные записи при любом фильтре видны только вам. Лупа ищет по всем доступным записям.
              </Text>
            </>
          ) : (
            <GroupInvitation onCreate={() => onCreate?.()} onJoin={() => onJoin?.()} />
          )}
          <View style={{ height: (narrow ? 12 : 17) + bottomInset }} />
        </ScrollView>
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxHeight: '94%',
    paddingTop: px(8),
    paddingHorizontal: px(17),
    borderTopLeftRadius: px(17),
    borderTopRightRadius: px(17),
  },
  sheetNarrow: { paddingHorizontal: px(13) },
  header: { minHeight: px(46), marginBottom: px(7), flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontFamily: fonts.sans600, fontSize: 23, lineHeight: 27.14, letterSpacing: -0.73 },
  titleNarrow: { fontSize: 21, lineHeight: 24.78 },
  // Зона нажатия не уменьшается вместе с плотностью
  close: { width: 44, height: 44, marginRight: -9, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: { minHeight: px(51), paddingVertical: px(6), flexDirection: 'row', alignItems: 'center', gap: px(12) },
  rowIcon: { width: 21, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 20 },
  button: {
    minHeight: px(47),
    marginTop: px(10),
    paddingVertical: px(6),
    paddingHorizontal: px(12),
    borderRadius: px(7),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonNarrow: { minHeight: px(44) },
  buttonText: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  buttonTextNarrow: { fontSize: 14 },
  note: { marginTop: px(6), marginBottom: px(9), fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18.2 },
}));
