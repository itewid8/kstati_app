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
import { fonts, useTheme } from '@/ui';
import { AccountPage, MenuCard, MenuRow, MenuSection, MenuSwitch, QuotaCard } from './components/AccountMenu';
import { OptionGrid, type Option } from './components/OptionGrid';
import { SaveBar } from './components/SaveBar';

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
  onToggleReminders?: (on: boolean) => void;
  onEditTimedReminders?: () => void;
  onEditAllDayReminders?: () => void;
  onContactSupport?: () => void;
  onOpenPrivacy?: () => void;
  /** «Обучение»: карточки для проверки распознавания и разбора (тест) */
  onOpenPractice?: () => void;
  /** Открытая страница; нет — корневой список */
  section?: 'options' | 'theme' | 'scale' | 'voice' | 'about' | 'reminders';
  onSection?: (s: 'theme' | 'scale' | 'voice' | 'about' | 'reminders') => void;
  /** Состояние синхронизации в шапке корневого экрана */
  status?: string;
  onSync?: () => void;
  /** Расход голосовых команд для карточки статистики */
  quota?: { used: number; limit: number } | null;
  /** «Расходы на ИИ» (прототип, отладка) */
  onOpenSpend?: () => void;
  onUsage?: () => void;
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

const LANG_OPTIONS: Option<RecognitionLang>[] = [
  { key: 'ru', label: 'Русский' },
  { key: 'en', label: 'Английский' },
  { key: 'auto', label: 'Авто' },
];

/** Сводка приходит заглавными: показываем обычным регистром */
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase('ru-RU') + s.slice(1).toLocaleLowerCase('ru-RU');

const LANG_SHORT: Record<RecognitionLang, string> = { ru: 'RU', en: 'EN', auto: 'Авто' };

const THEME_HINT: Record<ThemePref, string> = {
  light: 'Светлая тема остаётся включённой даже вечером.',
  system: 'Тема меняется вместе с темой устройства.',
  dark: 'Тёмная тема остаётся включённой и днём.',
};

const MIC_HINT: Record<MicMode, string> = {
  tap: 'Нажмите REC для записи. Второе нажатие завершит её.',
  hold: 'Удерживайте REC во время записи. Отпустите, чтобы закончить.',
};

const LANG_HINT: Record<RecognitionLang, string> = {
  ru: 'Говорите по-русски.',
  en: 'Говорите по-английски.',
  auto: 'Язык определяется автоматически.',
};

/** Цвета миниатюр: показывают обе темы сразу, поэтому не зависят от текущей */
type PreviewPalette = {
  bg: string;
  text: string;
  hair: string;
  strip: string;
  blue: string;
  red: string;
  button: string;
  /** Голубой, розовый, зелёный */
  rows: { fill: string; mark: string }[];
};

const PREVIEW: Record<'light' | 'dark', PreviewPalette> = {
  light: {
    bg: '#fffefa',
    text: '#1c1c1a',
    hair: '#e2e1da',
    strip: '#e7e7e0',
    blue: '#2f6fed',
    red: '#d63b36',
    button: '#e7e7e0',
    rows: [
      { fill: '#d3e3ff', mark: '#3b7de0' },
      { fill: '#fcdbe6', mark: '#dc5585' },
      { fill: '#cdeedb', mark: '#3f9e57' },
    ],
  },
  dark: {
    bg: '#272828',
    text: '#f2f1ec',
    hair: '#3c3e3e',
    strip: '#3a3c3c',
    blue: '#5b9cf5',
    red: '#ff6b62',
    button: '#2c2e2e',
    rows: [
      { fill: '#223552', mark: '#5b9cf5' },
      { fill: '#482935', mark: '#ee7ba3' },
      { fill: '#1d4030', mark: '#62bf79' },
    ],
  },
};

/** Дела на миниатюре по дням недели; color — номер цвета в palette.rows */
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

function labelOf<T>(options: Option<T & string>[], key: T): string {
  return options.find((o) => o.key === key)?.label ?? '';
}

