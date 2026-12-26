import { createDensityStyles } from '@/ui/density';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, ModalSheet, PushButton, SectionBox, pad2, size as S, type as T, useTheme } from '@/ui';
import { AccountPage, MenuCard, MenuRow, Meter } from './components/AccountMenu';
import { OptionGrid } from './components/OptionGrid';
import { controlSize, spacing, radius } from '@/ui/tokens';

export type UsageDay = { date: string; label: string; weekday: string; charged: number | null; missed: number | null };
export type UsageEntry = {
  key: string;
  date: string;
  label: string;
  time: string;
  title: string;
  tokens: number;
  charged: boolean | null;
  meta: string;
  calls: number;
  method: string;
};
export type UsageProps = {
  insets: { top: number; bottom: number };
  onBack: () => void;
  quota: { used: number; limit: number } | null;
  period: '7' | '30';
  onPeriod: (v: '7' | '30') => void;
  days: UsageDay[];
  entries: UsageEntry[];
  loading: boolean;
  error: boolean;
  retry: () => void;
  onSpend: () => void;
};

const FIRST_ENTRIES = 15;
// Жирное начало абзаца и его продолжение.
const helpItems = [
  ['Одна фраза — одна команда', ', даже если в ней несколько дел. Команда учитывается сразу после разбора, до сохранения.'],
  ['Повторный разбор', ' тратит ещё одну команду, если он удался.'],
  ['Ручной ввод', ' не тратит лимит. Если запись пустая, фраза непонятна или дело не найдено, команда тоже не списывается.'],
  ['Токены в истории', ' показывают объём работы модели. Их количество не влияет на дневной лимит команд.'],
];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

const fullDate = (date: string, fallback: string) => {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(date);
  const month = match ? MONTHS[Number(match[1]) - 1] : undefined;
  return match && month ? `${Number(match[2])} ${month}` : fallback;
};
const thousands = (n: number) => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('ru-RU') : 'Нет данных';
const tokenWord = (n: number) => {
  const tens = n % 100;
  const ones = n % 10;
  if (tens > 10 && tens < 15) return 'токенов';
  return ones === 1 ? 'токен' : ones > 1 && ones < 5 ? 'токена' : 'токенов';
};

type Quota = NonNullable<UsageProps['quota']>;

