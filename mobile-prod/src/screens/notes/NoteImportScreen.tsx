/**
 * Перенести заметки (из файлов или нескольких сразу через «Поделиться»). Сначала — «Выбрать файл» и форматы;
 * потом источник (файл, сколько заметок, сколько уже есть), заметки группами «ярлык → тема» (нажатие на шапку
 * выбирает группу), уже перенесённые — бледные. Снизу: в какие темы, ВЫБРАТЬ / Снять все, Перенести N.
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Icon, IconButton, SectionBox, fonts, size as S, space, type as T, useTheme } from '@/ui';
import { AccountHeader } from '../account/components/AccountHeader';
import { Loading, PhoneNotice, Tick } from '../phone/PhoneParts';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type NoteRow = { key: string; title: string; meta: string; state: 'new' | 'done'; checked: boolean };
export type NoteGroup = { key: string; title: string; rows: readonly NoteRow[] };

export type NoteImportScreenProps = {
  phase: 'empty' | 'loading' | 'ready';
  /** «takeout-keep.zip», «ИЗ GOOGLE KEEP» */
  sourceTitle?: string;
  /** «GOOGLE KEEP · 46 ЗАМЕТОК · 1 УЖЕ ЕСТЬ» */
  sourceMeta?: string;
  groups: readonly NoteGroup[];
  destLabel: string;
  selected: number;
  allChecked: boolean;
  /** Нет модулей в сборке / ошибка чтения */
  error?: string;
  insets?: { top: number; bottom: number };
  /** Табы «События / Заметки» под заголовком */
  tabs?: ReactNode;
  onBack?: () => void;
  /** «?» в шапке: как перенести через «Поделиться» */
  onHelp?: () => void;
  onPick?: () => void;
  onToggleRow?: (key: string) => void;
  onToggleGroup?: (key: string) => void;
  onToggleAll?: () => void;
  onPickDest?: () => void;
  onTransfer?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
/** Основной способ — коротко; подробнее — по «?» (components/NoteShareHelp) */
/** «Поделиться → Кстати» пока только на Android: на iPhone для этого нужно расширение общего доступа */
const SHARE = Platform.OS === 'android';
const SHARE_STEPS = ['Откройте заметку в другом приложении', 'Нажмите «Поделиться»', 'Выберите «Кстати» и нажмите «Сохранить»'];

const Row = memo(function Row({ row, onToggle }: { row: NoteRow; onToggle?: (k: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const free = row.state === 'new';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: row.checked, disabled: !free }}
      accessibilityLabel={row.title}
      disabled={!free}
      onPress={onToggle ? () => onToggle(row.key) : undefined}
      style={[styles.row, { borderTopColor: c.hair }, !free && styles.faded]}
    >
      {free ? <Tick on={row.checked} /> : <Icon name="check" size={14} color={c.muted} />}
      <View style={styles.text}>
        <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{row.title}</Text>
        <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{free ? row.meta : 'Перенесено'}</Text>
      </View>
    </Pressable>
  );
});

