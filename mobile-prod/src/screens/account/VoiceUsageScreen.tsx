import { createDensityStyles } from '@/ui/density';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, useTheme } from '@/ui';
import { AccountPage, Mark } from './components/AccountMenu';
import { OptionGrid } from './components/OptionGrid';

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

const BLUE = '#4075e8';
const BAR = '#7d9fde';
const AMBER = '#d18a1b';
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
const textStyle = (fontSize: number, color: string, fontFamily: string = fonts.sans500) => ({ fontSize, color, fontFamily });

const thousands = (n: number) => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('ru-RU') : 'Нет данных';
const tokenWord = (n: number) => {
  const tens = n % 100;
  const ones = n % 10;
  if (tens > 10 && tens < 15) return 'токенов';
  return ones === 1 ? 'токен' : ones > 1 && ones < 5 ? 'токена' : 'токенов';
};

type Quota = NonNullable<UsageProps['quota']>;

function QuotaMeter({ quota, label = 'Использовано сегодня', large = false }: { quota: Quota | null; label?: string; large?: boolean }) {
  const s = useStyles();
  const { c, dark } = useTheme();
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const leftColor = left === 0 ? c.muted : left === 1 ? AMBER : c.accent;
  return (
    <>
      <View style={[s.between, s.quotaLabels]}>
        <Text style={[textStyle(13, c.muted), s.caption]}>{label}</Text>
        {quota && <Text style={[textStyle(13, c.muted), s.caption]}>Осталось</Text>}
      </View>
      <View style={s.quota}>
        <Text style={[textStyle(large ? 34 : 32, c.text, fonts.sans600), s.big, large && s.large]}>
          {quota ? quota.used : '—'}
          <Text style={[textStyle(18, c.muted), s.of]}>{quota ? ` из ${quota.limit}` : ' неизвестно'}</Text>
        </Text>
        {left !== null && <Text style={[textStyle(large ? 34 : 32, leftColor, fonts.sans600), s.big, large && s.large]}>{left}</Text>}
      </View>
      <View style={[s.track, { backgroundColor: dark ? '#4b514d' : '#e1e3df' }]}>
        {quota && quota.limit > 0 && (
          <View style={[s.fill, { backgroundColor: left === 0 ? c.muted : left === 1 ? AMBER : dark ? c.accent : BLUE, width: `${Math.min(100, Math.max(0, (quota.used / quota.limit) * 100))}%` }]} />
        )}
      </View>
    </>
  );
}

function SheetButton({ label, onPress, primary = false, waves = false }: { label: string; waves?: boolean; onPress: () => void; primary?: boolean }) {
  const s = useStyles();
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[s.action, { backgroundColor: primary ? c.text : dark ? '#2c2e2e' : '#e7e7e0' }]}
    >
      {waves && <Mark name="waves" color={c.text} size={17} strokeWidth={2.1} />}
      <Text style={textStyle(narrow ? 13 : 14, primary ? c.bg : c.text, fonts.sans600)}>{label}</Text>
    </Pressable>
  );
}

type SheetProps = { title: string; bottom: number; onClose: () => void; children: ReactNode };

