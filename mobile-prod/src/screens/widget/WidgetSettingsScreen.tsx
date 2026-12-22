/**
 * Настройки виджета. Сверху закреплены превью на обоях, размеры 1×1 / 2×1 / 2×2 / 4×2 / 4×4 (только для просмотра)
 * и вкладки «Содержание» (кнопка записи, чьи дела) и «Оформление» (фон, шапка, текст и запись).
 * Если экран низкий или повёрнут, превью не закрепляется и листается вместе с настройками.
 * Превью — виджет в настоящих размерах, уменьшенный, чтобы целиком влезть в рамку. Снизу Отмена / Сохранить.
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { memo, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { faceColors, headAlpha, WIDGET_OPACITY_MIN, type WidgetPrefs, type WidgetTone } from '@/lib/widgetData';
import { AccountPage, MenuRow } from '../account/components/AccountMenu';
import { SaveBar } from '../account/components/SaveBar';
import { Icon, fonts, useTheme } from '@/ui';
import { Slider } from './components/Slider';
import { Wallpaper } from './Wallpaper';
import { FaceDays, FaceNext, FaceRec, FaceStack, type FaceDay, type FaceHeader, type FaceItem } from './WidgetFace';

export type WidgetSize = '1x1' | '2x1' | '2x2' | '4x2' | '4x4';
export const WIDGET_SIZES: readonly WidgetSize[] = ['1x1', '2x1', '2x2', '4x2', '4x4'];

export type WidgetGroupOption = { id: string; name: string };

export type WidgetPreviewData = { header: FaceHeader; days: readonly FaceDay[]; items: readonly FaceItem[]; dark: boolean };

export type WidgetSettingsScreenProps = {
  prefs: WidgetPrefs;
  size: WidgetSize;
  preview: WidgetPreviewData;
  groups: readonly WidgetGroupOption[];
  canSave: boolean;
  /** Ошибка сохранения: экран остаётся открытым, можно повторить */
  error?: string;
  insets: { top: number; bottom: number };
  onChange?: (prefs: WidgetPrefs) => void;
  onChangeSize?: (size: WidgetSize) => void;
  onCancel?: () => void;
  onSave?: () => void;
};

const TONES: ReadonlyArray<{ key: WidgetTone; label: string }> = [
  { key: 'auto', label: 'Авто' },
  { key: 'light', label: 'Светлый' },
  { key: 'dark', label: 'Тёмный' },
];

/** Прозрачность в настройках: 0…100% (непрозрачность не ниже WIDGET_OPACITY_MIN) */
const MAX_TRANSPARENCY = 1 - WIDGET_OPACITY_MIN;
/** Размеры карточек в предпросмотре. */
const REAL: Record<WidgetSize, readonly [number, number]> = { '1x1': [78, 78], '2x1': [192, 78], '2x2': [179, 177], '4x2': [310, 165], '4x4': [280, 296] };
/** Ширина, до которой включительно действуют узкие размеры макета */
const NARROW = 365;
/** Примерная высота шапки страницы и панели сохранения без безопасных зон */
const PAGE_CHROME = 136;
const ERROR_SPACE = 40;
/** Сколько места оставить настройкам под закреплённым превью и наименьшая высота закреплённой рамки */
const MIN_SETTINGS = 110;
const MIN_STAGE = 110;

type Tab = 'content' | 'look';
const TABS: ReadonlyArray<{ key: Tab; label: string }> = [
  { key: 'content', label: 'Содержание' },
  { key: 'look', label: 'Оформление' },
];

type ToneKey = 'bg' | 'head' | 'text' | 'time' | 'micTone';
const TONE_TITLES: Record<ToneKey, string> = {
  bg: 'Цвет фона',
  head: 'Цвет шапки',
  text: 'Названия дел',
  time: 'Время',
  micTone: 'Кнопка записи',
};
const toneLabel = (tone: WidgetTone) => TONES.find((t) => t.key === tone)?.label ?? 'Авто';