export const NoteImportScreen = memo(function NoteImportScreen(props: NoteImportScreenProps) {
  const styles = useStyles();
  const { phase, groups, destLabel, selected, allChecked, insets = NO_INSETS } = props;
  const { c } = useTheme();
  const ready = phase === 'ready';
  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.innerTop, paddingBottom: insets.bottom + (ready ? 170 : 24) }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader
          caption="Заметки"
          title="Импорт"
          onBack={props.onBack}
          right={SHARE && props.onHelp ? <IconButton icon="help" accessibilityLabel="Как перенести заметки" onPress={props.onHelp} /> : undefined}
        />
        {props.tabs}
        <View style={styles.body}>
          {props.error ? <PhoneNotice text={props.error} /> : null}
          {phase === 'empty' ? (
            <>
              {SHARE ? (
              <View style={[styles.box, { borderColor: c.border, backgroundColor: c.panel }]}>
                <View style={[styles.head, { backgroundColor: c.text }]}>
                  <Text style={[styles.headText, styles.flex, { color: c.bg }]}>Поделиться → Кстати</Text>
                </View>
                {SHARE_STEPS.map((t, i) => (
                  <View key={t} style={[styles.step, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
                    <Text style={[styles.num, { color: c.text }]}>{String(i + 1).padStart(2, '0')}</Text>
                    <Text style={[styles.stepText, { color: c.text }]}>{t}</Text>
                  </View>
                ))}
                {props.onHelp ? (
                  <Pressable accessibilityRole="button" onPress={props.onHelp} style={[styles.more, { borderTopColor: c.hair }]}>
                    <Text style={[styles.smallText, { color: c.text }]}>Несколько заметок сразу и весь Keep</Text>
                    <Icon name="chevronRight" size={10} color={c.text} />
                  </Pressable>
                ) : null}
              </View>
              ) : null}
              <View style={[styles.box, styles.pick, { borderColor: c.border, backgroundColor: c.panel }]}>
                <Text style={[styles.formats, { color: c.muted }]}>ZIP из Google Takeout, JSON, TXT или MD</Text>
                <Pressable accessibilityRole="button" onPress={props.onPick} style={[styles.button, { borderColor: c.border, backgroundColor: c.panel }]}>
                  <Text style={[styles.buttonText, { color: c.text }]}>Выбрать файл</Text>
                </Pressable>
              </View>
            </>
          ) : phase === 'loading' ? (
            <Loading />
          ) : (
            <>
              <View style={[styles.box, styles.source, { borderColor: c.border, backgroundColor: c.panel }]}>
                <Icon name="folder" size={16} color={c.text} />
                <View style={styles.text}>
                  <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{props.sourceTitle}</Text>
                  <Text numberOfLines={1} style={[styles.meta, { color: c.muted }]}>{props.sourceMeta}</Text>
                </View>
                {props.onPick ? (
                  <Pressable accessibilityRole="button" onPress={props.onPick} style={[styles.small, { borderColor: c.border }]}>
                    <Text style={[styles.smallText, { color: c.text }]}>Другой файл</Text>
                  </Pressable>
                ) : null}
              </View>
              {groups.length ? (
                <>
                  <SectionBox
                    title="Заметки"
                    count={String(groups.reduce((n, x) => n + x.rows.length, 0))}
                    action={props.onToggleAll && { label: allChecked ? 'Снять все' : 'Выбрать все', onPress: props.onToggleAll }}
                  />
                  {groups.map((g) => (
                  <View key={g.key} style={[styles.box, { borderColor: c.border, backgroundColor: c.panel }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${g.title}: выбрать все`}
                      onPress={props.onToggleGroup ? () => props.onToggleGroup!(g.key) : undefined}
                      style={[styles.head, { backgroundColor: c.text }]}
                    >
                      <Text numberOfLines={1} style={[styles.headText, styles.flex, { color: c.bg }]}>{g.title}</Text>
                      <Text style={[styles.headText, { color: c.bg }]}>{String(g.rows.length).padStart(2, '0')}</Text>
                    </Pressable>
                    {g.rows.map((r) => (
                      <Row key={r.key} row={r} onToggle={props.onToggleRow} />
                    ))}
                  </View>
                ))}
                </>
              ) : (
                <PhoneNotice text="Заметок в файле не нашлось" />
              )}
            </>
          )}
        </View>
      </ScrollView>
      {ready && groups.length ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16, borderTopColor: c.hair, backgroundColor: c.bg }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`В какие темы: ${destLabel}`} onPress={props.onPickDest} style={[styles.dest, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text style={[styles.destLabel, { color: c.muted }]}>В темы</Text>
            <Text numberOfLines={1} style={[styles.destValue, { color: c.text }]}>{destLabel}</Text>
            <Icon name="chevronDown" size={10} color={c.text} />
          </Pressable>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !selected }}
              disabled={!selected}
              onPress={props.onTransfer}
              style={[styles.button, styles.main, { borderColor: c.text, backgroundColor: c.text }, !selected && styles.faded]}
            >
              <Text style={[styles.buttonText, { color: c.bg }]}>{selected ? `Перенести ${selected}` : 'Перенести'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },
  body: { marginTop: px(spacing[12]), gap: px(spacing[10]) },
  box: { borderRadius: radius.control, borderWidth: S.border },
  pick: { padding: px(spacing[12]), gap: px(spacing[12]) },
  formats: T.rowMeta,
  source: { minHeight: hit(controlSize[52]), paddingLeft: px(spacing[10]), paddingRight: px(spacing[8]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  text: { flex: 1, minWidth: 0, gap: px(spacing[3]) },
  title: { ...T.rowTitle },
  meta: T.rowMeta,
  small: { height: controlSize[32], paddingHorizontal: px(spacing[10]), borderRadius: radius.control, borderWidth: S.border, justifyContent: 'center' },
  smallText: T.small,
  step: { paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[10]), flexDirection: 'row', gap: px(spacing[10]) },
  num: { width: controlSize[20], fontFamily: fonts.mono600, fontSize: 11, lineHeight: 19 },
  stepText: { flex: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  more: { height: hit(S.row), paddingHorizontal: px(spacing[10]), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: S.hairline },
  head: { height: hit(S.sectionHeader), paddingHorizontal: px(spacing[8]), flexDirection: 'row', alignItems: 'center', borderRadius: radius.compact, gap: px(spacing[8]) },
  headText: T.section,
  row: { minHeight: hit(controlSize[56]), paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[6]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]), borderTopWidth: S.hairline },
  faded: { opacity: 0.4 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: px(spacing[12]), paddingHorizontal: px(space.side), gap: px(spacing[10]), borderTopWidth: S.hairline },
  dest: { height: hit(controlSize[40]), paddingHorizontal: px(spacing[10]), borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  destLabel: T.fieldLabel,
  destValue: { flex: 1, ...T.rowTitle },
  buttons: { flexDirection: 'row', gap: px(spacing[8]) },
  button: { height: hit(controlSize[44]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 2 },
  buttonText: T.action,
}));
