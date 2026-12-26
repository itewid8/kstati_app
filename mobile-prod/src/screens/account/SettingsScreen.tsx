/**
 * Настройки приложения (C-Settings): корневой список и страницы «Тема», «Масштаб интерфейса», «Голосовой ввод»,
 * «Напоминания», «О приложении». Какая страница открыта, решает родитель (section / onSection).
 * На страницах с выбором он не применяется сразу: снизу ОТМЕНА / СОХРАНИТЬ (активна, когда что-то изменили).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Text, ScaleProvider } from '@/ui/ScaledText';
import { PRIVACY_URL, SUPPORT_EMAIL } from '@/lib/links';
import type { MicMode, ThemePref } from '@/lib/types';
import { UI_SCALES, scaleRow, scaleSpace, type UiScale } from '@/lib/uiScale';
import { fonts, palettes, personColor, size as S, type as T, useTheme, type Scheme } from '@/ui';
import { AccountPage, MenuRow, MenuSection, MenuSwitch } from './components/AccountMenu';
import { OptionGrid, type Option } from './components/OptionGrid';
import { ScaleSlider } from './components/ScaleSlider';
import { SaveBar } from './components/SaveBar';
import { spacing, radius, controlSize } from '@/ui/tokens';

export type RecognitionLang = 'ru' | 'en' | 'auto';

/** Очередь отправки по записям: сколько ждут и сколько сервер отклонил */
export type SyncStatus = { pending: number; rejected: number };

export type SettingsScreenProps = {
  theme: ThemePref;
  /** Масштаб интерфейса в процентах; обычный — 100 */
  uiScale?: UiScale;
  micMode: MicMode;
  language: RecognitionLang;
  remindersOn: boolean;
  /** Сводка правил для дел со временем: «ЗА 2 Ч · НАКАНУНЕ В 20:00» */
  timedReminders: string;
  /** Сводка для дел на весь день: «НАКАНУНЕ В 20:00» */
  allDayReminders: string;
  /** Голосовые запросы за сегодня и дневной лимит */
  voiceUsed: number;
  voiceLimit: number;
  /** Сервер отвечает */
  serverOnline: boolean;
  vpnOn: boolean;
  /** «1.0.3 (42)» */
  version: string;
  insets?: { top: number; bottom: number };
  /** Строки поддержки и политики; выключены, пока у приложения нет адресов */
  showAboutLinks?: boolean;
  /** Выбор отличается от сохранённого */
  canSave?: boolean;

  onBack?: () => void;
  onChangeTheme?: (theme: ThemePref) => void;
  onChangeUiScale?: (scale: UiScale) => void;
  onChangeMicMode?: (mode: MicMode) => void;
  onChangeLanguage?: (lang: RecognitionLang) => void;
  reminderPermission?: 'allow' | 'ask' | 'blocked' | 'loading' | 'web';
  onToggleReminders?: (value: boolean) => void;
  compact?: boolean;
  onCompact?: (value: boolean) => void;
  onContactSupport?: () => void;
  onOpenPrivacy?: () => void;
  /** «Обучение»: карточки для проверки распознавания и разбора (тест) */
  onOpenPractice?: () => void;
  /** Открытая страница; нет — корневой список */
  section?: 'options' | 'theme' | 'scale' | 'voice' | 'about';
  onSection?: (s: 'theme' | 'scale' | 'voice' | 'about' | 'reminders') => void;
  /** Состояние синхронизации в шапке корневого экрана */
  status?: string;
  onSync?: () => void;
  /** «Расходы на ИИ» (прототип, отладка) */
  onOpenSpend?: () => void;
  /** Отзыв: ошибка или предложение */
  onOpenFeedback?: () => void;
  bugButton?: boolean;
  onToggleBugButton?: (value: boolean) => void;
  feedbackDraft?: boolean;
  /** Календари телефона: слой в календаре и перенос событий */
  onOpenPhoneCalendars?: () => void;
  /** Недавно удалённые: сколько записей */
  trashCount?: number;
  onOpenTrash?: () => void;
  /** Заметки из других приложений (файлы, несколько сразу) */
  onOpenNoteImport?: () => void;
  /** Настройки виджета на рабочем столе; нет — раздела нет (iOS без платного аккаунта) */
  onOpenWidget?: () => void;
  /** Строка «Синхронизация» в СОЕДИНЕНИЕ; нет — строки нет */
  onOpenSync?: () => void;
  syncStatus?: SyncStatus;
  onCancel?: () => void;
  onSave?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };

