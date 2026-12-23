/**
 * C-Voice — разбор голосовой команды: цитата с оценкой, распознанные записи,
 * расход лимита и кнопки. VoiceResult — общий макет, VoiceCreateSheet — одна новая запись.
 */
import { memo, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { Icon, fonts, useTheme } from '@/ui';
import { VoicePanel } from './RecordingSheet';
import type { VoicePerson, VoiceRate } from './types';

export type VoiceRow = {
  key: string;
  title: string;
  meta: string;
  checked?: boolean;
  duplicate?: boolean;
  onEdit?: () => void;
  onToggle?: () => void;
  from?: string;
  to?: string;
};

type VoiceQuota = { used: number; left: number; limit: number };

export type VoiceResultProps = {
  title: string;
  phrase: string;
  rows: readonly VoiceRow[];
  /** «1 команда · 2 551 ток.» */
  note?: string;
  rate?: VoiceRate;
  quota?: VoiceQuota | null;
  bottomInset?: number;
  description?: string;
  onClose?: () => void;
  onRetry?: () => void;
  /** Разобрать ту же фразу ещё раз */
  onReparse?: () => void;
  /** Подробный расход команд */
  onUsage?: () => void;
  onConfirm?: () => void;
  confirmLabel: string;
  danger?: boolean;
  disabled?: boolean;
  children?: ReactNode;
};

/**
 * Распознанное поле: подпись слева («КОГДА») и значение.
 * tag — тип записи («ДЕЛО»), title — название, text — дата/группа/напоминание, people — кто участвует.
 */
export type RecognizedField =
  | { key: string; label: string; kind: 'tag' | 'title' | 'text'; value: string }
  | { key: string; label: string; kind: 'people'; people: readonly VoicePerson[] };

export type VoiceCreateSheetProps = {
  /** «00:04» */
  duration: string;
  /** Громкость записанных столбиков, 0–100 */
  levels: readonly number[];
  /** Идёт запись */
  recording: boolean;
  /** Расход команды в шапке: «1 840 ТОК · 0,37 ₽» */
  note?: string;
  /** Оценка разбора в шапке */
  rate?: VoiceRate;
  /** Дневной лимит голосовых команд */
  quota?: VoiceQuota | null;
  /** Записать команду заново */
  onRetry?: () => void;
  /** Разобрать ту же фразу ещё раз */
  onReparse?: () => void;
  /** Подробный расход команд */
  onUsage?: () => void;
  /** Распознанная фраза (без кавычек) */
  phrase: string;
  fields: readonly RecognizedField[];
  visible?: boolean;
  bottomInset?: number;
  onCancel?: () => void;
  onEdit?: () => void;
  onSave?: () => void;
  onClose?: () => void;
};

const BLUE = '#3c76e4';
const NARROW_WIDTH = 365;

type RateMark = 'up' | 'down';

/** Доступ к VoiceRate собран здесь: форма типа задаётся в ./types */
const rateValue = (rate: VoiceRate): RateMark | null => rate.value ?? null;
const sendRate = (rate: VoiceRate, mark: RateMark) => mark === 'up' ? rate.onUp() : rate.onDown();

const RATE_BUTTONS = [
  { mark: 'up', icon: 'thumbUp', label: 'Верный разбор' },
  { mark: 'down', icon: 'thumbDown', label: 'Неверный разбор' },
] as const;

function tokensWord(n: number): string {
  const tens = n % 100;
  const ones = n % 10;
  if (tens >= 11 && tens <= 14) return 'токенов';
  if (ones === 1) return 'токен';
  if (ones >= 2 && ones <= 4) return 'токена';
  return 'токенов';
}

/** «1 команда · 2 551 ток.» → подпись и число токенов; остальное показываем как есть */
function parseNote(note: string): { label: string; tokens: string } {
  const labels: string[] = [];
  let tokens = '';
  for (const raw of note.split('\n')[0]!.split('·')) {
    const part = raw.trim();
    const match = /^(\d[\d\s]*?)\s*ток\.?$/i.exec(part);
    if (match?.[1]) {
      tokens = `${match[1]} ${tokensWord(Number(match[1].replace(/\D/g, '')))}`;
    } else if (part) {
      labels.push(part);
    }
  }
  return { label: labels.join(' · '), tokens };
}

function Pencil({ color }: { color: string }) {
  return (
    <Svg width={17} height={17} viewBox='0 0 24 24' fill='none'>
      <Path
        d='M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19 4 20zM14.5 6l3.5 3.5'
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap='round'
        strokeLinejoin='round'
      />
    </Svg>
  );
}

function ResultRow({ row, first, narrow }: { row: VoiceRow; first: boolean; narrow: boolean }) {
  const { c } = useTheme();
  const off = row.onToggle ? !row.checked : row.checked === false;
  const content = (
    <>
      <View style={styles.rowBody}>
        <View style={[styles.bar, { backgroundColor: off ? c.hair : BLUE }]} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, narrow && styles.rowTitleNarrow, { color: off ? c.muted : c.text }]}>
            {row.title}
          </Text>
          {row.from || row.to ? (
            <Text style={[styles.move, narrow && styles.metaNarrow, { color: c.muted }]}>
              {row.from ?? ''}
              {row.from && row.to ? '  →  ' : ''}
              {row.to ? <Text style={{ fontFamily: fonts.sans600, color: off ? c.muted : c.accent }}>{row.to}</Text> : null}
            </Text>
          ) : null}
          {row.meta ? <Text style={[styles.meta, narrow && styles.metaNarrow, { color: c.muted }]}>{row.meta}</Text> : null}
        </View>
      </View>
      {row.onEdit ? (
        <View style={styles.pencil}>
          <Pencil color={c.muted} />
        </View>
      ) : null}
    </>
  );
  return (
    <View style={[styles.rowWrap, !first && { borderTopWidth: 1, borderTopColor: c.hair }]}>
      <View style={[styles.row, !first && { minHeight: 67 }]}>
        {row.onEdit ? (
          <Pressable
            style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
            onPress={row.onEdit}
            accessibilityRole='button'
            accessibilityLabel={`Изменить · ${row.title}`}
            accessibilityHint={[row.from, row.to, row.meta].filter(Boolean).join(', ') || undefined}
          >
            {content}
          </Pressable>
        ) : (
          <View style={styles.rowMain}>{content}</View>
        )}
        {row.onToggle ? (
          <Pressable
            style={styles.checkHit}
            onPress={row.onToggle}
            accessibilityRole='checkbox'
            accessibilityLabel={`${row.duplicate ? 'Добавить ещё раз' : 'Сохранить'} · ${row.title}`}
            accessibilityState={{ checked: !off }}
            aria-checked={!off}
          >
            <View
              style={[
                styles.check,
                { borderColor: off ? c.muted : c.text, backgroundColor: off ? 'transparent' : c.text },
              ]}
            >
              {off ? null : <Icon name='check' size={17} color={c.bg} />}
            </View>
          </Pressable>
        ) : null}
      </View>
      {row.duplicate ? (
        <Text style={[styles.duplicate, { color: c.accent }]}>
          Такое дело уже есть. Поставьте галочку, чтобы добавить ещё одно.
        </Text>
      ) : null}
    </View>
  );
}

