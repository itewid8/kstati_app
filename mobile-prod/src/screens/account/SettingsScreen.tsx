/**
 * Настройки приложения (C-Settings): тема, режим кнопки REC, язык распознавания, напоминания,
 * лимит голосовых команд на сегодня, состояние соединения, «О приложении».
 * Выбор не применяется сразу: снизу ОТМЕНА / СОХРАНИТЬ (СОХРАНИТЬ активна, когда что-то изменили).
 * Презентационный экран: данные — пропсами, действия — колбэками.
 */
import { memo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MicMode, ThemePref } from '@/lib/types';
import { SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { AccountHeader } from './components/AccountHeader';
import { AccountRow } from './components/AccountRow';
import { OptionGrid, type Option } from './components/OptionGrid';
import { SaveBar } from './components/SaveBar';
import { Toggle } from './components/Toggle';
import { accountText, useAccountPalette } from './components/accountTheme';

export type RecognitionLang = 'ru' | 'en' | 'auto';

/** Очередь отправки по записям: сколько ждут и сколько сервер отклонил */
export type SyncStatus = { pending: number; rejected: number };

export type SettingsScreenProps = {
  theme: ThemePref;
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
  onChangeMicMode?: (mode: MicMode) => void;
  onChangeLanguage?: (lang: RecognitionLang) => void;
  onToggleReminders?: (on: boolean) => void;
  onEditTimedReminders?: () => void;
  onEditAllDayReminders?: () => void;
  onContactSupport?: () => void;
  onOpenPrivacy?: () => void;
  /** «Обучение»: карточки для проверки распознавания и разбора (тест) */
  onOpenPractice?: () => void;
  /** «Расходы на ИИ» (прототип, отладка) */
  onOpenSpend?: () => void;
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
  { key: 'system', label: 'Система' },
  { key: 'light', label: 'Светлая' },
  { key: 'dark', label: 'Тёмная' },
];

const MIC_OPTIONS: Option<MicMode>[] = [
  { key: 'tap', label: 'Нажать' },
  { key: 'hold', label: 'Удерживать' },
];

const LANG_OPTIONS: Option<RecognitionLang>[] = [
  { key: 'ru', label: 'Русский' },
  { key: 'en', label: 'Английский' },
  { key: 'auto', label: 'Авто' },
];

/** Сводка приходит заглавными: показываем обычным регистром */
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase('ru-RU') + s.slice(1).toLocaleLowerCase('ru-RU');

/** Расход голосовых команд за сегодня: сплошная шкала, одинаковая для любого лимита */
const VoiceMeter = memo(function VoiceMeter({ used, limit }: { used: number; limit: number }) {
  const { c } = useTheme();
  const left = Math.max(0, limit - used);
  const share = limit > 0 ? Math.min(1, Math.max(0, used / limit)) : 0;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Голосовые команды сегодня"
      accessibilityValue={{
        min: 0,
        max: limit,
        now: Math.min(used, limit),
        text: `Использовано ${used}, осталось ${left}, лимит ${limit}`,
      }}
      style={[styles.meter, { backgroundColor: c.panel }]}
    >
      <View style={styles.meterLine}>
        <Text style={[styles.meterText, { color: c.text }]}>{`Использовано ${used}`}</Text>
        <Text style={[styles.meterText, { color: left > 0 ? c.text : c.red }]}>{`Осталось ${left}`}</Text>
      </View>
      <View style={[styles.meterTrack, { backgroundColor: c.hair }]}>
        <View style={[styles.meterFill, { width: `${share * 100}%`, backgroundColor: left > 0 ? c.accent : c.red }]} />
      </View>
      <Text style={[styles.meterText, { color: c.muted }]}>{`Лимит на сегодня: ${limit}`}</Text>
    </View>
  );
});

/** «ЖДУТ 3 · ОТКЛОНЕНО 1»: только числа, без содержимого записей */
function syncMeta(s?: SyncStatus): string | undefined {
  if (!s) return undefined;
  const parts: string[] = [];
  if (s.pending) parts.push(`Ждут ${s.pending}`);
  if (s.rejected) parts.push(`Отклонено ${s.rejected}`);
  return parts.length ? parts.join(' · ') : 'Очередь пуста';
}

type StatusProps = { label: string; on: boolean; divider?: boolean };

/** Ячейка «СЕРВЕР» / «VPN ВЫКЛ»: зелёная точка — есть, пустое кольцо — нет */
const StatusCell = memo(function StatusCell({ label, on, divider }: StatusProps) {
  const { c } = useTheme();
  const pal = useAccountPalette();
  return (
    <View style={[styles.status, divider && { borderLeftWidth: S.hairline, borderLeftColor: c.hair }]}>
      <View
        style={[
          styles.statusDot,
          on ? { backgroundColor: pal.ok } : { borderWidth: 1, borderColor: c.muted },
        ]}
      />
      <Text numberOfLines={1} style={[styles.statusText, { color: on ? c.text : c.muted }]}>
        {label}
      </Text>
    </View>
  );
});