export const WidgetSettingsScreen = memo(function WidgetSettingsScreen(props: WidgetSettingsScreenProps) {
  const { prefs, size, preview, groups, canSave, error, insets, onChange, onChangeSize, onCancel, onSave } = props;
  const { c } = useTheme();
  const set = (patch: Partial<WidgetPrefs>) => onChange?.({ ...prefs, ...patch });
  const [tab, setTab] = useState<Tab>('content');
  const [picker, setPicker] = useState<ToneKey | null>(null);
  const [lastSource, setLastSource] = useState(false);
  const allGroups = prefs.groups.length === 0;
  const selectAll = () => {
    setLastSource(false);
    if (!allGroups) set({ groups: [] });
  };
  const toggleGroup = (id: string) => {
    if (!prefs.groups.includes(id)) {
      setLastSource(false);
      set({ groups: [...prefs.groups, id] });
      return;
    }
    // Пустой массив означает «все», поэтому последний видимый источник снять нельзя
    if (!groups.some((g) => g.id !== id && prefs.groups.includes(g.id))) {
      setLastSource(true);
      return;
    }
    setLastSource(false);
    set({ groups: prefs.groups.filter((g) => g !== id) });
  };
  const transparency = Math.round((1 - prefs.opacity) * 100);
  const headTransparency = Math.round((1 - headAlpha(prefs)) * 100);
  // Место внутри рамки превью (без её линии)
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null);
  const onStage = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setStage({ w: width, h: height });
  };

  const screen = useWindowDimensions();
  const narrow = screen.width <= NARROW;
  const wantedStage = size === '4x4' ? (narrow ? 241 : 322) : narrow ? 168 : 206;
  // Всё закреплённое, кроме самой рамки: подпись, размеры, вкладки и отступы
  const pinnedChrome = narrow ? 120 : 136;
  const freeStage =
    screen.height - insets.top - insets.bottom - PAGE_CHROME - (error ? ERROR_SPACE : 0) - pinnedChrome - MIN_SETTINGS;
  const isPinned = screen.height >= screen.width && freeStage >= MIN_STAGE;
  const stageHeight = isPinned ? Math.min(wantedStage, freeStage) : wantedStage;

  const bgTone = prefs.bg === 'auto' ? (preview.dark ? 'dark' : 'light') : prefs.bg;
  const hint =
    size === '1x1'
      ? null
      : prefs.text === bgTone || prefs.time === bgTone
        ? 'Проверьте контраст текста и фона. Цвет «Авто» подстраивается под фон.'
        : transparency >= 60
          ? 'На прозрачном фоне текст зависит от обоев.'
          : null;

  const previewArea = (
    <View style={isPinned ? { marginHorizontal: narrow ? 13 : 18 } : { marginBottom: narrow ? 9 : 14 }}>
      <View style={styles.previewHead}>
        <Text style={[styles.previewTitle, { color: c.muted }]}>Размер в предпросмотре</Text>
        <Text style={[styles.platform, { color: c.muted }]}>Android</Text>
      </View>
      <View style={[styles.stage, { height: stageHeight, marginTop: narrow ? 5 : 9 }]}>
        <Wallpaper dark={preview.dark} />
        <View style={StyleSheet.absoluteFill} onLayout={onStage} pointerEvents="none" />
        {stage ? <Preview size={size} prefs={prefs} data={preview} box={stage} /> : null}
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Размер в предпросмотре"
        style={[styles.sizes, { marginTop: narrow ? 6 : 9, backgroundColor: c.alt }]}
      >
        {WIDGET_SIZES.map((key) => {
          const on = key === size;
          const label = key.replace('x', '×');
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Размер ${label}`}
              onPress={() => onChangeSize?.(key)}
              style={[styles.sizeButton, on && { backgroundColor: c.text }]}
            >
              <Text numberOfLines={1} style={[styles.sizeText, { fontSize: narrow ? 12 : 13, color: on ? c.bg : c.text }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View accessibilityRole="tablist" style={[styles.tabs, { marginTop: narrow ? 3 : 12 }]}>
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              onPress={() => setTab(t.key)}
              style={[styles.tab, { borderBottomColor: on ? c.text : 'transparent' }]}
            >
              <Text numberOfLines={1} style={[styles.tabText, { fontSize: narrow ? 12.5 : 14, color: on ? c.text : c.muted }]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const footer = (
    <View>
      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: c.red, marginHorizontal: narrow ? 13 : 18 }]}
        >
          {error}
        </Text>
      ) : null}
      <SaveBar
        saveLabel={error ? 'Повторить' : 'Сохранить'}
        canSave={canSave}
        onSave={onSave}
        onCancel={onCancel}
        bottomInset={insets.bottom}
      />
    </View>
  );

  const toneRow = (key: ToneKey, first = false) => (
    <MenuRow first={first} label={TONE_TITLES[key]} value={toneLabel(prefs[key])} onPress={() => setPicker(key)} />
  );

  return (
    <AccountPage title="Виджет" insets={insets} onBack={onCancel} pinned={isPinned ? previewArea : undefined} footer={footer}>
      {isPinned ? null : previewArea}
      {hint ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.topHint, { color: c.red }]}>
          {hint}
        </Text>
      ) : null}
      {tab === 'content' ? (
        <View>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: prefs.mic }}
            accessibilityLabel="Кнопка записи голоса"
            onPress={() => set({ mic: !prefs.mic })}
            style={[styles.switchRow, { marginTop: narrow ? 2 : -2 }]}
          >
            <Text style={[styles.rowText, { color: c.text, fontSize: narrow ? 14 : 15 }]}>Кнопка записи голоса</Text>
            <View
              style={[
                styles.switchTrack,
                { backgroundColor: prefs.mic ? c.success : c.muted, alignItems: prefs.mic ? 'flex-end' : 'flex-start' },
              ]}
            >
              <View style={styles.switchThumb} />
            </View>
          </Pressable>
          {size === '1x1' ? (
            <Text style={[styles.note, { color: c.muted }]}>
              В размере 1×1 остаётся только кнопка записи. Переключатель действует на остальные размеры.
            </Text>
          ) : null}
          <View style={styles.sources}>
            <Section title="Чьи дела показывать">
              <CheckRow label="Все группы и личные дела" checked={allGroups} onPress={selectAll} />
              {groups.map((g) => (
                <CheckRow
                  key={g.id}
                  label={g.id === '@me' ? 'Личные дела' : g.name}
                  checked={prefs.groups.includes(g.id)}
                  onPress={() => toggleGroup(g.id)}
                />
              ))}
              {lastSource ? (
                <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: c.red }]}>
                  Оставьте один источник или выберите все
                </Text>
              ) : null}
            </Section>
          </View>
        </View>
      ) : (
        <View>
          <Section title="Фон">
            {toneRow('bg', true)}
            <OpacityRow
              name="Прозрачность фона"
              percent={transparency}
              value={(1 - prefs.opacity) / MAX_TRANSPARENCY}
              onChange={(t) => set({ opacity: Math.round((1 - t * MAX_TRANSPARENCY) * 100) / 100 })}
            />
          </Section>
          <Section title="Шапка">
            {toneRow('head', true)}
            <OpacityRow
              name="Прозрачность шапки"
              percent={headTransparency}
              value={1 - headAlpha(prefs)}
              onChange={(t) => set({ headOpacity: Math.round((1 - t) * 100) / 100 })}
            />
          </Section>
          <Section title="Текст и запись">
            {toneRow('text', true)}
            {toneRow('time')}
            {toneRow('micTone')}
          </Section>
        </View>
      )}
      <Text style={[styles.note, styles.commonNote, { color: c.muted }]}>
        Оформление и группы применяются ко всем размерам. Размер самого виджета меняется на рабочем столе.
      </Text>
      {picker ? (
        <TonePicker
          title={TONE_TITLES[picker]}
          value={prefs[picker]}
          bottomInset={insets.bottom}
          onClose={() => setPicker(null)}
          onSelect={(tone) => {
            onChange?.({ ...prefs, [picker]: tone });
            setPicker(null);
          }}
        />
      ) : null}
    </AccountPage>
  );
});

/** Превью: виджет в настоящем размере по центру рамки, уменьшенный, если не влезает */
const Preview = memo(function Preview({ size, prefs, data, box }: { size: WidgetSize; prefs: WidgetPrefs; data: WidgetPreviewData; box: { w: number; h: number } }) {
  const fc = faceColors(prefs, data.dark ? 'dark' : 'light');
  const [w, h] = REAL[size];
  const compact = box.w < 330;
  const zoom = compact && size === '4x4' ? 0.75 : compact && size === '2x2' ? 0.85 : compact && size === '4x2' ? 0.86 : 1;
  const scale = Math.min(zoom, (box.w * 0.9) / w, (box.h - 14) / h);
  const place = { position: 'absolute' as const, left: (box.w - w) / 2, top: (box.h - h) / 2, transform: [{ scale }] };
  switch (size) {
    case '1x1':
      return <FaceRec size={w} c={fc} style={place} />;
    case '2x1':
      return <FaceNext width={w} height={h} c={fc} item={data.items[0] ?? null} style={place} />;
    case '2x2':
      return <FaceStack width={w} height={h} c={fc} header={data.header} items={data.items} style={place} />;
    default:
      return <FaceDays width={w} height={h} c={fc} header={data.header} days={data.days} style={place} />;
  }
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { c } = useTheme();
  const narrow = useWindowDimensions().width <= NARROW;
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text, fontSize: narrow ? 16 : 17 }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function CheckRow({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.checkRow, { borderBottomColor: c.hair, borderBottomWidth: StyleSheet.hairlineWidth }]}
    >
      <View style={[styles.check, { borderColor: checked ? c.accent : c.muted, backgroundColor: checked ? c.accent : 'transparent' }]}>
        {checked ? <Icon name="check" size={15} color={c.bg} /> : null}
      </View>
      <Text numberOfLines={2} style={[styles.rowText, { color: c.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function OpacityRow({ name, percent, value, onChange }: { name: string; percent: number; value: number; onChange: (value: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={styles.opacityRow}>
      <Text style={[styles.opacityLabel, { color: c.muted }]}>Прозрачность</Text>
      <View style={styles.flex}>
        <Slider value={value} onChange={onChange} accessibilityLabel={name} />
      </View>
      <Text style={[styles.percent, { color: c.text }]}>{`${percent}%`}</Text>
    </View>
  );
}

/** Нижнее окно выбора цвета: выбор сразу закрывает; закрывают также фон, крестик и «Назад» Android */
function TonePicker({
  title,
  value,
  bottomInset,
  onSelect,
  onClose,
}: {
  title: string;
  value: WidgetTone;
  bottomInset: number;
  onSelect: (tone: WidgetTone) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modal}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть выбор цвета" onPress={onClose} style={styles.backdrop} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: bottomInset + 16 }]}>
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.text }]}>
              {title}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
              <Text style={[styles.closeText, { color: c.text }]}>×</Text>
            </Pressable>
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel={title}>
            {TONES.map((t) => {
              const on = t.key === value;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={t.label}
                  onPress={() => onSelect(t.key)}
                  style={styles.checkRow}
                >
                  <View style={[styles.radio, { borderColor: on ? c.accent : c.muted }]}>
                    {on ? <View style={[styles.radioDot, { backgroundColor: c.accent }]} /> : null}
                  </View>
                  <Text style={[styles.rowText, { color: c.text }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  previewTitle: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16 },
  platform: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16 },
  stage: { borderRadius: 10, overflow: 'hidden' },
  sizes: { flexDirection: 'row', borderRadius: 7, padding: 3 },
  sizeButton: { flex: 1, height: 40, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  sizeText: { fontFamily: fonts.mono500 },
  tabs: { flexDirection: 'row' },
  tab: { flex: 1, height: 44, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontFamily: fonts.sans500, fontSize: 14 },
  hint: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  topHint: { marginBottom: 10 },
  section: { marginBottom: 12 },
  sectionTitle: { fontFamily: fonts.sans600, letterSpacing: -0.45, lineHeight: 22, marginBottom: 6 },
  sources: { marginTop: 16 },
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTrack: { width: 44, height: 26, borderRadius: 6, padding: 4, justifyContent: 'center' },
  switchThumb: { width: 18, height: 18, borderRadius: 3, backgroundColor: '#fff' },
  rowText: { flex: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  checkRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 11 },
  check: { width: 21, height: 21, borderWidth: 1.5, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  opacityRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  opacityLabel: { fontFamily: fonts.sans500, fontSize: 13 },
  percent: { minWidth: 42, textAlign: 'right', fontFamily: fonts.mono500, fontSize: 13 },
  note: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  commonNote: { marginBottom: 16 },
  error: { marginTop: 8, marginBottom: 4, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingHorizontal: 18, paddingTop: 12 },
  sheetHead: { minHeight: 44, marginBottom: 4, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { flex: 1, fontFamily: fonts.sans600, fontSize: 21, lineHeight: 26 },
  close: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontFamily: fonts.sans400, fontSize: 28, lineHeight: 32 },
  radio: { width: 21, height: 21, borderWidth: 1.5, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 11, height: 11, borderRadius: 6 },
});
