/**
 * Календари телефона (из Настроек): показывать ли события телефона в календаре «Кстати», какие календари и куда
 * переносить их события; перенести списком; удалить все перенесённые. Нет доступа — «РАЗРЕШИТЬ».
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { PhoneAccess } from '@/lib/phoneCalendarNative';
import { SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { AccountHeader } from '../account/components/AccountHeader';
import { AccountRow } from '../account/components/AccountRow';
import { Toggle } from '../account/components/Toggle';
import { accountText } from '../account/components/accountTheme';
import { Tick, accessNotice } from './PhoneParts';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type PhoneCalRow = { id: string; title: string; account: string; color: string; on: boolean; dest: string };

export type PhoneCalendarsScreenProps = {
  access: PhoneAccess | null;
  show: boolean;
  cals: readonly PhoneCalRow[];
  /** Сколько дел перенесено из телефона */
  imported: number;
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  onAsk?: () => void;
  onOpenSettings?: () => void;
  onToggleShow?: (on: boolean) => void;
  onToggleCal?: (id: string) => void;
  onPickDest?: (id: string) => void;
  onImport?: () => void;
  onDropAll?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
const noop = () => {};

export const PhoneCalendarsScreen = memo(function PhoneCalendarsScreen(props: PhoneCalendarsScreenProps) {
  const styles = useStyles();
  const { access, show, cals, imported, insets = NO_INSETS } = props;
  const { c } = useTheme();
  const on = cals.filter((x) => x.on).length;
  const notice = accessNotice(access, props.onAsk ?? noop, props.onOpenSettings ?? noop);
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.innerTop, paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader caption="Настройки" title="Календари телефона" onBack={props.onBack} />
        <View style={styles.sections}>
          {notice ?? (
            <>
              <SectionBox title="Слой">
                <View style={[styles.switchRow, { backgroundColor: c.panel }]}>
                  <Text style={[accountText.rowLabel, { color: c.text }]}>Показывать в календаре</Text>
                  <Toggle value={show} onChange={props.onToggleShow} accessibilityLabel="Показывать в календаре" />
                </View>
              </SectionBox>

              <SectionBox title="Календари" count={`${on} из ${cals.length}`}>
                <View style={!show && styles.faded}>
                  {cals.map((cal, i) => (
                    <View key={cal.id} style={[styles.cal, { backgroundColor: c.panel }, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: cal.on }}
                        accessibilityLabel={cal.title}
                        onPress={props.onToggleCal ? () => props.onToggleCal!(cal.id) : undefined}
                        style={styles.calMain}
                      >
                        <View style={[styles.swatch, { backgroundColor: cal.color }]} />
                        <View style={styles.calText}>
                          <Text numberOfLines={1} style={[styles.calTitle, { color: c.text }]}>{cal.title}</Text>
                          <Text numberOfLines={1} style={[styles.calMeta, { color: c.muted }]}>{cal.account}</Text>
                        </View>
                        <Tick on={cal.on} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Куда переносить: ${cal.dest}`}
                        onPress={props.onPickDest ? () => props.onPickDest!(cal.id) : undefined}
                        style={[styles.dest, { borderColor: c.border }]}
                      >
                        <Text numberOfLines={1} style={[styles.destText, { color: c.text }]}>{cal.dest}</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </SectionBox>

              {imported ? (
                <SectionBox title="Перенесено" count={String(imported)}>
                  <AccountRow label="Удалить все перенесённые" danger onPress={props.onDropAll} chevron={false} />
                </SectionBox>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {notice ? null : (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16, borderTopColor: c.hair, backgroundColor: c.bg }]}>
          <Pressable accessibilityRole="button" onPress={props.onImport} style={[styles.button, { borderColor: c.text, backgroundColor: c.text }]}>
            <Text style={[styles.buttonText, { color: c.bg }]}>Перенести списком</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },
  sections: { marginTop: px(spacing[12]), gap: px(spacing[10]) },
  switchRow: { height: hit(S.row), paddingHorizontal: px(spacing[8]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  faded: { opacity: 0.4 },
  cal: { minHeight: hit(controlSize[52]), paddingRight: px(spacing[8]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  calMain: { flex: 1, minHeight: hit(controlSize[52]), paddingLeft: px(spacing[8]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  swatch: { width: 10, borderRadius: radius.compact, height: 10 },
  calText: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  calTitle: { fontFamily: fonts.sans500, fontSize: 14 },
  calMeta: { fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.5 },
  dest: { height: controlSize[32], maxWidth: 120, paddingHorizontal: px(spacing[8]), borderRadius: radius.control, borderWidth: S.border, justifyContent: 'center' },
  destText: { fontFamily: fonts.mono400, fontSize: 9, letterSpacing: 0.6 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: px(spacing[16]), paddingHorizontal: px(space.side), borderTopWidth: S.hairline },
  button: { height: hit(controlSize[44]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.mono600, fontSize: 10.5, letterSpacing: 1 },
}));