function Usage({ note, quota, onOpen }: { note?: string; quota?: VoiceQuota | null; onOpen?: () => void }) {
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= NARROW_WIDTH;
  if (!note && !quota) return null;
  const parsed = note ? parseNote(note) : null;
  const exhausted = !!quota && quota.left <= 0;
  const percent = quota && quota.limit > 0 ? Math.min(100, Math.max(0, (quota.used / quota.limit) * 100)) : 0;
  return (
    <View style={[styles.usage, { borderTopColor: c.hair }]}>
      <View style={[styles.usageLine, narrow && { columnGap: 5 }]}>
        {parsed ? (
          <Text style={[styles.usageLabel, narrow && styles.usageNarrow, { color: c.text }]}>
            {parsed.label}
            {parsed.tokens ? (
              <Text style={[styles.usageTokens, narrow && styles.usageNarrow, { color: c.muted }]}>
                {parsed.label ? ' · ' : ''}
                {parsed.tokens}
              </Text>
            ) : null}
          </Text>
        ) : null}
        {onOpen ? (
          <Pressable style={styles.usageLink} onPress={onOpen} hitSlop={12} accessibilityRole='button' accessibilityLabel='Расход команд'>
            <Text style={[styles.usageLeft, narrow && styles.usageNarrow, { color: c.accent }]}>Расход</Text>
            <Icon name='chevronRight' size={14} color={c.accent} />
          </Pressable>
        ) : null}
      </View>
      {quota ? (
        <View
          style={[styles.track, { backgroundColor: dark ? '#4b514d' : c.alt }]}
          accessible
          accessibilityRole='progressbar'
          accessibilityLabel='Использовано голосовых команд'
          accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
        >
          <View style={[styles.fill, { width: `${percent}%` }, dark && { backgroundColor: c.accent }]} />
        </View>
      ) : null}
      {quota ? (
        <View style={styles.usageLine}>
          <Text style={[styles.usageTokens, narrow && styles.usageNarrow, { color: c.muted }]}>{`Использовано ${quota.used} из ${quota.limit}`}</Text>
          <Text style={[styles.usageLeft, narrow && styles.usageNarrow, { color: c.accent }]}>{exhausted ? 'Лимит исчерпан' : `Осталось ${quota.left}`}</Text>
        </View>
      ) : null}
      {exhausted ? (
        <Text style={[styles.limitHint, { color: c.muted }]}>Лимит обновится в 00:00 по Москве.</Text>
      ) : null}
    </View>
  );
}