const THEME_OPTIONS: Option<ThemePref>[] = [
  { key: 'system', label: 'Системная' },
  { key: 'light', label: 'Светлая' },
  { key: 'dark', label: 'Тёмная' },
];

/** Ключи OptionGrid строковые, поэтому проценты переводим в строку и обратно */
const SCALE_OPTIONS: Option<string>[] = UI_SCALES.map((s) => ({ key: String(s), label: `${s}%` }));

const SCALE_NOTES = [
  { title: 'Список покупок', text: 'Молоко, хлеб, яблоки и кофе' },
  { title: 'Идеи на выходные', text: 'Съездить за город и позвать друзей' },
];

const MIC_OPTIONS: Option<MicMode>[] = [
  { key: 'tap', label: 'Нажатие' },
  { key: 'hold', label: 'Удержание' },
];

/** Подписи на корневой странице */
const THEME_CHOICES: Option<ThemePref>[] = [{ key: 'system', label: 'Система' }, ...THEME_OPTIONS.slice(1)];
const MIC_CHOICES: Option<MicMode>[] = [
  { key: 'tap', label: 'Нажать' },
  { key: 'hold', label: 'Удерживать' },
];

const LANG_OPTIONS: Option<RecognitionLang>[] = [
  { key: 'ru', label: 'Русский' },
  { key: 'en', label: 'Английский' },
  { key: 'auto', label: 'Авто' },
];

/** Цвета миниатюр: показывают обе темы сразу, поэтому не зависят от текущей */
const previewOf = (scheme: Scheme) => {
  const { bg, panel, text, hair, border, alt, red } = palettes[scheme];
  const marks = (['blue', 'pink', 'green'] as const).map((key) => personColor(key, scheme));
  return { bg, panel, text, hair, border, strip: alt, red, marks };
};
type PreviewPalette = ReturnType<typeof previewOf>;
const PREVIEW = { light: previewOf('light'), dark: previewOf('dark') };

/** Дела на миниатюре по дням недели; color — номер цвета в palette.marks */
const THUMB_EVENTS = [
  { y: 41, h: 16, color: 0 },
  { y: 52, h: 12, color: 1 },
  { y: 44, h: 8, color: 2 },
  { y: 40, h: 16, color: 1 },
  { y: 54, h: 10, color: 0 },
  { y: 41, h: 9, color: 2 },
  { y: 46, h: 14, color: 0 },
];

const EXAMPLE_ITEMS = [
  { label: 'Забрать заказ', time: '11:00' },
  { label: 'Каток с Кариной', time: '16:30' },
  { label: 'Позвонить маме', time: '19:00' },
];

/** Высоты столбиков в долях волны (40), чтобы не выходить за неё при любом масштабе */
const WAVE = Array.from({ length: 32 }, (_, i) => {
  const h = 5 + Math.round(28 * Math.abs(Math.cos(i * 0.55) * Math.sin(i * 0.21)));
  return `${(h / 40) * 100}%` as const;
});

const NARROW_WIDTH = 365;

function usePreviewPalette(theme: ThemePref): PreviewPalette {
  const scheme = useColorScheme();
  const dark = theme === 'dark' || (theme === 'system' && scheme === 'dark');
  return dark ? PREVIEW.dark : PREVIEW.light;
}

/** «0.1.0 (1)» → «Версия 0.1.0 · Сборка 1» */
function versionLine(version: string): string {
  const match = /^(.*?)\s*\((.+)\)$/.exec(version);
  return match ? `Версия ${match[1]} · Сборка ${match[2]}` : `Версия ${version}`;
}

/** «ЖДУТ 3 · ОТКЛОНЕНО 1»: только числа, без содержимого записей */
function syncMeta(s?: SyncStatus): string | undefined {
  if (!s) return undefined;
  const parts: string[] = [];
  if (s.pending) parts.push(`Ждут ${s.pending}`);
  if (s.rejected) parts.push(`Отклонено ${s.rejected}`);
  return parts.length ? parts.join(' · ') : 'Очередь пуста';
}