function Sheet({ title, bottom, onClose, children }: SheetProps) {
  const s = useStyles();
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable accessible={false} focusable={false} onPress={onClose} style={[s.backdrop, { backgroundColor: dark ? '#00000099' : '#12141159' }]} />
        {/* key сбрасывает прокрутку при смене экрана внутри окна */}
        <ScrollView
          key={title}
          accessibilityViewIsModal
          style={[s.sheet, { backgroundColor: c.bg }]}
          contentContainerStyle={[s.sheetBody, narrow && s.sheetNarrow, { paddingBottom: 17 + bottom }]}
        >
          <View style={s.sheetHead}>
            <Text accessibilityRole="header" style={[s.flex, textStyle(21, c.text, fonts.sans600), s.sheetTitle]}>
              {title}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
              <Icon name="close" size={20} color={c.text} />
            </Pressable>
          </View>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

type ExampleStep = 'question' | 'parsed' | 'unclear';

function HelpSheet({ quota, bottom, onClose }: { quota: Quota | null; bottom: number; onClose: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  // Пример работает с копией лимита и не меняет реальные данные.
  const [example, setExample] = useState<{ step: ExampleStep; base: Quota } | null>(null);
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const note = [textStyle(14, c.muted), s.paragraph];

  if (example) {
    const { step, base } = example;
    const go = (next: ExampleStep) => setExample({ step: next, base });
    return (
      <Sheet title="Пример расхода" bottom={bottom} onClose={onClose}>
        <QuotaMeter label="Использовано в примере" quota={{ limit: base.limit, used: base.used + (step === 'question' ? 0 : 1) }} />
        <View style={[s.divider, { borderColor: c.hair }]} />
        <Text style={[textStyle(16, c.text, fonts.sans600), s.phrase]}>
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
        <View style={s.actions}>
          {step === 'question' && <SheetButton primary label="Разобрать пример" onPress={() => go('parsed')} />}
          {step === 'parsed' && <SheetButton primary label="Пример непонятной фразы" onPress={() => go('unclear')} />}
          {step !== 'question' && <SheetButton label="Сбросить пример" onPress={() => go('question')} />}
          <SheetButton label="Вернуться к лимиту" onPress={() => setExample(null)} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet title="Голосовые команды" bottom={bottom} onClose={onClose}>
      <View style={s.helpMeter}><QuotaMeter large quota={quota} /></View>
      <View style={[s.clock, s.helpClock, { borderColor: c.muted }]}>
        <View style={[s.clockHour, { backgroundColor: c.muted }]} />
        <View style={[s.clockMinute, { backgroundColor: c.muted }]} />
      </View>
      <Text style={[textStyle(13, c.muted), s.resetNote]}>Лимит обновится в 00:00 мск</Text>
      <View style={[s.divider, { borderColor: c.hair }]} />
      {helpItems.map(([lead, rest]) => (
        <Text key={lead} style={note}>
          <Text style={textStyle(14, c.text, fonts.sans600)}>{lead}</Text>
          {rest}
        </Text>
      ))}
      {left === null && <Text style={note}>Остаток на сегодня сейчас неизвестен.</Text>}
      {left === 0 && <Text style={note}>Лимит на сегодня исчерпан. Дела можно добавлять вручную.</Text>}
      <View style={s.actions}>
        {quota && left ? (
          <SheetButton waves label="Показать пример" onPress={() => setExample({ step: 'question', base: quota })} />
        ) : (
          <SheetButton primary label="Понятно" onPress={onClose} />
        )}
      </View>
    </Sheet>
  );
}

export function VoiceUsageScreen({ insets, onBack, quota, period, onPeriod, days, entries, loading, error, retry, onSpend }: UsageProps) {
  const s = useStyles();
  const { c, dark } = useTheme();
  const narrow = useWindowDimensions().width <= 365;
  const [sheet, setSheet] = useState<'help' | UsageEntry | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'charged' | 'free'>('all');
  const [expanded, setExpanded] = useState(false);

  const t = (fontSize: number, color: string = c.text, fontFamily: string = fonts.sans500) => ({ fontSize, color, fontFamily });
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
  const incomplete = days.some((d) => d.charged === null || d.missed === null);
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
      style={[s.arrow, { opacity: target ? 1 : 0.3 }]}
    >
      <Icon name={name} size={18} color={c.text} />
    </Pressable>
  );

  return (
    <AccountPage title="Голосовые команды" insets={insets} onBack={onBack}>
      {error && (
        <View style={[s.notice, { backgroundColor: c.alt }]}>
          <Text style={[t(13), s.flex]}>Не удалось обновить данные. Проверьте подключение к интернету.</Text>
          <Pressable accessibilityRole="button" disabled={loading} onPress={retry} style={s.link}>
            <Text style={t(13, loading ? c.muted : c.accent, fonts.sans600)}>Повторить</Text>
          </Pressable>
        </View>
      )}
      {loading && <ActivityIndicator color={c.accent} style={hasData ? s.loader : s.loaderBig} />}

      {((!loading && !error) || !!quota) && (
        <>
          <QuotaMeter quota={quota} />
          <View style={s.update}>
            <View style={[s.clock, { borderColor: c.muted }]}>
              <View style={[s.clockHour, { backgroundColor: c.muted }]} />
              <View style={[s.clockMinute, { backgroundColor: c.muted }]} />
            </View>
            <Text style={[t(13, c.muted), s.flex]}>Обновление в 00:00 мск</Text>
            <Pressable accessibilityRole="button" onPress={() => setSheet('help')} style={s.link}>
              <Text style={t(13, c.accent)}>Как считается</Text>
            </Pressable>
          </View>
        </>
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
          <View style={s.stats}>
            {stats.map((x, i) => (
              <View
                key={x.label}
                style={[s.flex, i === 2 && s.statLast]}
              >
                <View style={[i > 0 && [s.statNext, { borderColor: c.hair }], i > 0 && narrow && s.statNarrow, i === 2 && s.right]}>
                  <Text style={[t(narrow ? 22 : 24, c.text, fonts.sans600), { lineHeight: narrow ? 26.4 : 28.8, letterSpacing: -0.65 }]}>
                    {num(x.value)}
                  </Text>
                  <Text style={[t(narrow ? 11.5 : 12, c.muted), s.statLabel]}>{x.label}</Text>
                </View>
              </View>
            ))}
          </View>
          {incomplete && (
            <Text style={[t(12, c.muted), s.help]}>«—» означает, что данных за часть дней нет. Итог по неполным данным не считаем.</Text>
          )}

          <View style={[s.between, s.heading]}>
            <Text accessibilityRole="header" style={[t(narrow ? 16 : 17, c.text, fonts.sans600), s.headingText]}>
              Списано по дням
            </Text>
            {!!days.length && (
              <Text style={t(13, c.muted)}>
                {days[0]?.label} – {days.at(-1)?.label}
              </Text>
            )}
          </View>
          {days.length === 0 ? (
            <Text style={[t(13, c.muted), s.empty]}>Данных за период пока нет</Text>
          ) : (
            <>
              <View style={s.chart}>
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
                      {d.date === day?.date && <View style={[s.selected, { backgroundColor: c.accent }]} />}
                      {(week || d.date === day?.date) && (
                        <Text numberOfLines={1} allowFontScaling={false} style={[t(12, d.date === day?.date ? c.accent : c.muted, fonts.mono600), { backgroundColor: c.bg, lineHeight: 17 }, !week && { minWidth: 26, textAlign: 'center', alignSelf: i < 2 ? 'flex-start' : i >= days.length - 2 ? 'flex-end' : 'center' }]}>
                          {num(d.charged)}
                        </Text>
                      )}
                      {!!d.charged && (
                        <View
                          style={[s.bar, { width: week ? '58%' : '72%', backgroundColor: d.date === day?.date ? c.accent : dark ? '#6387bd' : BAR, height: `${(d.charged / max) * (79 / 98) * 100}%` }]}
                        />
                      )}
                    </View>
                    {(week || [0, 7, 14, 21].includes(i) || i === days.length - 1) && (
                      <Text
                        numberOfLines={1}
                        allowFontScaling={false}
                        style={[
                          t(week ? 12 : 11, d.date === day?.date ? c.text : c.muted),
                          s.tick,
                          !week && (i === 0 ? s.tickFirst : i === days.length - 1 ? s.tickLast : s.tickWide),
                        ]}
                      >
                        {week ? d.weekday : d.label}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
              <View style={[s.nav, { backgroundColor: c.alt }]}>
                {arrow('back', prev)}
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={day ? 'Показать весь период' : 'Показать сегодня'}
                  onPress={() => select(day ? null : (days[days.length - 1]?.date ?? null))}
                  style={s.center}
                >
                  <Text numberOfLines={1} style={t(14, c.text, fonts.sans600)}>
                    {day ? `${day.weekday}, ${day.label}` : 'Весь период'}
                  </Text>
                  <Text numberOfLines={1} style={t(12, c.muted)}>
                    {day ? `Списано ${num(day.charged)} · Не распознано ${num(day.missed)}` : 'Выберите день на графике'}
                  </Text>
                </Pressable>
                {arrow('forward', next)}
              </View>
            </>
          )}

          <View style={[s.between, s.heading, s.historyHead]}>
            <Text accessibilityRole="header" style={[t(narrow ? 16 : 17, c.text, fonts.sans600), s.headingText]}>
              История
            </Text>
            {day && (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => select(null)}>
                <Text style={t(13, c.accent)}>Все дни</Text>
              </Pressable>
            )}
          </View>
          <OptionGrid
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
          {shown.length === 0 && (
            <Text style={[t(13, c.muted), s.empty]}>
              {entries.length === 0 ? 'Команд пока нет' : 'В доступной истории нет подходящих команд'}
            </Text>
          )}
          {visible.map((e, i) => (
            <View key={e.key}>
              {visible[i - 1]?.date !== e.date && <Text style={[t(13, c.muted, fonts.sans600), s.caption, s.date]}>{e.label}</Text>}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Открыть подробности команды"
                onPress={() => setSheet(e)}
                style={[s.entry, { borderColor: c.hair }]}
              >
                <View style={s.flex}>
                  <Text numberOfLines={1} style={t(14)}>
                    {e.title}
                  </Text>
                  <Text style={[t(12, c.muted), s.entryTime]}>
                    {e.time} мск
                    {e.charged === false ? ' · Без списания' : ''}
                  </Text>
                </View>
                <View style={s.tokens}>
                  <Text style={t(14, c.text, fonts.sans600)}>{thousands(e.tokens)}</Text>
                  <Text style={t(12, c.muted)}>{tokenWord(e.tokens)}</Text>
                </View>
                <Icon name="forward" size={15} color={c.muted} />
              </Pressable>
            </View>
          ))}
          {shown.length > visible.length && (
            <Pressable accessibilityRole="button" onPress={() => setExpanded(true)} style={[s.link, s.more]}>
              <Text style={t(14, c.accent)}>Ещё записи · {shown.length - visible.length}</Text>
            </Pressable>
          )}
          <Text style={[t(12, c.muted), s.footnote]}>
            Время московское. Среднее учитывает все дни периода, в том числе без команд. В истории доступны только 30 последних записей.
          </Text>
        </>
      )}

      {sheet === 'help' && (
        <HelpSheet quota={quota} bottom={insets.bottom} onClose={() => setSheet(null)} />
      )}
      {entry && (
        <Sheet title={entry.title} bottom={insets.bottom} onClose={() => setSheet(null)}>
          <Text style={[t(14, c.muted), s.entryDate]}>
            {fullDate(entry.date, entry.label)} · {entry.time} мск
          </Text>
          <Text style={[t(16, c.text, fonts.sans600), s.status]}>
            {entry.charged === null ? 'Нет данных о списании' : entry.charged ? 'Списана 1 команда' : 'Без списания'}
          </Text>
          {!!entry.meta && <Text style={[t(14, c.muted), s.entryNote]}>{entry.meta}</Text>}
          {entryNotes.map((note) => (
            <Text key={note} style={[t(14, c.muted), s.entryNote]}>
              {note}
            </Text>
          ))}
          <View style={[s.rows, { borderColor: c.hair }]}>
            {entryRows.map(([label, value]) => (
              <View key={label} style={[s.between, s.row]}>
                <Text style={t(14, c.muted)}>{label}</Text>
                <Text style={t(14, c.text, fonts.sans600)}>{value}</Text>
              </View>
            ))}
          </View>
          <View style={[s.dayTotal, { backgroundColor: c.alt }]}>
            <Text style={[t(13), s.dayTotalText]}>{entryTotal}</Text>
          </View>
          <SheetButton primary label="К истории" onPress={() => setSheet(null)} />
        </Sheet>
      )}

      <Pressable accessibilityRole="link" onPress={onSpend} style={[s.between, s.spend]}>
        <Text style={t(14, c.accent, fonts.sans500)}>Расходы на ИИ</Text>
        <Icon name="forward" size={16} color={c.accent} />
      </Pressable>
    </AccountPage>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  between: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(8) },
  notice: { flexDirection: 'row', alignItems: 'center', gap: px(12), paddingHorizontal: px(12), borderRadius: 12, marginBottom: px(12) },
  link: { minHeight: hit(44), justifyContent: 'center' },
  loader: { marginBottom: px(12) },
  loaderBig: { marginVertical: px(48) },
  caption: { lineHeight: 17 },
  quotaLabels: { marginTop: px(5) },
  quota: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: px(8), marginTop: px(4), marginBottom: px(10) },
  big: { lineHeight: 34.56, letterSpacing: -1.15 },
  large: { lineHeight: 36.72 },
  of: { lineHeight: 18, letterSpacing: -0.5 },
  track: { height: px(9), borderRadius: px(5), overflow: 'hidden', marginBottom: px(8) },
  fill: { height: '100%', borderRadius: px(5) },
  update: { flexDirection: 'row', alignItems: 'center', gap: px(6), minHeight: hit(44), marginTop: px(2), marginBottom: px(13) },
  clock: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.2 },
  clockHour: { position: 'absolute', left: 5.2, top: 2.2, width: 1.2, height: 4.2 },
  clockMinute: { position: 'absolute', left: 5.2, top: 5.4, width: 3.6, height: 1.2 },
  help: { lineHeight: 18, marginBottom: px(12) },
  stats: { flexDirection: 'row', gap: px(6), marginTop: px(17), marginBottom: px(4) },
  statNext: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: px(12) },
  statNarrow: { paddingLeft: px(8) },
  statLast: { flex: 1.23 },
  right: { alignItems: 'flex-end' },
  statLabel: { lineHeight: 15, marginTop: px(3) },
  heading: { minHeight: px(40), alignContent: 'center', marginTop: px(16) },
  historyHead: { marginBottom: px(4) },
  headingText: { letterSpacing: -0.45 },
  chart: { flexDirection: 'row', height: px(124), marginTop: px(5) },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  line1: { top: px(19) },
  line2: { top: px(58) },
  line3: { top: px(98) },
  column: { height: px(98), justifyContent: 'flex-end', alignItems: 'center' },
  selected: { position: 'absolute', left: '5%', right: '5%', top: px(16), bottom: px(-2), borderRadius: 3, opacity: 0.1 },
  bar: { maxWidth: px(31), borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  tick: { position: 'absolute', top: px(103), left: 0, right: 0, textAlign: 'center' },
  tickWide: { left: px(-20), right: px(-20) },
  tickFirst: { right: px(-40), textAlign: 'left' },
  tickLast: { left: px(-40), textAlign: 'right' },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: px(47), borderRadius: 7, marginTop: px(8) },
  arrow: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, minWidth: 0, minHeight: hit(44), alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', paddingVertical: px(14) },
  date: { marginTop: px(18), marginBottom: px(5) },
  entry: { flexDirection: 'row', alignItems: 'center', gap: px(6), minHeight: px(56), paddingVertical: px(8), borderBottomWidth: StyleSheet.hairlineWidth },
  entryTime: { marginTop: px(3) },
  tokens: { alignItems: 'flex-end' },
  more: { alignItems: 'center' },
  footnote: { lineHeight: 17, marginTop: px(14) },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: { flexGrow: 0, flexShrink: 1, maxHeight: '94%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetBody: { paddingTop: px(18), paddingHorizontal: px(18) },
  sheetNarrow: { paddingHorizontal: px(13) },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: px(8), minHeight: px(32), marginBottom: px(8) },
  sheetTitle: { lineHeight: 24, letterSpacing: -0.55, paddingVertical: px(4) },
  close: { width: hit(44), height: hit(44), marginVertical: px(-6), marginRight: px(-8), alignItems: 'center', justifyContent: 'center' },
  actions: { marginTop: px(10) },
  action: { flexDirection: 'row', gap: px(8), minHeight: hit(45), marginTop: px(8), borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  helpMeter: { marginTop: px(14), marginBottom: px(4) },
  helpClock: { marginTop: px(12) },
  resetNote: { lineHeight: 18, marginBottom: px(6) },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, marginTop: px(12) },
  phrase: { lineHeight: 22, marginTop: px(12) },
  paragraph: { lineHeight: 19.88, marginTop: px(12), letterSpacing: -0.09 },
  entryDate: { lineHeight: 19.88, letterSpacing: -0.09 },
  entryNote: { lineHeight: 19.88, marginTop: px(12), letterSpacing: -0.09 },
  status: { lineHeight: 20, marginTop: px(13) },
  rows: { marginVertical: px(12), paddingVertical: px(5), borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { minHeight: px(30), paddingVertical: px(5) },
  dayTotal: { paddingVertical: px(10), paddingHorizontal: px(12), borderRadius: 6 },
  dayTotalText: { lineHeight: 18 },
  spend: { minHeight: hit(44), marginTop: px(8) },
}));
