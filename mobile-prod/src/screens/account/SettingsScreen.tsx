/**
 * Настройки приложения (C-Settings): корневой список и страницы «Тема», «Масштаб интерфейса», «Голосовой ввод»,
 * «Напоминания», «О приложении». Какая страница открыта, решает родитель (section / onSection).
 * На страницах с выбором он не применяется сразу: снизу ОТМЕНА / СОХРАНИТЬ (активна, когда что-то изменили).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Platform, Pressable, StyleSheet, View, useColorScheme } from 'react-native';
import { Text, ScaleProvider } from '@/ui/ScaledText';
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
  /** Кнопка-жучок поверх приложения (меняется сразу, без СОХРАНИТЬ) */
  bugButton?: boolean;
  onToggleBugButton?: (on: boolean) => void;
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
  light: 'Приложение всегда светлое, даже если на устройстве включена тёмная тема.',
  system: 'Тема меняется вместе с настройкой устройства.',
  dark: 'Приложение всегда тёмное, даже если на устройстве включена светлая тема.',
};

const MIC_HINT: Record<MicMode, string> = {
  tap: 'Нажмите кнопку, чтобы начать запись, и ещё раз, чтобы закончить.',
  hold: 'Удерживайте кнопку, пока говорите. Отпустите, чтобы закончить запись.',
};

/** Цвета миниатюр: показывают обе темы сразу, поэтому не зависят от текущей */
type PreviewPalette = { bg: string; text: string; rows: string[] };

const PREVIEW: Record<'light' | 'dark', PreviewPalette> = {
  light: { bg: '#F4F3EF', text: '#1C1C1A', rows: ['#D5E6FC', '#D6EFDA', '#FCE4C4'] },
  dark: { bg: '#161615', text: '#F2F1EC', rows: ['#1F3552', '#1F3D27', '#4A3518'] },
};

const EXAMPLE_LABELS = ['Дело на сегодня', 'Дело со временем', 'Дело на весь день'];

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

function ThumbPane({ palette }: { palette: PreviewPalette }) {
  const styles = useStyles();
  return (
    <View style={[styles.thumbPane, { backgroundColor: palette.bg }]}>
      <View style={[styles.thumbTitle, { backgroundColor: palette.text }]} />
      {palette.rows.map((color) => (
        <View key={color} style={[styles.thumbRow, { backgroundColor: color }]} />
      ))}
    </View>
  );
}

type ThemePickerProps = { value: ThemePref; onChange?: (theme: ThemePref) => void };