/** Миниатюра календаря: целиком или её половина (для системной темы) */
function ThumbPane({ palette, half }: { palette: PreviewPalette; half?: 'left' | 'right' }) {
  const styles = useStyles();
  const viewBox = half === 'left' ? '0 0 56 70' : half === 'right' ? '56 0 56 70' : '0 0 112 70';
  return (
    <View style={[styles.thumbPane, { backgroundColor: palette.bg }]}>
      <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="none">
        <Rect x={0} y={0} width={112} height={70} fill={palette.bg} />
        <Rect x={9} y={9} width={31} height={5} fill={palette.text} />
        <Rect x={91} y={7} width={11} height={9} fill={palette.text} />
        <Rect x={9} y={20} width={94} height={7} fill={palette.strip} />
        <Rect x={38} y={20} width={23} height={7} fill={palette.text} />
        {THUMB_EVENTS.map((_, i) => (
          <Rect key={`day-${i}`} x={10 + i * 14} y={32} width={6} height={3} fill={i === 2 ? palette.red : palette.text} />
        ))}
        {THUMB_EVENTS.map((_, i) =>
          i > 0 ? <Rect key={`line-${i}`} x={6 + i * 14} y={39} width={0.7} height={25} fill={palette.hair} /> : null,
        )}
        <Rect x={6} y={38} width={98} height={0.8} fill={palette.hair} />
        {THUMB_EVENTS.map(({ y, h }, i) => (
          <Rect key={`event-${i}`} x={8 + i * 14} y={y} width={10} height={h} fill={palette.panel} />
        ))}
        {THUMB_EVENTS.map(({ y, h, color }, i) => (
          <Rect key={`mark-${i}`} x={8 + i * 14} y={y} width={1.6} height={h} fill={palette.marks[color]} />
        ))}
      </Svg>
    </View>
  );
}

type ThemePickerProps = { value: ThemePref; onChange?: (theme: ThemePref) => void };

