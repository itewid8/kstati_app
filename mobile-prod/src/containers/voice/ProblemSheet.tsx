/**
 * Окно ошибки голосовой команды (макет voice-input): сказанная фраза, причина, остаток команд и действия.
 * Нет сети или закончились команды — только «Добавить вручную».
 * Под кнопками — фактический расход и оценка разбора, если они есть.
 */
import { memo } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { QUOTA_DETAIL, type ProblemCard, type ProblemSheetData } from '@/adapters/voice/problem';
import type { VoiceSheetHeader } from '@/screens/voice';
import { VoiceAction, VoiceMeter, VoicePanel } from '@/screens/voice/RecordingSheet';
import { fonts, useTheme } from '@/ui';
import { canRestoreReview } from '@/lib/voice';

type Props = {
  header: VoiceSheetHeader;
  data: ProblemSheetData;
  card: ProblemCard;
  quota?: { used: number; left: number; limit: number } | null;
  bottomInset?: number;
  onClose: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  /** «Добавить вручную» */
  onAdd: () => void;
};

const IS_WEB = Platform.OS === 'web';

function describe(card: ProblemCard, text: string): { title: string; body: string } {
  switch (card.problem) {
    case 'offline':
      return { title: 'Нет сети', body: 'Для голосового ввода нужен интернет. Запись можно добавить вручную.' };
    case 'micDenied':
      return {
        title: 'Микрофон недоступен',
        body: IS_WEB
          ? 'Разрешите доступ к микрофону в настройках сайта.'
          : 'Разрешите приложению доступ к микрофону в настройках телефона.',
      };
    case 'silence':
      return { title: 'Не слышно речи', body: 'Попробуйте сказать фразу ближе к микрофону. Команда не списана.' };
    case 'notUnderstood':
      return {
        title: 'Не понял фразу',
        body: 'Назовите дело и время. Например, «Завтра в девять забрать книгу». Команда не списана.',
      };
    case 'server':
      return { title: 'Не удалось разобрать', body: 'Можно записать заново или перенести текст в редактор.' };
    case 'notFound':
      return { title: 'Дело не найдено', body: 'Проверьте название и группу. Команда не списана.' };
    case 'unknownPerson':
      return { title: 'Участник не найден', body: text };
    default:
      return card.detail === QUOTA_DETAIL
        ? { title: 'Команды закончились', body: 'Лимит обновится в 00:00 по Москве. Запись можно добавить вручную.' }
        : { title: 'Голосовая команда', body: text };
  }
}

export const ProblemSheet = memo(function ProblemSheet({ header, data, card, quota, bottomInset, onClose, onRetry, onOpenSettings, onAdd }: Props) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();

  const { title, body } = describe(card, data.text);
  const note = header.note?.split('\n')[0]?.trim() ?? '';
  // Команда фактически списана — не утверждаем обратное
  const description = note.startsWith('1 команда') ? body.replace(/\s*Команда не списана\.?/g, '').trim() : body;

  const phrase = card.problem === 'silence' || card.problem === 'micDenied' ? '' : data.phrase.trim();
  const spent = card.problem === 'info' && card.detail === QUOTA_DETAIL;
  const manualOnly = card.problem === 'offline' || spent;
  const toSettings = card.problem === 'micDenied' && !IS_WEB;
  const rate = header.rate;

  return (
    <VoicePanel title={title} onClose={onClose} bottomInset={bottomInset}>
      {phrase ? <Text style={[styles.phrase, { color: c.text, fontSize: width <= 365 ? 15 : 16 }]}>{`«${phrase}»`}</Text> : null}
      {description ? <Text style={[styles.description, { color: c.muted }]}>{description}</Text> : null}
      <VoiceMeter quota={quota} top={24} />
      {canRestoreReview() ? <VoiceAction label="К результату" onPress={onClose} /> : null}
      {manualOnly ? (
        <VoiceAction label="Добавить вручную" onPress={onAdd} tone="primary" />
      ) : (
        <>
          {toSettings ? (
            <VoiceAction label="Открыть настройки" onPress={onOpenSettings} tone="primary" />
          ) : (
            <VoiceAction label="Записать снова" onPress={onRetry} tone="primary" />
          )}
          <VoiceAction label="Добавить вручную" onPress={onAdd} tone="subtle" />
        </>
      )}
      {note || rate ? (
        <View style={styles.footer}>
          <Text style={[styles.note, { color: c.muted }]}>{note || 'Оценка разбора'}</Text>
          {rate ? (
            <View style={styles.rates}>
              <RateButton label="Верно" hint="Разбор верный" selected={rate.value === 'up'} onPress={rate.onUp} />
              <RateButton label="Неверно" hint="Разбор неверный" selected={rate.value === 'down'} onPress={rate.onDown} />
            </View>
          ) : null}
        </View>
      ) : null}
    </VoicePanel>
  );
});

function RateButton({ label, hint, selected, onPress }: { label: string; hint: string; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} accessibilityState={{ selected }} onPress={onPress} style={styles.rate}>
      <Text
        style={[
          styles.rateText,
          selected ? styles.rateSelected : null,
          { color: selected ? c.text : c.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  phrase: { fontFamily: fonts.sans400, lineHeight: 22, letterSpacing: -0.2, marginTop: 2 },
  description: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21, marginTop: 9 },
  footer: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 4 },
  note: { flex: 1, fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  rates: { flexDirection: 'row', marginLeft: 8 },
  rate: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  rateText: { fontFamily: fonts.sans400, fontSize: 13, lineHeight: 18 },
  rateSelected: { fontFamily: fonts.sans500, textDecorationLine: 'underline' },
});