/** «ЖДУТ 3 · ОТКЛОНЕНО 1»: только числа, без содержимого записей */
function syncMeta(s?: SyncStatus): string | undefined {
  if (!s) return undefined;
  const parts: string[] = [];
  if (s.pending) parts.push(`Ждут ${s.pending}`);
  if (s.rejected) parts.push(`Отклонено ${s.rejected}`);
  return parts.length ? parts.join(' · ') : 'Очередь пуста';
}

function Hint({ children }: { children: string }) {
  const styles = useStyles();
  const { c } = useTheme();
  return <Text style={[styles.hint, { color: c.muted }]}>{children}</Text>;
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
        <Rect x={91} y={7} width={11} height={9} fill={palette.blue} />
        <Rect x={9} y={20} width={94} height={7} fill={palette.strip} />
        <Rect x={38} y={20} width={23} height={7} fill={palette.text} />
        {THUMB_EVENTS.map((_, i) => (
          <Rect key={`day-${i}`} x={10 + i * 14} y={32} width={6} height={3} fill={i === 2 ? '#e35a48' : palette.text} />
        ))}
        {THUMB_EVENTS.map((_, i) =>
          i > 0 ? <Rect key={`line-${i}`} x={6 + i * 14} y={39} width={0.7} height={25} fill={palette.hair} /> : null,
        )}
        <Rect x={6} y={38} width={98} height={0.8} fill={palette.hair} />
        {THUMB_EVENTS.map(({ y, h, color }, i) => (
          <Rect key={`event-${i}`} x={8 + i * 14} y={y} width={10} height={h} fill={palette.rows[color].fill} />
        ))}
        {THUMB_EVENTS.map(({ y, h, color }, i) => (
          <Rect key={`mark-${i}`} x={8 + i * 14} y={y} width={1.6} height={h} fill={palette.rows[color].mark} />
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
                  <View style={[styles.thumbOutline, { borderColor: c.text }]} />
                  <View style={[styles.thumbCheck, { backgroundColor: c.success }]}>
                    <Svg width={13} height={13} viewBox="0 0 13 13" fill="none">
                      <Path d="M2.5 6.8 5.3 9.5 10.5 3.8" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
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
    <View style={[styles.panel, { backgroundColor: palette.bg, borderColor: palette.hair }]}>
      <Text style={[styles.exampleTitle, { color: palette.text }]}>Воскресенье, 20 декабря</Text>
      {EXAMPLE_ITEMS.map(({ label, time }, i) => (
        <View key={label} style={[styles.exampleRow, { backgroundColor: palette.rows[i].fill, borderLeftColor: palette.rows[i].mark }]}>
          <Text style={[styles.exampleText, { color: palette.text }]}>{label}</Text>
          <Text style={[styles.exampleTime, { color: palette.text }]}>{time}</Text>
        </View>
      ))}
    </View>
  );
}

type RecState = 'idle' | 'recording' | 'done';

const REC_CAPTION: Record<RecState, string> = {
  idle: 'Проба кнопки без микрофона и расхода команд.',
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
    <View style={[styles.panel, styles.recPanel, { backgroundColor: palette.bg, borderColor: c.hair }]}>
      <View style={styles.wave}>
        {WAVE.map((height, i) => (
          <View
            key={i}
            style={[styles.waveBar, { height, backgroundColor: recording ? palette.red : i % 3 === 2 ? palette.blue : palette.text }]}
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
        style={[styles.recButton, { backgroundColor: palette.button }]}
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
      <View style={[styles.scaleExample, { paddingHorizontal: scaleSpace(12, scale), backgroundColor: c.bg, borderColor: c.hair }]}>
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
        <MenuSection first title="Оформление приложения">
          <ThemePicker value={theme} onChange={props.onChangeTheme} />
          <Hint>{THEME_HINT[theme]}</Hint>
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
      <AccountPage title="Масштаб интерфейса" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuSection first title="Размер">
          <OptionGrid options={SCALE_OPTIONS} value={String(uiScale)} onChange={changeScale} />
          <Hint>Меняет размер текста, элементов и отступов на этом устройстве. Обычный размер — 100%.</Hint>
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
        <MenuSection first title="Кнопка REC">
          <OptionGrid options={MIC_OPTIONS} value={micMode} onChange={props.onChangeMicMode} />
          <Hint>{MIC_HINT[micMode]}</Hint>
          <RecTrial key={micMode} mode={micMode} theme={theme} />
        </MenuSection>
        <MenuSection title="Язык распознавания">
          <OptionGrid options={LANG_OPTIONS} value={language} onChange={props.onChangeLanguage} />
          <Hint>{LANG_HINT[language]}</Hint>
        </MenuSection>
      </AccountPage>
    );
  }

  if (section === 'reminders') {
    if (isWeb) {
      return (
        <AccountPage title="Напоминания" insets={insets} onBack={onBack}>
          <Hint>Напоминания о делах приходят в приложении «Кстати» на iOS и Android. Настроить их можно там же.</Hint>
        </AccountPage>
      );
    }
    return (
      <AccountPage title="Напоминания" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuCard>
          <MenuSwitch label="Напоминать о делах" value={remindersOn} onChange={props.onToggleReminders} />
          {remindersOn ? (
            <>
              <MenuRow label="Дела со временем" meta={sentence(props.timedReminders)} onPress={props.onEditTimedReminders} />
              <MenuRow label="Дела на весь день" meta={sentence(props.allDayReminders)} onPress={props.onEditAllDayReminders} />
            </>
          ) : null}
        </MenuCard>
      </AccountPage>
    );
  }

  if (section === 'about') {
    return (
      <AccountPage title="О приложении" insets={insets} onBack={onBack}>
        <AboutHeader version={version} />
        <MenuSection title="Соединение">
          <MenuRow first icon="wifi" label="Сервер" value={props.serverOnline ? 'На связи' : 'Нет связи'} />
          {Platform.OS === 'android' ? <MenuRow icon="lock" label="VPN" value={props.vpnOn ? 'Включён' : 'Выключен'} /> : null}
          {onOpenSync ? <MenuRow label="Синхронизация" meta={syncMeta(props.syncStatus)} onPress={onOpenSync} /> : null}
        </MenuSection>
        {showAboutLinks ? (
          <MenuSection title="Информация">
            <MenuRow first icon="feedback" label="Написать в поддержку" meta={SUPPORT_EMAIL} onPress={props.onContactSupport} />
            <MenuRow
              icon="note"
              label="Политика конфиденциальности"
              meta={PRIVACY_URL.replace(/^https?:\/\//, '')}
              onPress={props.onOpenPrivacy}
            />
          </MenuSection>
        ) : null}
      </AccountPage>
    );
  }

  const remindersValue = isWeb ? 'В приложении' : remindersOn ? 'Включены' : 'Выключены';

  return (
    <AccountPage settingsMenu title="Настройки" insets={insets} onBack={onBack} status={props.status} onSync={props.onSync}>
      <MenuCard>
        <QuotaCard quota={props.quota} onPress={props.onUsage} history />
      </MenuCard>

      <MenuSection title="Приложение">
        <MenuRow
          first
          icon="theme"
          label="Тема"
          value={labelOf(THEME_OPTIONS, theme)}
          onPress={onSection ? () => onSection('theme') : undefined}
        />
        <MenuRow
          icon="note"
          label="Масштаб интерфейса"
          value={`${uiScale}%`}
          onPress={onSection ? () => onSection('scale') : undefined}
        />
        <MenuRow
          icon="mic"
          label="Голосовой ввод"
          value={`${labelOf(MIC_OPTIONS, micMode)} · ${LANG_SHORT[language]}`}
          onPress={onSection ? () => onSection('voice') : undefined}
        />
        <MenuRow icon="bell" label="Напоминания" value={remindersValue} onPress={onSection ? () => onSection('reminders') : undefined} />
        {Platform.OS === 'android' && props.onOpenWidget ? <MenuRow icon="widget" label="Виджет" onPress={props.onOpenWidget} /> : null}
      </MenuSection>

      {onOpenPhoneCalendars || onOpenNoteImport || onOpenTrash ? (
        <MenuSection title="Мои данные">
          {onOpenPhoneCalendars ? <MenuRow first icon="calendar" label="Календари телефона" onPress={onOpenPhoneCalendars} /> : null}
          {onOpenNoteImport ? <MenuRow first={!onOpenPhoneCalendars} icon="inbox" label="Импорт заметок" onPress={onOpenNoteImport} /> : null}
          {onOpenTrash ? (
            <MenuRow
              first={!onOpenPhoneCalendars && !onOpenNoteImport}
              icon="trash"
              label="Недавно удалённые"
              value={props.trashCount === undefined ? undefined : String(props.trashCount)}
              onPress={onOpenTrash}
            />
          ) : null}
        </MenuSection>
      ) : null}

      <MenuSection title="Помощь">
        {onOpenFeedback ? <MenuRow first icon="feedback" label="Обратная связь" value={props.feedbackDraft ? 'Черновик' : undefined} onPress={onOpenFeedback} /> : null}
        {props.onToggleBugButton && <MenuSwitch icon="bug" label="Кнопка отзыва" value={!!props.bugButton} onChange={props.onToggleBugButton} />}
        <MenuRow
          first={!onOpenFeedback && !props.onToggleBugButton}
          icon="info"
          label="О приложении"
          value={version.split(' ')[0]}
          onPress={onSection ? () => onSection('about') : undefined}
        />
      </MenuSection>

      {onOpenSpend || onOpenPractice ? (
        <MenuSection title="Для тестирования">
          {onOpenSpend ? <MenuRow first icon="chart" label="Расходы на ИИ" onPress={onOpenSpend} /> : null}
          {onOpenPractice ? <MenuRow first={!onOpenSpend} icon="help" label="Обучение" onPress={onOpenPractice} /> : null}
        </MenuSection>
      ) : null}
    </AccountPage>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  hint: { marginTop: px(8), fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18, letterSpacing: -0.09 },
  thumbs: { flexDirection: 'row', gap: px(9) },
  /** minWidth 0: на ширине 320 подпись сжимается, а не распирает колонку */
  thumbOption: { flex: 1, minWidth: 0 },
  thumbFrame: { alignSelf: 'stretch', height: px(67) },
  thumbFrameNarrow: { height: px(57) },
  thumb: { flex: 1, borderWidth: 1, borderRadius: 7, overflow: 'hidden', flexDirection: 'row' },
  /** Обводка снаружи: 2 толщина + 1 отступ, размер миниатюры не меняется */
  thumbOutline: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderWidth: 2, borderRadius: 10 },
  thumbCheck: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 17,
    height: 17,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbPane: { flex: 1, overflow: 'hidden' },
  thumbLabel: { marginTop: px(7), maxWidth: '100%', textAlign: 'left', fontFamily: fonts.sans500, fontSize: 13 },
  thumbLabelNarrow: { fontSize: 12 },
  panel: { padding: px(12), borderWidth: 1, borderRadius: 8 },
  exampleTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 20 },
  exampleRow: {
    marginTop: px(13),
    paddingVertical: px(9),
    paddingHorizontal: px(8),
    borderLeftWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(8),
  },
  exampleText: { flex: 1, minWidth: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  exampleTime: { fontFamily: fonts.mono500, fontSize: 11 },
  recPanel: { marginTop: px(12) },
  wave: {
    height: px(40),
    marginTop: px(8),
    marginBottom: px(16),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(3),
  },
  waveBar: { flex: 1, maxWidth: px(6), borderRadius: 1 },
  recCaption: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  recButton: {
    marginTop: px(12),
    minHeight: hit(45),
    paddingHorizontal: px(12),
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: px(8),
  },
  /** userSelect: при удержании в браузере текст кнопки не выделяется */
  recButtonText: { fontFamily: fonts.sans600, fontSize: 14, userSelect: 'none' },
  recButtonTextNarrow: { fontSize: 13 },
  aboutHeader: { alignItems: 'center', paddingTop: px(20), paddingBottom: px(6) },
  aboutName: { textAlign: 'center', fontFamily: fonts.sans600, fontSize: 24, lineHeight: 31 },
  aboutVersion: { textAlign: 'center', fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
  scaleExample: { borderWidth: 1, borderRadius: 14 },
  scaleDivider: { borderTopWidth: 1 },
  /** Базовые размеры: масштаб применяет Text */
  scaleTitle: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20 },
  scaleText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
}));