export const SettingsScreen = memo(function SettingsScreen(props: SettingsScreenProps) {
  const {
    theme,
    micMode,
    language,
    remindersOn,
    timedReminders,
    allDayReminders,
    voiceUsed,
    voiceLimit,
    serverOnline,
    vpnOn,
    version,
    insets = NO_INSETS,
    showAboutLinks = true,
    canSave = false,
    onBack,
    onChangeTheme,
    onChangeMicMode,
    onChangeLanguage,
    onToggleReminders,
    onEditTimedReminders,
    onEditAllDayReminders,
    onContactSupport,
    onOpenPrivacy,
    onOpenSpend,
    onOpenFeedback,
    onOpenWidget,
    onCancel,
    onSave,
  } = props;
  const { c } = useTheme();

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
        style={[styles.screen, { backgroundColor: c.bg }]}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + S.topBarTop }]}
        showsVerticalScrollIndicator={false}
      >
        <AccountHeader caption="Настройки" title="Приложение" onBack={onBack} />

        <View style={styles.sections}>
          <SectionBox title="Тема">
            <OptionGrid options={THEME_OPTIONS} value={theme} onChange={onChangeTheme} />
          </SectionBox>

          <SectionBox title="Кнопка записи">
            <OptionGrid options={MIC_OPTIONS} value={micMode} onChange={onChangeMicMode} />
          </SectionBox>

          <SectionBox title="Язык распознавания">
            <OptionGrid options={LANG_OPTIONS} value={language} onChange={onChangeLanguage} />
          </SectionBox>

          <SectionBox title="Напоминания">
            <View style={[styles.switchRow, { backgroundColor: c.panel }]}>
              <Text style={[accountText.rowLabel, { color: c.text }]}>Напоминать о делах</Text>
              <Toggle value={remindersOn} onChange={onToggleReminders} accessibilityLabel="Напоминать о делах" />
            </View>
            {remindersOn ? (
              <>
                <AccountRow label="Дела со временем" meta={sentence(timedReminders)} onPress={onEditTimedReminders} />
                <AccountRow label="Дела на весь день" meta={sentence(allDayReminders)} onPress={onEditAllDayReminders} />
              </>
            ) : null}
          </SectionBox>

          {props.onOpenTrash ? (
            <SectionBox title="Корзина">
              <AccountRow label="Недавно удалённые" value={props.trashCount ? String(props.trashCount) : undefined} smallValue onPress={props.onOpenTrash} />
            </SectionBox>
          ) : null}

          {props.onOpenPhoneCalendars ? (
            <SectionBox title="Перенос">
              <AccountRow label="Календари телефона" onPress={props.onOpenPhoneCalendars} />
              {props.onOpenNoteImport ? <AccountRow label="Заметки из других приложений" onPress={props.onOpenNoteImport} /> : null}
            </SectionBox>
          ) : null}

          {onOpenWidget ? (
            <SectionBox title="Виджет">
              <AccountRow label="Виджет на рабочем столе" onPress={onOpenWidget} />
            </SectionBox>
          ) : null}

          <SectionBox title="Голосовые команды сегодня">
            <VoiceMeter used={voiceUsed} limit={voiceLimit} />
            {onOpenSpend ? <AccountRow label="Расходы на ИИ" onPress={onOpenSpend} /> : null}
            {props.onOpenPractice ? <AccountRow label="Обучение" onPress={props.onOpenPractice} /> : null}
          </SectionBox>

          <SectionBox title="Соединение">
            <View style={[styles.statusGrid, { backgroundColor: c.panel }]}>
              <StatusCell label="Сервер" on={serverOnline} />
              <StatusCell label={vpnOn ? 'VPN вкл' : 'VPN выкл'} on={vpnOn} divider />
            </View>
            {props.onOpenSync ? <AccountRow label="Синхронизация" meta={syncMeta(props.syncStatus)} onPress={props.onOpenSync} /> : null}
          </SectionBox>

          <SectionBox title="О приложении">
            <AccountRow label="Версия" value={version} smallValue chevron={false} />
            {onOpenFeedback ? <AccountRow label="Ошибка или предложение" onPress={onOpenFeedback} /> : null}
            {props.onToggleBugButton ? (
              <View style={[styles.switchRow, { backgroundColor: c.panel }]}>
                <Text style={[accountText.rowLabel, { color: c.text }]}>Кнопка отзыва</Text>
                <Toggle value={!!props.bugButton} onChange={props.onToggleBugButton} accessibilityLabel="Кнопка отзыва" />
              </View>
            ) : null}
            {showAboutLinks ? <AccountRow label="Написать в поддержку" onPress={onContactSupport} /> : null}
            {showAboutLinks ? <AccountRow label="Политика конфиденциальности" onPress={onOpenPrivacy} /> : null}
          </SectionBox>
        </View>
      </ScrollView>
      <SaveBar canSave={canSave} bottomInset={insets.bottom} onCancel={onCancel} onSave={onSave} />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.side, paddingBottom: 24 },
  sections: { marginTop: 12, gap: 8 },
  switchRow: {
    minHeight: Math.max(S.row, 44),
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meter: { paddingHorizontal: 8, paddingVertical: 10, gap: 8 },
  meterLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
  meterText: { fontFamily: fonts.sans500, fontSize: 13, fontVariant: ['tabular-nums'] },
  meterTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  meterFill: { height: 8, borderRadius: 4 },
  statusGrid: { flexDirection: 'row' },
  /** Половина ширины, как колонка grid: у flex:1 рамка слева добавилась бы к базе и сдвинула ячейку */
  status: { width: '50%', minHeight: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13 },
});