/** Общий макет разбора голосовой команды */
export function VoiceResult({
  title,
  phrase,
  rows,
  note,
  rate,
  quota,
  bottomInset,
  description,
  onClose,
  onRetry,
  onReparse,
  onUsage,
  onConfirm,
  confirmLabel,
  danger = false,
  disabled = false,
  children,
}: VoiceResultProps) {
  const { c, dark } = useTheme();
  const { width } = useWindowDimensions();
  const narrow = width <= NARROW_WIDTH;
  const mark = rate ? rateValue(rate) : null;
  const retryDisabled = !!quota && quota.left <= 0;
  const buttonHeight = narrow ? 44 : 47;
  return (
    <VoicePanel title={title} onClose={onClose} bottomInset={bottomInset}>
      <View style={[styles.quote, narrow && { paddingHorizontal: 11 }, { backgroundColor: c.panel, borderColor: c.hair }]}>
        <View style={styles.quoteHead}>
          <Text style={[styles.quoteLabel, narrow && styles.metaNarrow, { color: c.muted }]} accessibilityLiveRegion='polite'>
            {mark ? 'Оценка принята' : 'Голосовая команда'}
          </Text>
          {rate ? (
            <View style={styles.rates}>
              {RATE_BUTTONS.map((b) => {
                const selected = mark === b.mark;
                return (
                  <Pressable
                    key={b.mark}
                    style={[styles.rate, selected && { backgroundColor: c.alt }]}
                    onPress={() => sendRate(rate, b.mark)}
                    accessibilityRole='button'
                    accessibilityLabel={b.label}
                    accessibilityState={{ selected }}
                  >
                    <Icon name={b.icon} size={18} color={selected ? c.accent : c.muted} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
        <Text style={[styles.phrase, narrow && styles.phraseNarrow, { color: c.text }]}>{`«${phrase}»`}</Text>
        {onReparse ? (
          <Pressable style={({ pressed }) => [styles.reparse, (pressed || retryDisabled) && styles.pressed]} onPress={onReparse} disabled={retryDisabled}
            accessibilityRole='button' accessibilityLabel='Разобрать заново' accessibilityState={{ disabled: retryDisabled }}>
            <Icon name='refresh' size={16} color={c.accent} />
            <Text style={[styles.reparseText, { color: c.accent }]}>Разобрать заново</Text>
          </Pressable>
        ) : null}
      </View>

      {rows.length > 0 ? (
        <View style={[styles.rows, rows[rows.length - 1]?.duplicate && { marginBottom: 0 }]}>
          {rows.map((row, i) => (
            <ResultRow key={row.key} row={row} first={i === 0} narrow={narrow} />
          ))}
        </View>
      ) : null}

      {description ? <Text style={[styles.description, !rows.length && { marginTop: 11 }, { color: c.muted }]}>{description}</Text> : null}
      {children}

      <Usage note={note} quota={quota} onOpen={onUsage} />

      <View style={styles.actions}>
        {onRetry ? (
          <Pressable
            style={({ pressed }) => [
              styles.retry,
              { height: 47, backgroundColor: dark ? '#512f29' : '#fbe4db' },
              pressed && styles.pressed,
              retryDisabled && styles.disabled,
            ]}
            onPress={onRetry}
            disabled={retryDisabled}
            accessibilityRole='button'
            accessibilityLabel='Записать заново'
            accessibilityState={{ disabled: retryDisabled }}
            aria-disabled={retryDisabled}
          >
            <Icon name='mic' size={22} color={dark ? '#ffb7a7' : '#aa3623'} />
          </Pressable>
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.confirm,
            { minHeight: buttonHeight, backgroundColor: danger ? (dark ? '#ff9384' : '#b32c22') : c.text },
            pressed && styles.pressed,
            disabled && styles.disabled,
          ]}
          onPress={onConfirm}
          disabled={disabled}
          accessibilityRole='button'
          accessibilityLabel={confirmLabel}
          accessibilityState={{ disabled }}
          aria-disabled={disabled}
        >
          <Text style={[styles.confirmText, narrow && styles.confirmTextNarrow, { color: c.bg }]}>
            {confirmLabel}
          </Text>
        </Pressable>
      </View>
    </VoicePanel>
  );
}

const TITLES: Readonly<Record<string, string>> = {
  смотреть: 'Новый фильм',
  хочу: 'Новое желание',
  заметка: 'Новая заметка',
  тема: 'Новая тема',
};

function fieldText(field: RecognizedField): string {
  return field.kind === 'people' ? field.people.map((p) => p.name).join(', ') : field.value.trim();
}

export const VoiceCreateSheet = memo(function VoiceCreateSheet({
  note,
  rate,
  quota,
  phrase,
  fields,
  visible = true,
  bottomInset,
  onCancel,
  onEdit,
  onSave,
  onRetry,
  onReparse,
  onUsage,
  onClose,
}: VoiceCreateSheetProps) {
  if (!visible) return null;
  const typeField = fields.find((f) => f.kind === 'tag');
  const titleField = fields.find((f) => f.kind === 'title');
  const special = typeField ? TITLES[fieldText(typeField).toLowerCase()] : undefined;
  const meta = fields
    .filter((f) => f !== typeField && f !== titleField)
    .map(fieldText)
    .filter(Boolean)
    .join(' · ');
  const row: VoiceRow = {
    key: 'record',
    title: (titleField && fieldText(titleField)) || phrase,
    meta,
    ...(onEdit && { onEdit }),
  };
  return (
    <VoiceResult
      title={special ?? 'Новое дело'}
      phrase={phrase}
      rows={[row]}
      note={note}
      rate={rate}
      quota={quota}
      bottomInset={bottomInset}
      onClose={onClose ?? onCancel}
      onRetry={onRetry}
      onReparse={onReparse}
      onUsage={onUsage}
      onConfirm={special ? (onEdit ?? onSave) : onSave}
      confirmLabel={special ? 'Открыть редактор' : 'Сохранить'}
    />
  );
});

const styles = StyleSheet.create({
  quote: { marginTop: 6, marginHorizontal: -1, paddingTop: 2, paddingHorizontal: 14, paddingBottom: 13, borderWidth: 1, borderRadius: 9 },
  quoteHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quoteLabel: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  rates: { flexDirection: 'row', marginRight: -7 },
  rate: { width: 44, height: 44, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  phrase: { marginTop: 2, fontFamily: fonts.sans500, fontSize: 16, lineHeight: 22.4, letterSpacing: -0.2, ...(Platform.OS === 'web' && { textWrap: 'pretty' }) },
  phraseNarrow: { fontSize: 15, lineHeight: 21 },
  rows: { marginTop: 10, marginBottom: 11 },
  rowWrap: { marginRight: -7 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 68 },
  rowMain: { flex: 1, minHeight: 67, flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  bar: { width: 3, marginVertical: 1, borderRadius: 2 },
  rowText: { flex: 1, marginLeft: 9 },
  rowTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 20, letterSpacing: -0.3 },
  rowTitleNarrow: { fontSize: 15, lineHeight: 19 },
  metaNarrow: { fontSize: 12, lineHeight: 15.5 },
  meta: { marginTop: 5, fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  move: { marginTop: 5, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  pencil: { width: 17, marginLeft: 10, marginRight: 9, alignItems: 'center', justifyContent: 'center' },
  checkHit: { width: 44, height: 52, alignItems: 'center', justifyContent: 'center' },
  check: { width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  duplicate: {
    marginRight: 7,
    paddingBottom: 12,
    fontFamily: fonts.sans500,
    fontSize: 13,
    lineHeight: 18,
  },
  description: { marginBottom: 9, fontFamily: fonts.sans500, fontSize: 15, lineHeight: 21 },
  usage: { marginBottom: 14, borderTopWidth: 1, paddingTop: 12, paddingBottom: 4 },
  usageLine: { marginTop: 5, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 3 },
  usageLabel: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 12.5, lineHeight: 17 },
  usageTokens: { fontFamily: fonts.sans500, fontSize: 12.5, lineHeight: 17 },
  usageLink: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2 },
  reparse: { alignSelf: 'flex-start', minHeight: 44, marginBottom: -12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  reparseText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  usageLeft: { marginLeft: 'auto', fontFamily: fonts.sans600, fontSize: 12.5, lineHeight: 17 },
  usageNarrow: { fontSize: 11.5, lineHeight: 15.5 },
  track: { marginTop: 9, height: 4, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 3, backgroundColor: BLUE },
  limitHint: { marginTop: 7, fontFamily: fonts.sans400, fontSize: 12.5, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  retry: { width: 48, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  confirm: {
    flex: 1,
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontFamily: fonts.sans600, fontSize: 15, textAlign: 'center' },
  confirmTextNarrow: { fontSize: 14 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