/** Три миниатюры в ряд; системная — пополам светлая и тёмная */
const ThemePicker = memo(function ThemePicker({ value, onChange }: ThemePickerProps) {
  const styles = useStyles();
  const { c } = useTheme();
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
            <View style={[styles.thumb, { borderColor: selected ? c.accent : c.hair }]}>
              {key !== 'dark' ? <ThumbPane palette={PREVIEW.light} /> : null}
              {key !== 'light' ? <ThumbPane palette={PREVIEW.dark} /> : null}
            </View>
            <Text numberOfLines={1} style={[styles.thumbLabel, { color: c.text }]}>
              {label}
            </Text>
            <View style={[styles.radio, { borderColor: selected ? c.accent : c.muted }, selected && { backgroundColor: c.accent }]}>
              {selected ? <View style={[styles.radioDot, { backgroundColor: c.bg }]} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

/** Цветные строки дел в выбранной теме, ещё до сохранения */
function ThemeExample({ theme }: { theme: ThemePref }) {
  const styles = useStyles();
  const { c } = useTheme();
  const scheme = useColorScheme();
  const dark = theme === 'dark' || (theme === 'system' && scheme === 'dark');
  const palette = dark ? PREVIEW.dark : PREVIEW.light;
  return (
    <View style={[styles.example, { backgroundColor: palette.bg, borderColor: c.hair }]}>
      {EXAMPLE_LABELS.map((label, i) => (
        <View key={label} style={[styles.exampleRow, { backgroundColor: palette.rows[i] }]}>
          <Text style={[styles.exampleText, { color: palette.text }]}>{label}</Text>
        </View>
      ))}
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
    onToggleBugButton,
    onOpenSpend,
    onOpenPractice,
    onOpenSync,
  } = props;
  const isWeb = Platform.OS === 'web';
  const saveBar = <SaveBar canSave={canSave} bottomInset={insets.bottom} onCancel={props.onCancel} onSave={props.onSave} />;

  if (section === 'theme') {
    return (
      <AccountPage title="Тема" insets={insets} onBack={onBack} footer={saveBar}>
        <MenuSection title="Оформление">
          <ThemePicker value={theme} onChange={props.onChangeTheme} />
          <Hint>{THEME_HINT[theme]}</Hint>
        </MenuSection>
        <MenuSection title="Как выглядят дела">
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
        <MenuSection title="Размер">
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
        <MenuSection title="Способ записи">
          <OptionGrid options={MIC_OPTIONS} value={micMode} onChange={props.onChangeMicMode} />
          <Hint>{MIC_HINT[micMode]}</Hint>
        </MenuSection>
        <MenuSection title="Язык распознавания">
          <OptionGrid options={LANG_OPTIONS} value={language} onChange={props.onChangeLanguage} />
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
        <MenuCard>
          <MenuRow first label="Версия" value={version} />
        </MenuCard>
        <MenuSection title="Соединение">
          <MenuCard>
            <MenuRow first label="Сервер" value={props.serverOnline ? 'На связи' : 'Нет связи'} />
            {!isWeb && <MenuRow label="VPN" value={props.vpnOn ? 'Включён' : 'Выключен'} />}
            {onOpenSync ? <MenuRow label="Синхронизация" meta={syncMeta(props.syncStatus)} onPress={onOpenSync} /> : null}
          </MenuCard>
        </MenuSection>
        {showAboutLinks ? (
          <MenuSection title="Поддержка и документы">
            <MenuCard>
              <MenuRow first icon="mail" label="Написать в поддержку" onPress={props.onContactSupport} />
              <MenuRow icon="lock" label="Политика конфиденциальности" onPress={props.onOpenPrivacy} />
            </MenuCard>
          </MenuSection>
        ) : null}
      </AccountPage>
    );
  }

  const remindersValue = isWeb ? 'В приложении' : remindersOn ? 'Включены' : 'Выключены';

  return (
    <AccountPage title="Настройки" insets={insets} onBack={onBack} status={props.status} onSync={props.onSync}>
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
          {onOpenNoteImport ? <MenuRow first={!onOpenPhoneCalendars} icon="note" label="Импорт" onPress={onOpenNoteImport} /> : null}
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
        {onOpenFeedback ? <MenuRow first icon="feedback" label="Обратная связь" onPress={onOpenFeedback} /> : null}
        {onToggleBugButton ? <MenuSwitch icon="bug" label="Кнопка отзыва" value={!!props.bugButton} onChange={onToggleBugButton} /> : null}
        <MenuRow
          first={!onOpenFeedback && !onToggleBugButton}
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
  hint: { marginTop: px(10), fontFamily: fonts.sans500, fontSize: 13, lineHeight: 19 },
  thumbs: { flexDirection: 'row', gap: px(8) },
  /** minWidth 0: на ширине 320 подпись сжимается, а не распирает колонку */
  thumbOption: { flex: 1, minWidth: 0, alignItems: 'center', gap: px(8) },
  thumb: {
    alignSelf: 'stretch',
    height: 112,
    borderWidth: 2,
    borderRadius: 14,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  thumbPane: { flex: 1, paddingHorizontal: px(8), paddingTop: px(14), gap: px(7) },
  thumbTitle: { width: '60%', height: 6, borderRadius: 3, marginBottom: px(3) },
  thumbRow: { height: 14, borderRadius: 4 },
  thumbLabel: { maxWidth: '100%', fontFamily: fonts.sans600, fontSize: 13 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  example: { padding: px(12), gap: px(6), borderWidth: 1, borderRadius: 14 },
  exampleRow: { minHeight: hit(40), paddingHorizontal: px(12), paddingVertical: px(8), borderRadius: 8, justifyContent: 'center' },
  exampleText: { fontFamily: fonts.sans500, fontSize: 14 },
  scaleExample: { borderWidth: 1, borderRadius: 14 },
  scaleDivider: { borderTopWidth: 1 },
  /** Базовые размеры: масштаб применяет Text */
  scaleTitle: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 20 },
  scaleText: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 18 },
}));