function QuotaMeter({ quota, label = 'Команды сегодня' }: { quota: Quota | null; label?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  return (
    <View style={[s.meter, { backgroundColor: c.panel }]}>
      <View style={s.between}>
        <Text style={[T.caption, { color: c.muted }]}>{label}</Text>
        <Text style={[T.rowValue, { color: c.text }]}>{quota ? `${quota.used} / ${quota.limit}` : 'неизвестно'}</Text>
      </View>
      {quota ? <Meter used={quota.used} limit={quota.limit} /> : null}
      {left !== null ? <Text style={[T.rowMeta, { color: c.muted }]}>{`осталось ${left} · обновление в 00:00 мск`}</Text> : null}
    </View>
  );
}

type ExampleStep = 'question' | 'parsed' | 'unclear';

function HelpSheet({ quota, bottom, onClose }: { quota: Quota | null; bottom: number; onClose: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  // Пример работает с копией лимита и не меняет реальные данные.
  const [example, setExample] = useState<{ step: ExampleStep; base: Quota } | null>(null);
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const note = [s.note, { color: c.muted }];

  if (example) {
    const { step, base } = example;
    const go = (next: ExampleStep) => setExample({ step: next, base });
    return (
      <ModalSheet title="Пример расхода" bottom={bottom} onClose={onClose}>
        <QuotaMeter label="Использовано в примере" quota={{ limit: base.limit, used: base.used + (step === 'question' ? 0 : 1) }} />
        <Text style={[s.phrase, { color: c.text }]}>
          {step === 'unclear' ? '«А ещё это, ну…»' : '«Завтра забрать заказ и вечером позвонить маме»'}
        </Text>
        <Text accessibilityLiveRegion="polite" style={note}>
          {step === 'question'
            ? 'В этой фразе два дела. Сколько команд потратится?'
            : step === 'parsed'
              ? 'Два дела в одной фразе. Использована одна команда.'
              : 'Фразу не удалось понять. Команда не списана.'}
        </Text>
        <Text style={note}>Меняется только счётчик в примере. Микрофон выключен, дела не создаются.</Text>
        <>
          {step === 'question' && <PushButton kind="primary" label="Разобрать пример" onPress={() => go('parsed')} />}
          {step === 'parsed' && <PushButton kind="primary" label="Пример непонятной фразы" onPress={() => go('unclear')} />}
          {step !== 'question' && <PushButton label="Сбросить пример" onPress={() => go('question')} />}
          <PushButton label="Вернуться к лимиту" onPress={() => setExample(null)} />
        </>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet title="Голосовые команды" bottom={bottom} onClose={onClose}>
      <QuotaMeter quota={quota} />
      {helpItems.map(([lead, rest]) => (
        <Text key={lead} style={note}>
          <Text style={[s.strong, { color: c.text }]}>{lead}</Text>
          {rest}
        </Text>
      ))}
      {left === null && <Text style={note}>Остаток на сегодня сейчас неизвестен.</Text>}
      {left === 0 && <Text style={note}>Лимит на сегодня исчерпан. Дела можно добавлять вручную.</Text>}
      <>
        {quota && left ? (
          <PushButton label="Показать пример" onPress={() => setExample({ step: 'question', base: quota })} />
        ) : (
          <PushButton kind="primary" label="Понятно" onPress={onClose} />
        )}
      </>
    </ModalSheet>
  );
}

export function VoiceUsageScreen({ insets, onBack, quota, period, onPeriod, days, entries, loading, error, retry, onSpend }: UsageProps) {
  const s = useStyles();
  const { c } = useTheme();
  const [sheet, setSheet] = useState<'help' | UsageEntry | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'charged' | 'free'>('all');
  const [expanded, setExpanded] = useState(false);

  const num = (v: number | null) => (v === null ? '—' : String(Math.round(v * 10) / 10).replace('.', ','));
  // Неполные данные не суммируем: null — это «неизвестно», а не 0.
  const sum = (k: 'charged' | 'missed') =>
    days.length > 0 && days.every((d) => d[k] !== null) ? days.reduce((n, d) => n + (d[k] ?? 0), 0) : null;

  const hasData = days.length > 0 || entries.length > 0;
  const total = sum('charged');
  const stats = [
    { label: 'Списано', value: total },
    { label: 'В день', value: total === null ? null : total / days.length },
    { label: 'Не распознано', value: sum('missed') },
  ];
  const max = Math.max(1, ...days.map((d) => d.charged ?? 0));
  const week = period === '7';

  const index = days.findIndex((d) => d.date === date);
  const day: UsageDay | undefined = days[index];
  const prev: UsageDay | undefined = days[index < 0 ? days.length - 2 : index - 1];
  const next: UsageDay | undefined = index < 0 ? undefined : days[index + 1];

  const shown = entries
    .filter((e) => (!day || e.date === day.date) && (filter === 'all' || e.charged === (filter === 'charged')))
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const visible = expanded ? shown : shown.slice(0, FIRST_ENTRIES);

  const select = (value: string | null) => {
    setDate(value);
    setFilter('all');
    setExpanded(false);
  };

  const entry = sheet === 'help' ? null : sheet;
  const entryCharged = days.find((d) => d.date === entry?.date)?.charged ?? null;
  // Лимит известен только для текущего дня — последнего в периоде.
  const entryTotal =
    entry && quota && entry.date === days.at(-1)?.date
      ? `Всего за этот день использовано ${quota.used} из ${quota.limit}.`
      : entryCharged === null
        ? 'Нет данных о списаниях за этот день.'
        : `Всего за этот день списано ${num(entryCharged)}.`;
  const entryRows = entry
    ? [
        ['Токены модели', thousands(entry.tokens)],
        ['Вызовы модели', String(entry.calls)],
        ['Способ разбора', entry.method],
      ]
    : [];
  const entryNotes = entry
    ? [
        entry.method === 'По правилам' && entry.calls === 0 && 'Команда разобрана по правилам приложения, без обращения к модели.',
        entry.calls > 1 && 'Модель вызывалась несколько раз. На число списанных команд это не влияет.',
        entry.charged === false && entry.tokens > 0 && 'Токены потрачены на попытку разбора, но команда из лимита не списана.',
      ].filter((x): x is string => !!x)
    : [];

  const arrow = (name: 'back' | 'forward', target: UsageDay | undefined) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name === 'back' ? 'Предыдущий день' : 'Следующий день'}
      accessibilityState={{ disabled: !target }}
      disabled={!target}
      onPress={() => target && select(target.date)}
      style={[s.arrow, { borderColor: c.border }, name === 'back' ? s.arrowLeft : s.arrowRight]}
    >
      <Icon name={name} size={16} color={target ? c.text : c.faint} />
    </Pressable>
  );

  return (
    <AccountPage title="Голосовые команды" caption="Профиль" insets={insets} onBack={onBack}>
      {error && (
        <View style={[s.notice, { backgroundColor: c.panel, borderColor: c.red }]}>
          <Text style={[T.rowTitle, s.flex, { color: c.text }]}>Не удалось обновить данные</Text>
          <PushButton small label="Повторить" disabled={loading} onPress={retry} />
        </View>
      )}
      {loading && <ActivityIndicator color={c.text} style={hasData ? s.loader : s.loaderBig} />}

      {((!loading && !error) || !!quota) && (
        <SectionBox title="Сегодня" style={s.fit}>
          <QuotaMeter quota={quota} />
          <MenuRow label="Как считается" onPress={() => setSheet('help')} />
        </SectionBox>
      )}
      {!loading && !error && (
        <>
          <OptionGrid
            options={[
              { key: '7', label: '7 дней' },
              { key: '30', label: '30 дней' },
            ]}
            value={period}
            onChange={(v) => {
              select(null);
              onPeriod(v as '7' | '30');
            }}
          />
          <View style={[s.stats, { borderColor: c.border, backgroundColor: c.panel }]}>
            {stats.map((x, i) => (
              <View key={x.label} style={[s.stat, i > 0 && [s.statNext, { borderColor: c.hair }]]}>
                <Text style={[s.statValue, { color: c.text }]}>{num(x.value)}</Text>
                <Text style={[T.section, { color: c.muted }]}>{x.label}</Text>
              </View>
            ))}
          </View>

          <SectionBox title="Списано по дням" count={days.length ? `${days[0]?.label} – ${days.at(-1)?.label}` : undefined} style={s.fit}>
          {days.length === 0 ? (
            <Text style={[T.rowMeta, s.empty, { color: c.muted, backgroundColor: c.panel }]}>данных нет</Text>
          ) : (
            <>
              <View style={[s.chart, { backgroundColor: c.panel }]}>
                {[s.line1, s.line2, s.line3].map((line, i) => (
                  <View key={i} style={[s.line, line, { backgroundColor: c.hair }]} />
                ))}
                {days.map((d, i) => (
                  <Pressable
                    key={d.date}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.label}, ${d.charged === null ? 'нет данных' : `списано ${d.charged}`}`}
                    accessibilityState={{ selected: d.date === day?.date }}
                    onPress={() => select(d.date === day?.date ? null : d.date)}
                    style={s.flex}
                  >
                    <View style={s.column}>
                      {(week || d.date === day?.date) && (
                        <Text numberOfLines={1} allowFontScaling={false} style={[T.rowValue, { fontSize: 11, lineHeight: 17, color: d.date === day?.date ? c.text : c.muted, backgroundColor: c.panel }, !week && { minWidth: controlSize[26], textAlign: 'center', alignSelf: i < 2 ? 'flex-start' : i >= days.length - 2 ? 'flex-end' : 'center' }]}>
                          {num(d.charged)}
                        </Text>
                      )}
                      {!!d.charged && (
                        <View
                          style={[s.bar, { width: week ? '58%' : '72%', backgroundColor: day && d.date !== day.date ? c.hairStrong : c.text, height: `${(d.charged / max) * (79 / 98) * 100}%` }]}
                        />
                      )}
                    </View>
                    {(week || [0, 7, 14, 21].includes(i) || i === days.length - 1) && (
                      <Text
                        numberOfLines={1}
                        allowFontScaling={false}
                        style={[
                          T.rowMeta,
                          { color: d.date === day?.date ? c.text : c.muted },
                          s.tick,
                          !week && (i === 0 ? s.tickFirst : i === days.length - 1 ? s.tickLast : s.tickWide),
                        ]}
                      >
                        {week ? d.weekday.toLocaleLowerCase('ru-RU') : d.label}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
              <View style={[s.nav, { backgroundColor: c.panel, borderColor: c.border }]}>
                {arrow('back', prev)}
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={day ? 'Показать весь период' : 'Показать сегодня'}
                  onPress={() => select(day ? null : (days[days.length - 1]?.date ?? null))}
                  style={s.center}
                >
                  <Text numberOfLines={1} style={[T.rowTitle, { color: c.text }]}>
                    {day ? `${day.weekday}, ${day.label}` : 'Весь период'}
                  </Text>
                  {day ? (
                    <Text numberOfLines={1} style={[T.rowMeta, { color: c.muted }]}>
                      {`списано ${num(day.charged)} · не распознано ${num(day.missed)}`}
                    </Text>
                  ) : null}
                </Pressable>
                {arrow('forward', next)}
              </View>
            </>
          )}
          </SectionBox>

          <SectionBox
            title="История"
            count={pad2(shown.length)}
            action={day ? { label: 'Все дни', onPress: () => select(null) } : undefined}
            style={s.fit}
          >
          <View style={{ backgroundColor: c.panel }}>
            <OptionGrid
              inset
              options={[
                { key: 'all', label: 'Все' },
                { key: 'charged', label: 'Списания' },
                { key: 'free', label: 'Без списания' },
              ]}
              value={filter}
              onChange={(v) => {
                setFilter(v as 'all' | 'charged' | 'free');
                setExpanded(false);
              }}
            />
          </View>
          {shown.length === 0 && (
            <Text style={[T.rowMeta, s.empty, { color: c.muted, backgroundColor: c.panel }]}>команд нет</Text>
          )}
          {visible.map((e, i) => (
            <View key={e.key}>
              {visible[i - 1]?.date !== e.date && (
                <View style={[s.date, { backgroundColor: c.bg, borderColor: c.hair }]}><Text style={[T.section, { color: c.muted }]}>{e.label}</Text></View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Открыть подробности команды"
                onPress={() => setSheet(e)}
                style={[s.entry, { borderColor: c.hair, backgroundColor: c.panel }]}
              >
                <View style={s.copy}>
                  <Text numberOfLines={1} style={[T.rowTitle, { color: c.text }]}>
                    {e.title}
                  </Text>
                  <Text style={[T.rowMeta, { color: c.muted }]}>
                    {e.time} мск
                    {e.charged === false ? ' · без списания' : ''}
                  </Text>
                </View>
                <View style={s.tokens}>
                  <Text style={[T.rowValue, { color: c.text }]}>{thousands(e.tokens)}</Text>
                  <Text style={[T.rowMeta, { color: c.muted }]}>{tokenWord(e.tokens)}</Text>
                </View>
                <Icon name="chevronRight" size={12} color={c.muted} strokeWidth={2.2} />
              </Pressable>
            </View>
          ))}
          {shown.length > visible.length && (
            <MenuRow label={`Ещё записи · ${shown.length - visible.length}`} onPress={() => setExpanded(true)} arrow={false} />
          )}
          </SectionBox>
        </>
      )}

      {sheet === 'help' && (
        <HelpSheet quota={quota} bottom={insets.bottom} onClose={() => setSheet(null)} />
      )}
      {entry && (
        <ModalSheet title={entry.title} bottom={insets.bottom} onClose={() => setSheet(null)}>
          <SectionBox title={`${fullDate(entry.date, entry.label)} · ${entry.time} мск`} style={s.fit}>
            <MenuRow label={entry.charged === null ? 'Нет данных о списании' : entry.charged ? 'Списана 1 команда' : 'Без списания'} />
            {entryRows.map(([label, value]) => <MenuRow key={label} label={label} value={value} />)}
          </SectionBox>
          {!!entry.meta && <Text style={[s.note, { color: c.muted }]}>{entry.meta}</Text>}
          {entryNotes.map((note) => (
            <Text key={note} style={[s.note, { color: c.muted }]}>
              {note}
            </Text>
          ))}
          <Text style={[s.note, { color: c.text }]}>{entryTotal}</Text>
          <PushButton kind="primary" label="К истории" onPress={() => setSheet(null)} />
        </ModalSheet>
      )}

      <MenuCard><MenuRow first label="Расходы на ИИ" onPress={onSpend} /></MenuCard>
    </AccountPage>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fit: { flexShrink: 0 },
  flex: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(spacing[8]) },
  notice: { borderRadius: radius.control, borderWidth: S.border, flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]), padding: px(spacing[10]) },
  loader: { marginBottom: px(spacing[4]) },
  loaderBig: { marginVertical: px(48) },
  meter: { gap: px(spacing[8]), paddingHorizontal: px(spacing[8]), paddingVertical: px(spacing[10]) },
  note: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  strong: { fontFamily: fonts.sans600 },
  phrase: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  stats: { flexDirection: 'row', borderRadius: radius.section, borderWidth: S.border },
  stat: { flex: 1, minWidth: 0, gap: px(spacing[4]), paddingVertical: px(spacing[10]), paddingHorizontal: px(spacing[8]) },
  statNext: { borderLeftWidth: S.hairline },
  statValue: { fontFamily: fonts.mono600, fontSize: 20, lineHeight: 24, letterSpacing: -0.6 },
  chart: { flexDirection: 'row', height: px(132), paddingTop: px(spacing[5]), paddingHorizontal: px(spacing[8]) },
  line: { position: 'absolute', left: 0, right: 0, height: S.hairline },
  line1: { top: px(24) },
  line2: { top: px(63) },
  line3: { top: px(103) },
  column: { height: px(98), justifyContent: 'flex-end', alignItems: 'center' },
  bar: { maxWidth: px(31) },
  tick: { position: 'absolute', top: px(105), left: 0, right: 0, textAlign: 'center' },
  tickWide: { left: px(-20), right: px(-20) },
  tickFirst: { right: px(-40), textAlign: 'left' },
  tickLast: { left: px(-40), textAlign: 'right' },
  nav: { flexDirection: 'row', alignItems: 'stretch', minHeight: hit(S.row), borderRadius: radius.section, borderTopWidth: S.border },
  arrow: { width: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
  arrowLeft: { borderRightWidth: S.border },
  arrowRight: { borderLeftWidth: S.border },
  center: { flex: 1, minWidth: 0, minHeight: hit(controlSize[44]), gap: px(spacing[2]), alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', paddingVertical: px(spacing[16]) },
  date: { minHeight: px(controlSize[24]), paddingHorizontal: px(spacing[8]), borderTopWidth: S.hairline, justifyContent: 'center' },
  entry: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]), minHeight: hit(S.row), paddingVertical: px(spacing[6]), paddingLeft: px(spacing[8]), paddingRight: px(spacing[10]), borderTopWidth: S.hairline },
  copy: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  tokens: { alignItems: 'flex-end', gap: px(spacing[2]) },
}));