/** Три миниатюры в ряд; системная — пополам светлая и тёмная */
const ThemePicker = memo(function ThemePicker({ value, onChange }: ThemePickerProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  return (
    <View accessibilityRole="radiogroup" style={styles.thumbs}>
      {THEME_OPTIONS.map(({ key, label }) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityLabel={label}
            aria-checked={selected}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange?.(key)}
            style={styles.thumbOption}
          >
            <View style={[styles.thumbFrame, narrow && styles.thumbFrameNarrow]}>
              <View style={[styles.thumb, { borderColor: c.hair }]}>
                {key !== 'dark' ? <ThumbPane palette={PREVIEW.light} half={key === 'system' ? 'left' : undefined} /> : null}
                {key !== 'light' ? <ThumbPane palette={PREVIEW.dark} half={key === 'system' ? 'right' : undefined} /> : null}
              </View>
              {selected ? (
                <>
                  <View style={[styles.thumbOutline, { borderColor: c.hairStrong }]} />
                  <View style={[styles.thumbCheck, { backgroundColor: c.text }]}>
                    <Svg width={13} height={13} viewBox="0 0 13 13" fill="none">
                      <Path d="M2.5 6.8 5.3 9.5 10.5 3.8" stroke={c.bg} strokeWidth={2} />
                    </Svg>
                  </View>
                </>
              ) : null}
            </View>
            <Text numberOfLines={1} style={[styles.thumbLabel, narrow && styles.thumbLabelNarrow, { color: c.text }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

/** Цветные строки дел в выбранной теме, ещё до сохранения */
function ThemeExample({ theme }: { theme: ThemePref }) {
  const styles = useStyles();
  const palette = usePreviewPalette(theme);
  return (
    <View style={[styles.panel, { backgroundColor: palette.bg }]}>
      <Text style={[styles.exampleTitle, { color: palette.text }]}>Воскресенье, 20 декабря</Text>
      {EXAMPLE_ITEMS.map(({ label, time }, i) => (
        <View key={label} style={[styles.exampleRow, { backgroundColor: palette.panel, borderColor: palette.hair, borderLeftColor: palette.marks[i] }]}>
          <Text style={[styles.exampleText, { color: palette.text }]}>{label}</Text>
          <Text style={[styles.exampleTime, { color: palette.text }]}>{time}</Text>
        </View>
      ))}
    </View>
  );
}

type RecState = 'idle' | 'recording' | 'done';

const REC_CAPTION: Record<RecState, string> = {
  idle: 'Проба без микрофона',
  recording: 'Идёт имитация записи…',
  done: 'Запись завершена. Команда не списана.',
};

/** Проба кнопки REC: только имитация, без микрофона и сети. При смене режима пересоздаётся через key */
function RecTrial({ mode, theme }: { mode: MicMode; theme: ThemePref }) {
  const styles = useStyles();
  const { c } = useTheme();
  const palette = usePreviewPalette(theme);
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  const [state, setState] = useState<RecState>('idle');
  const recording = state === 'recording';
  const hold = mode === 'hold';

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') setState('idle');
    });
    return () => sub.remove();
  }, []);

  const start = () => setState('recording');
  /** После сброса отпускание кнопки не должно показывать «Запись завершена» */
  const finish = () => setState((s) => (s === 'recording' ? 'done' : s));
  const label = hold ? (recording ? 'Отпустите REC' : 'Удерживать REC') : recording ? 'Закончить' : 'Нажать REC';

  return (
    <View style={[styles.panel, styles.recPanel, { backgroundColor: palette.bg, borderTopColor: c.hair }]}>
      <View style={styles.wave}>
        {WAVE.map((height, i) => (
          <View
            key={i}
            style={[styles.waveBar, { height, backgroundColor: recording ? palette.red : palette.text }]}
          />
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.recCaption, { color: c.muted }]}>
        {REC_CAPTION[state]}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={hold ? undefined : recording ? finish : start}
        onPressIn={hold ? start : undefined}
        onPressOut={hold ? finish : undefined}
        onBlur={() => setState('idle')}
        style={[styles.recButton, { backgroundColor: palette.panel, borderColor: palette.border }]}
      >
        <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3"
            stroke={palette.red}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Text style={[styles.recButtonText, narrow && styles.recButtonTextNarrow, { color: palette.text }]}>{label}</Text>
      </Pressable>
    </View>
  );
}

/** Две заметки в выбранном масштабе, ещё до сохранения */
function ScaleExample({ scale }: { scale: UiScale }) {
  const styles = useStyles();
  const { c } = useTheme();
  const minHeight = scaleRow(50, scale);
  return (
    <ScaleProvider value={scale}>
      <View style={[styles.scaleExample, { paddingHorizontal: scaleSpace(12, scale), backgroundColor: c.panel }]}>
        {SCALE_NOTES.map(({ title, text }, i) => (
          <View key={title} style={[{ minHeight, justifyContent: 'center' }, i > 0 && [styles.scaleDivider, { borderTopColor: c.hair }]]}>
            <Text numberOfLines={1} style={[styles.scaleTitle, { color: c.text }]}>
              {title}
            </Text>
            <Text numberOfLines={2} style={[styles.scaleText, { color: c.muted }]}>
              {text}
            </Text>
          </View>
        ))}
      </View>
    </ScaleProvider>
  );
}

function AboutHeader({ version }: { version: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.aboutHeader}>
      <Text style={[styles.aboutName, { color: c.text }]}>Кстати</Text>
      <Text style={[styles.aboutVersion, { color: c.muted }]}>{versionLine(version)}</Text>
    </View>
  );
}

export const SettingsScreen = memo(function SettingsScreen(props: SettingsScreenProps) {
  const {
    theme,
    uiScale = 100,
    micMode,
    language,
    remindersOn,
    version,
    insets = NO_INSETS,
    showAboutLinks = true,
    canSave = false,
    section = 'options',
    onSection,
    onBack,
    onOpenPhoneCalendars,
    onOpenNoteImport,
    onOpenTrash,
    onOpenFeedback,
    onOpenSpend,
    onOpenPractice,
    onOpenSync,
  } = props;
  const isWeb = Platform.OS === 'web';
  const saveBar = <SaveBar canSave={canSave} bottomInset={insets.bottom} onCancel={props.onCancel} onSave={props.onSave} />;

  if (section === 'theme') {
    return (
      <AccountPage title="Тема" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuSection title="Оформление приложения">
          <ThemePicker value={theme} onChange={props.onChangeTheme} />
        </MenuSection>
        <MenuSection title="Так будут выглядеть дела">
          <ThemeExample theme={theme} />
        </MenuSection>
      </AccountPage>
    );
  }

  if (section === 'scale') {
    const changeScale = (key: string) => {
      const next = UI_SCALES.find((s) => String(s) === key);
      if (next !== undefined) props.onChangeUiScale?.(next);
    };
    return (
      <AccountPage title="Масштаб" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuSection title="Размер">
          <OptionGrid inset options={SCALE_OPTIONS.slice(0, 4)} value={String(uiScale)} onChange={changeScale} />
          <OptionGrid inset options={SCALE_OPTIONS.slice(4)} value={String(uiScale)} onChange={changeScale} />
        </MenuSection>
        <MenuSection title="Как выглядят заметки">
          <ScaleExample scale={uiScale} />
        </MenuSection>
      </AccountPage>
    );
  }

  if (section === 'voice') {
    return (
      <AccountPage title="Голосовой ввод" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuSection title="Кнопка REC">
          <OptionGrid inset options={MIC_OPTIONS} value={micMode} onChange={props.onChangeMicMode} />
          <RecTrial key={micMode} mode={micMode} theme={theme} />
        </MenuSection>
        <MenuSection title="Язык распознавания">
          <OptionGrid inset options={LANG_OPTIONS} value={language} onChange={props.onChangeLanguage} />
        </MenuSection>
      </AccountPage>
    );
  }

  if (section === 'about') {
    return (
      <AccountPage title="О приложении" insets={insets} onBack={onBack}>
        <AboutHeader version={version} />
        <MenuSection title="Соединение">
          <MenuRow first label="Сервер" value={props.serverOnline ? 'На связи' : 'Нет связи'} />
          {Platform.OS === 'android' ? <MenuRow label="VPN" value={props.vpnOn ? 'Включён' : 'Выключен'} /> : null}
          {onOpenSync ? <MenuRow label="Синхронизация" meta={syncMeta(props.syncStatus)} onPress={onOpenSync} /> : null}
        </MenuSection>
        {showAboutLinks ? (
          <MenuSection title="Информация">
            <MenuRow first label="Написать в поддержку" meta={SUPPORT_EMAIL} onPress={props.onContactSupport} />
            <MenuRow
             
              label="Политика конфиденциальности"
              meta={PRIVACY_URL.replace(/^https?:\/\//, '')}
              onPress={props.onOpenPrivacy}
            />
          </MenuSection>
        ) : null}
      </AccountPage>
    );
  }

  const page = (to: 'theme' | 'scale' | 'voice' | 'reminders', label: string) =>
    onSection ? { label, onPress: () => onSection(to) } : undefined;
  const toReminders = onSection ? () => onSection('reminders') : undefined;
  const access = isWeb || !remindersOn ? undefined
    : props.reminderPermission === 'blocked' ? 'Нет доступа'
    : props.reminderPermission === 'ask' ? 'Нужен доступ' : undefined;

  return (
    <AccountPage caption="Профиль" title="Настройки" insets={insets} onBack={onBack} status={props.status} onSync={props.onSync}>
      <MenuSection title="Тема" open={page('theme', 'Тема')}>
        <OptionGrid inset options={THEME_CHOICES} value={theme} onChange={props.onChangeTheme} />
      </MenuSection>
      <MenuSection title="Масштаб, %" open={page('scale', 'Масштаб интерфейса')}>
        <ScaleSlider value={uiScale} onChange={props.onChangeUiScale} />
      </MenuSection>
      <MenuSection title="Кнопка записи" open={page('voice', 'Голосовой ввод')}>
        <OptionGrid inset options={MIC_CHOICES} value={micMode} onChange={props.onChangeMicMode} />
      </MenuSection>
      <MenuSection title="Язык распознавания">
        <OptionGrid inset options={LANG_OPTIONS} value={language} onChange={props.onChangeLanguage} />
      </MenuSection>

      <MenuSection title="Напоминания" open={page('reminders', 'Напоминания')}>
        <MenuSwitch first label="Напоминать о делах" meta={access} value={remindersOn} onChange={props.onToggleReminders} />
        <MenuRow label="Дела со временем" meta={props.timedReminders} onPress={toReminders} />
        <MenuRow label="Дела на весь день" meta={props.allDayReminders} onPress={toReminders} />
      </MenuSection>

      <MenuSection title="Списки">
        <MenuSwitch first label="Компактные строки" value={!!props.compact} onChange={props.onCompact} />
        {onOpenTrash ? (
          <MenuRow label="Недавно удалённые" value={props.trashCount === undefined ? undefined : String(props.trashCount)} onPress={onOpenTrash} />
        ) : null}
      </MenuSection>

      {onOpenPhoneCalendars || onOpenNoteImport || props.onOpenWidget ? (
        <MenuSection title="Телефон">
          {onOpenPhoneCalendars ? <MenuRow first label="Календари телефона" onPress={onOpenPhoneCalendars} /> : null}
          {onOpenNoteImport ? <MenuRow first={!onOpenPhoneCalendars} label="Импорт заметок" onPress={onOpenNoteImport} /> : null}
          {props.onOpenWidget ? <MenuRow first={!onOpenPhoneCalendars && !onOpenNoteImport} label="Виджет" onPress={props.onOpenWidget} /> : null}
        </MenuSection>
      ) : null}

      <MenuSection title="Помощь">
        {onOpenFeedback ? <MenuRow first label="Написать нам" name="Обратная связь" value={props.feedbackDraft ? 'Черновик' : undefined} onPress={onOpenFeedback} /> : null}
        {props.onToggleBugButton ? <MenuSwitch label="Кнопка отзыва на экране" name="Кнопка отзыва" value={!!props.bugButton} onChange={props.onToggleBugButton} /> : null}
        <MenuRow
          first={!onOpenFeedback && !props.onToggleBugButton}
          label="О приложении"
          value={version.split(' ')[0]}
          onPress={onSection ? () => onSection('about') : undefined}
        />
      </MenuSection>

      {onOpenSpend || onOpenPractice ? (
        <MenuSection title="Для тестирования">
          {onOpenSpend ? <MenuRow first label="Расходы на ИИ" onPress={onOpenSpend} /> : null}
          {onOpenPractice ? <MenuRow first={!onOpenSpend} label="Обучение" onPress={onOpenPractice} /> : null}
        </MenuSection>
      ) : null}
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  thumbs: { flexDirection: 'row', gap: px(spacing[9]), padding: px(spacing[8]) },
  /** minWidth 0: на ширине 320 подпись сжимается, а не распирает колонку */
  thumbOption: { flex: 1, minWidth: 0 },
  thumbFrame: { alignSelf: 'stretch', height: px(67) },
  thumbFrameNarrow: { height: px(57) },
  thumb: { flex: 1, borderRadius: radius.control, borderWidth: S.border, overflow: 'hidden', flexDirection: 'row' },
  /** Обводка снаружи: размер миниатюры не меняется */
  thumbOutline: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderRadius: radius.control, borderWidth: S.border },
  thumbCheck: { position: 'absolute', right: 0, bottom: 0, width: controlSize[18], height: controlSize[18], alignItems: 'center', borderRadius: radius.mark, justifyContent: 'center' },
  thumbPane: { flex: 1, overflow: 'hidden' },
  thumbLabel: { ...T.tab, marginTop: px(spacing[8]), maxWidth: '100%' },
  thumbLabelNarrow: { fontSize: 9, letterSpacing: 0 },
  panel: { padding: px(spacing[8]) },
  exampleTitle: { fontFamily: fonts.sans700, fontSize: 16, lineHeight: 20, letterSpacing: -0.3 },
  exampleRow: {
    marginTop: px(spacing[7]),
    minHeight: px(controlSize[40]),
    paddingHorizontal: px(spacing[8]),
    borderRadius: radius.control,
    borderWidth: S.hairline,
    borderLeftWidth: S.strip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(spacing[8]),
  },
  exampleText: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 14, lineHeight: 17 },
  exampleTime: { fontFamily: fonts.mono600, fontSize: 12 },
  recPanel: { borderRadius: radius.section, borderTopWidth: S.hairline },
  wave: { height: px(controlSize[40]), marginTop: px(spacing[8]), marginBottom: px(spacing[14]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[3]) },
  waveBar: { flex: 1, maxWidth: px(6) },
  recCaption: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },
  recButton: {
    marginTop: px(spacing[10]),
    minHeight: hit(S.row),
    paddingHorizontal: px(spacing[12]),
    borderRadius: radius.control,
    borderWidth: S.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: px(spacing[8]),
  },
  /** userSelect: при удержании в браузере текст кнопки не выделяется */
  recButtonText: { ...T.action, userSelect: 'none' },
  recButtonTextNarrow: { fontSize: 10 },
  aboutHeader: { paddingVertical: px(spacing[6]), gap: px(spacing[4]) },
  aboutName: { fontFamily: fonts.sans700, fontSize: 34, lineHeight: 38, letterSpacing: -1.7 },
  aboutVersion: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },
  scaleExample: {},
  scaleDivider: { borderTopWidth: S.hairline },
  /** Базовые размеры: масштаб применяет Text */
  scaleTitle: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 17 },
  scaleText: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 13 },
}));
