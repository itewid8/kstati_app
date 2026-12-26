/**
 * Настройки виджета. Сверху закреплены превью на обоях, размеры 1×1 / 2×1 / 2×2 / 4×2 / 4×4 (только для просмотра)
 * и вкладки «Содержание» (кнопка записи, чьи дела) и «Оформление» (фон, шапка, текст и запись).
 * Если экран низкий или повёрнут, превью не закрепляется и листается вместе с настройками.
 * Превью — виджет в настоящих размерах, уменьшенный, чтобы целиком влезть в рамку. Снизу Отмена / Сохранить.
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { faceColors, headAlpha, WIDGET_OPACITY_MIN, type WidgetPrefs, type WidgetTone } from '@/lib/widgetData';
import { AccountPage, MenuRow, MenuSection, MenuSwitch } from '../account/components/AccountMenu';
import { OptionGrid } from '../account/components/OptionGrid';
import { SaveBar } from '../account/components/SaveBar';
import { Icon, ModalSheet, Tabs, size as S, space, type as T, useTheme } from '@/ui';
import { Slider } from './components/Slider';
import { Wallpaper } from './Wallpaper';
import { FaceDays, FaceNext, FaceRec, FaceStack, type FaceDay, type FaceHeader, type FaceItem } from './WidgetFace';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type WidgetSize = '1x1' | '2x1' | '2x2' | '4x2' | '4x4';
export const WIDGET_SIZES: readonly WidgetSize[] = ['1x1', '2x1', '2x2', '4x2', '4x4'];

const SIZE_OPTIONS = WIDGET_SIZES.map((key) => ({ key, label: key.replace('x', '×') }));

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
/** До этой ширины включительно рамка предпросмотра ниже */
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
  // Всё закреплённое, кроме самой рамки: подпись, размеры и вкладки
  const pinnedChrome = 88;
  const freeStage =
    screen.height - insets.top - insets.bottom - PAGE_CHROME - (error ? ERROR_SPACE : 0) - pinnedChrome - MIN_SETTINGS;
  const isPinned = screen.height >= screen.width && freeStage >= MIN_STAGE;
  const stageHeight = isPinned ? Math.min(wantedStage, freeStage) : wantedStage;

  const bgTone = prefs.bg === 'auto' ? (preview.dark ? 'dark' : 'light') : prefs.bg;
  const clash = size !== '1x1' && (prefs.text === bgTone || prefs.time === bgTone);

  const previewArea = (
    <View style={[styles.preview, isPinned && styles.pinned]}>
      <View style={[styles.stage, { height: stageHeight, borderColor: c.border }]}>
        <Wallpaper dark={preview.dark} />
        <View style={StyleSheet.absoluteFill} onLayout={onStage} pointerEvents="none" />
        {stage ? <Preview size={size} prefs={prefs} data={preview} box={stage} /> : null}
      </View>
      <View accessibilityLabel="Размер в предпросмотре">
        <OptionGrid options={SIZE_OPTIONS} value={size} onChange={onChangeSize} />
      </View>
      <Tabs items={TABS} value={tab} onChange={setTab} />
    </View>
  );

  const footer = (
    <View>
      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[T.small, styles.error, { color: c.red }]}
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
      {clash ? (
        <Text accessibilityLiveRegion="polite" style={[T.small, { color: c.red }]}>
          Текст сливается с фоном
        </Text>
      ) : null}
      {tab === 'content' ? (
        <>
          <MenuSection title="Запись">
            <MenuSwitch first label="Кнопка записи голоса" value={prefs.mic} onChange={(mic) => set({ mic })} />
          </MenuSection>
          <MenuSection title="Чьи дела показывать">
            <CheckRow first label="Все группы и личные дела" checked={allGroups} onPress={selectAll} />
            {groups.map((g) => (
              <CheckRow
                key={g.id}
                label={g.id === '@me' ? 'Личные дела' : g.name}
                checked={prefs.groups.includes(g.id)}
                onPress={() => toggleGroup(g.id)}
              />
            ))}
          </MenuSection>
          {lastSource ? (
            <Text accessibilityLiveRegion="polite" style={[T.small, { color: c.red }]}>
              Оставьте один источник или выберите все
            </Text>
          ) : null}
        </>
      ) : (
        <>
          <MenuSection title="Фон">
            {toneRow('bg', true)}
            <OpacityRow
              name="Прозрачность фона"
              percent={transparency}
              value={(1 - prefs.opacity) / MAX_TRANSPARENCY}
              onChange={(t) => set({ opacity: Math.round((1 - t * MAX_TRANSPARENCY) * 100) / 100 })}
            />
          </MenuSection>
          <MenuSection title="Шапка">
            {toneRow('head', true)}
            <OpacityRow
              name="Прозрачность шапки"
              percent={headTransparency}
              value={1 - headAlpha(prefs)}
              onChange={(t) => set({ headOpacity: Math.round((1 - t) * 100) / 100 })}
            />
          </MenuSection>
          <MenuSection title="Текст и запись">
            {toneRow('text', true)}
            {toneRow('time')}
            {toneRow('micTone')}
          </MenuSection>
        </>
      )}
      {picker ? (
        <ModalSheet title={TONE_TITLES[picker]} bottom={insets.bottom} backdropLabel="Закрыть выбор цвета" onClose={() => setPicker(null)}>
          <OptionGrid
            options={TONES}
            value={prefs[picker]}
            onChange={(tone) => {
              onChange?.({ ...prefs, [picker]: tone });
              setPicker(null);
            }}
          />
        </ModalSheet>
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

function CheckRow({ label, checked, first, onPress }: { label: string; checked: boolean; first?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, { borderTopColor: c.hair, borderTopWidth: first ? 0 : S.hairline }]}
    >
      <View style={[styles.check, { borderColor: c.hairStrong, backgroundColor: checked ? c.text : 'transparent' }]}>
        {checked ? <Icon name="check" size={12} color={c.bg} /> : null}
      </View>
      <Text numberOfLines={2} style={[T.rowTitle, styles.flex, { color: c.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function OpacityRow({ name, percent, value, onChange }: { name: string; percent: number; value: number; onChange: (value: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.row, { borderTopColor: c.hair, borderTopWidth: S.hairline }]}>
      <Text style={[T.rowMeta, { color: c.muted }]}>Прозрачность</Text>
      <View style={styles.flex}>
        <Slider value={value} onChange={onChange} accessibilityLabel={name} />
      </View>
      <Text style={[T.rowMeta, styles.percent, { color: c.text }]}>{`${percent}%`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  preview: { gap: spacing[8] },
  pinned: { marginTop: spacing[10], marginHorizontal: space.side },
  stage: { overflow: 'hidden', borderRadius: radius.control, borderWidth: S.border },
  row: { minHeight: S.row, paddingHorizontal: spacing[8], flexDirection: 'row', alignItems: 'center', gap: spacing[10] },
  check: { width: S.checkbox, height: S.checkbox, borderRadius: radius.mark, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  percent: { minWidth: controlSize[34], textAlign: 'right' },
  error: { marginTop: spacing[8], marginBottom: spacing[4], marginHorizontal: space.side },
});
