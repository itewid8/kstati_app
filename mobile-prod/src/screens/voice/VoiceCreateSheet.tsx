/**
 * C-Voice — разбор голосовой команды: цитата с оценкой, распознанные записи,
 * расход лимита и кнопки. VoiceResult — общий макет, VoiceCreateSheet — одна новая запись.
 */
import { memo, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { Icon, PushButton, SectionBox, fonts, pad2, size as S, type as T, useTheme } from '@/ui';
import { Meter } from '../account/components/AccountMenu';
import type { PersonColor } from '@/lib/types';
import { PersonStrip } from './components/PersonStrip';
import { VoicePanel } from './RecordingSheet';
import type { VoicePerson, VoiceRate } from './types';
import { radius, spacing, controlSize } from '@/ui/tokens';

export type VoiceRow = {
  key: string;
  title: string;
  meta: string;
  /** Цвета участников: полоса слева */
  colors?: readonly PersonColor[];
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
  /** Заголовок раздела с записями */
  rowsTitle?: string;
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

const NO_COLORS: readonly PersonColor[] = [];

function ResultRow({ row, first }: { row: VoiceRow; first: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const off = row.onToggle ? !row.checked : row.checked === false;
  const content = (
    <>
      <View style={s.rowText}>
        <Text style={[T.rowTitle, { color: off ? c.muted : c.text }]}>{row.title}</Text>
        {row.from || row.to ? (
          <Text style={[T.rowMeta, { color: c.muted }]}>
            {row.from ?? ''}
            {row.from && row.to ? ' → ' : ''}
            {row.to ? <Text style={[s.now, { color: off ? c.muted : c.text }]}>{row.to}</Text> : null}
          </Text>
        ) : null}
        {row.meta ? <Text style={[T.rowMeta, { color: c.muted }]}>{row.meta}</Text> : null}
      </View>
      {row.onEdit ? <Icon name="edit" size={16} color={c.text} /> : null}
    </>
  );
  return (
    <View style={!first && { borderTopWidth: S.hairline, borderTopColor: c.hair }}>
      <View style={s.row}>
        <PersonStrip colors={off ? NO_COLORS : (row.colors ?? NO_COLORS)} />
        {row.onEdit ? (
          <Pressable
            style={({ pressed }) => [s.rowMain, pressed && s.pressed]}
            onPress={row.onEdit}
            accessibilityRole='button'
            accessibilityLabel={`Изменить · ${row.title}`}
            accessibilityHint={[row.from, row.to, row.meta].filter(Boolean).join(', ') || undefined}
          >
            {content}
          </Pressable>
        ) : (
          <View style={s.rowMain}>{content}</View>
        )}
        {row.onToggle ? (
          <Pressable
            style={s.checkHit}
            onPress={row.onToggle}
            accessibilityRole='checkbox'
            accessibilityLabel={`${row.duplicate ? 'Добавить ещё раз' : 'Сохранить'} · ${row.title}`}
            accessibilityState={{ checked: !off }}
            aria-checked={!off}
          >
            <View style={[s.check, { borderColor: c.hairStrong, backgroundColor: off ? 'transparent' : c.text }]}>
              {off ? null : <Icon name='check' size={13} color={c.bg} strokeWidth={3} />}
            </View>
          </Pressable>
        ) : null}
      </View>
      {row.duplicate ? <Text style={[T.rowMeta, s.duplicate, { color: c.red }]}>такое дело уже есть</Text> : null}
    </View>
  );
}

function Usage({ note, quota, onOpen }: { note?: string; quota?: VoiceQuota | null; onOpen?: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  if (!note && !quota) return null;
  const parsed = note ? parseNote(note) : null;
  const exhausted = !!quota && quota.left <= 0;
  const percent = quota && quota.limit > 0 ? Math.min(100, Math.max(0, (quota.used / quota.limit) * 100)) : 0;
  return (
    <View style={s.usage}>
      {quota ? (
        <>
          <View
            accessible
            accessibilityRole='progressbar'
            accessibilityLabel='Использовано голосовых команд'
            accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
          >
            <Meter used={quota.used} limit={quota.limit} />
          </View>
          <View style={s.usageLine}>
            <Text style={[T.caption, { color: c.muted }]}>{exhausted ? 'Лимит исчерпан · до 00:00 мск' : 'Команды сегодня'}</Text>
            <Text style={[T.caption, s.count, { color: exhausted ? c.red : c.text }]}>{`${quota.used} / ${quota.limit}`}</Text>
          </View>
        </>
      ) : null}
      {parsed || onOpen ? (
        <View style={s.usageLine}>
          <Text style={[T.rowMeta, s.grow, { color: c.muted }]}>{parsed ? [parsed.label, parsed.tokens].filter(Boolean).join(' · ') : ''}</Text>
          {onOpen ? (
            <Pressable style={s.usageLink} onPress={onOpen} hitSlop={14} accessibilityRole='button' accessibilityLabel='Расход команд'>
              <Text style={[T.small, { color: c.text }]}>Расход</Text>
              <Icon name='chevronRight' size={11} color={c.text} />
            </Pressable>
          ) : null}
        </View>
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
  rowsTitle = 'Дела',
  children,
}: VoiceResultProps) {
  const s = useStyles();
  const { c } = useTheme();
  const mark = rate ? rateValue(rate) : null;
  const retryDisabled = !!quota && quota.left <= 0;
  return (
    <VoicePanel title={title} onClose={onClose} bottomInset={bottomInset}>
      <View style={[s.box, { backgroundColor: c.panel, borderColor: c.border }]}>
        <View style={[s.quoteHead, { backgroundColor: c.text }]}>
          <Text style={[T.section, s.grow, { color: c.bg }]} accessibilityLiveRegion='polite'>
            {mark ? 'Оценка принята' : 'Вы сказали'}
          </Text>
          {rate ? (
            <View style={s.rates}>
              {RATE_BUTTONS.map((b) => {
                const selected = mark === b.mark;
                return (
                  <Pressable
                    key={b.mark}
                    style={[s.rate, selected && { backgroundColor: c.bg }]}
                    hitSlop={{ top: 12, bottom: 12 }}
                    onPress={() => sendRate(rate, b.mark)}
                    accessibilityRole='button'
                    accessibilityLabel={b.label}
                    accessibilityState={{ selected }}
                  >
                    <Icon name={b.icon} size={14} color={selected ? c.text : c.bg} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
        <Text style={[s.phrase, { color: c.text }]}>{phrase}</Text>
        {onReparse ? (
          <Pressable style={({ pressed }) => [s.reparse, { borderTopColor: c.hair }, (pressed || retryDisabled) && s.pressed]} onPress={onReparse} disabled={retryDisabled}
            accessibilityRole='button' accessibilityLabel='Разобрать заново' accessibilityState={{ disabled: retryDisabled }}>
            <Text style={[s.reparseText, { color: c.text }]}>Разобрать заново</Text>
            <Icon name='refresh' size={15} color={c.text} />
          </Pressable>
        ) : null}
      </View>

      {rows.length > 0 ? (
        <SectionBox title={rowsTitle} count={pad2(rows.length)} style={s.fit}>
          <View style={{ backgroundColor: c.panel }}>
            {rows.map((row, i) => (
              <ResultRow key={row.key} row={row} first={i === 0} />
            ))}
          </View>
        </SectionBox>
      ) : null}

      {description ? <Text style={[s.description, { color: c.text }]}>{description}</Text> : null}
      {children}

      <Usage note={note} quota={quota} onOpen={onUsage} />

      <View style={s.actions}>
        {onRetry ? (
          <Pressable
            style={({ pressed }) => [s.retry, { borderColor: c.border, backgroundColor: c.red }, pressed && s.pressed, retryDisabled && s.disabled]}
            onPress={onRetry}
            disabled={retryDisabled}
            accessibilityRole='button'
            accessibilityLabel='Записать заново'
            accessibilityState={{ disabled: retryDisabled }}
            aria-disabled={retryDisabled}
          >
            <Icon name='mic' size={22} color='#FFFFFF' />
          </Pressable>
        ) : null}
        <PushButton kind={danger ? 'danger' : 'primary'} label={confirmLabel} disabled={disabled} onPress={onConfirm} style={s.grow} />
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
      rowsTitle={special ? 'Запись' : 'Дело'}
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

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fit: { flexShrink: 0 },
  grow: { flex: 1, minWidth: 0 },
  box: { borderRadius: radius.control, borderWidth: S.border },
  quoteHead: { minHeight: px(S.sectionHeader), paddingLeft: px(spacing[8]), flexDirection: 'row', alignItems: 'center' },
  rates: { flexDirection: 'row', alignSelf: 'stretch' },
  rate: { width: hit(controlSize[40]), minHeight: px(S.sectionHeader), alignItems: 'center', justifyContent: 'center' },
  phrase: { paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[12]), fontFamily: fonts.sans500, fontSize: 16, lineHeight: 23, ...(Platform.OS === 'web' && { textWrap: 'pretty' }) },
  reparse: { minHeight: hit(S.row), borderTopWidth: S.hairline, paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  reparseText: { flex: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17 },
  row: { minHeight: hit(controlSize[52]), paddingLeft: px(spacing[14]), flexDirection: 'row', alignItems: 'stretch' },
  rowMain: { flex: 1, minWidth: 0, paddingVertical: px(spacing[8]), paddingRight: px(spacing[12]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[12]) },
  rowText: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  now: { fontFamily: fonts.mono600 },
  checkHit: { width: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
  check: { width: controlSize[20], height: controlSize[20], borderRadius: radius.mark, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  duplicate: { paddingLeft: px(spacing[14]), paddingBottom: px(spacing[8]) },
  description: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21 },
  usage: { gap: px(spacing[6]) },
  usageLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(spacing[8]) },
  count: { fontFamily: fonts.mono600 },
  usageLink: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[4]) },
  actions: { flexDirection: 'row', gap: px(spacing[8]) },
  retry: { width: controlSize[56], minHeight: hit(controlSize[46]), borderRadius: radius.control, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
}));
