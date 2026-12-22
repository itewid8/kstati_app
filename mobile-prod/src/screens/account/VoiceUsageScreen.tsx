import { createDensityStyles } from '@/ui/density';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, useTheme } from '@/ui';
import { AccountPage } from './components/AccountMenu';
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
const helpItems = [
  ['Дневной лимит', 'Одна фраза расходует одну команду, даже если в ней несколько дел. Списание происходит после успешного разбора, до сохранения.'],
  ['Повторный разбор', 'Если вы повторно отправляете фразу на разбор, успешная попытка расходует ещё одну команду.'],
  ['Токены без списания', 'Токены показывают объём работы модели. Они могут быть потрачены, даже если команда не списана.'],
  ['Ручной ввод', 'Записи, которые вы добавляете вручную, лимит голосовых команд не тратят.'],
];

const thousands = (n: number) => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('ru-RU') : 'Нет данных';
const tokenWord = (n: number) => {
  const tens = n % 100;
  const ones = n % 10;
  if (tens > 10 && tens < 15) return 'токенов';
  return ones === 1 ? 'токен' : ones > 1 && ones < 5 ? 'токена' : 'токенов';
};

type SheetProps = { title: string; action: string; bottom: number; onClose: () => void; children: ReactNode };

function Sheet({ title, action, bottom, onClose, children }: SheetProps) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable accessible={false} focusable={false} onPress={onClose} style={s.backdrop} />
        <ScrollView accessibilityViewIsModal style={[s.sheet, { backgroundColor: c.bg }]} contentContainerStyle={s.sheetBody}>
          <View style={s.sheetHead}>
            <Text accessibilityRole="header" style={[s.flex, { fontSize: 21, color: c.text, fontFamily: fonts.sans600 }]}>
              {title}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
              <Text style={{ fontSize: 26, color: c.muted, fontFamily: fonts.sans400 }}>×</Text>
            </Pressable>
          </View>
          {children}
          <Pressable accessibilityRole="button" onPress={onClose} style={[s.action, { backgroundColor: c.text }]}>
            <Text style={{ fontSize: 14, color: c.bg, fontFamily: fonts.sans600 }}>{action}</Text>
          </Pressable>
          <View style={{ height: bottom }} />
        </ScrollView>
      </View>
    </Modal>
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

  const left = quota ? Math.max(0, quota.limit - quota.used) : null;
  const leftColor = left === 0 ? c.muted : left === 1 ? AMBER : c.accent;

  const entry = sheet === 'help' ? null : sheet;
  const entryRows = entry
    ? [
        ['Токены модели', thousands(entry.tokens)],
        ['Вызовы модели', String(entry.calls)],
        ['Способ разбора', entry.method],
        ['Списано команд за день', num(days.find((d) => d.date === entry.date)?.charged ?? null)],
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
          <View style={[s.between, s.quotaLabels]}>
            <Text style={[t(13, c.muted), s.caption]}>Использовано сегодня</Text>
            {quota && <Text style={[t(13, c.muted), s.caption]}>Осталось</Text>}
          </View>
          <View style={s.quota}>
            <Text style={[t(32, c.text, fonts.sans600), s.big]}>
              {quota ? quota.used : '—'}
              <Text style={[t(18, c.muted), s.of]}>{quota ? ` из ${quota.limit}` : ' неизвестно'}</Text>
            </Text>
            {left !== null && <Text style={[t(32, leftColor, fonts.sans600), s.big]}>{left}</Text>}
          </View>
          <View style={[s.track, { backgroundColor: dark ? '#404542' : '#e1e3df' }]}>
            {quota && quota.limit > 0 && (
              <View style={[s.fill, { backgroundColor: left === 0 ? c.muted : left === 1 ? AMBER : BLUE, width: `${Math.min(100, Math.max(0, (quota.used / quota.limit) * 100))}%` }]} />
            )}
          </View>
          <View style={s.update}>
            <View style={[s.clock, { borderColor: c.muted }]}>
              <View style={[s.clockHour, { backgroundColor: c.muted }]} />
              <View style={[s.clockMinute, { backgroundColor: c.muted }]} />
            </View>
            <Text style={[t(narrow ? 12 : 13, c.muted), s.flex]}>Обновление в 00:00 мск</Text>
            <Pressable accessibilityRole="button" onPress={() => setSheet('help')} style={s.link}>
              <Text style={t(narrow ? 12 : 13, c.accent, fonts.sans600)}>Как считается</Text>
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
                style={[s.flex, i > 0 && [s.statNext, { borderColor: c.hair }], i > 0 && narrow && s.statNarrow, i === 2 && s.statLast]}
              >
                <Text style={[t(narrow ? 22 : 24, c.text, fonts.sans600), { lineHeight: narrow ? 26.4 : 28.8, letterSpacing: -0.65 }]}>
                  {num(x.value)}
                </Text>
                <Text style={[t(narrow ? 11.5 : 12, c.muted), s.statLabel]}>{x.label}</Text>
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
              <Text style={t(12, c.muted)}>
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
                      {(week || d.date === day?.date) && (
                        <Text numberOfLines={1} allowFontScaling={false} style={[t(12, d.date === day?.date ? c.accent : c.muted, fonts.mono600), { backgroundColor: c.bg, lineHeight: 17 }, !week && { minWidth: 26, textAlign: 'center' }]}>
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

          <View style={[s.between, s.heading]}>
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
        <Sheet title="Как считается лимит" action="Понятно" bottom={insets.bottom} onClose={() => setSheet(null)}>
          {quota && <Text style={[t(14), s.paragraph]}>Ваш дневной лимит — {quota.limit}.</Text>}
          {helpItems.map(([title, text]) => (
            <View key={title} style={s.helpItem}>
              <Text style={t(14, c.text, fonts.sans600)}>{title}</Text>
              <Text style={[t(13, c.muted), s.paragraph]}>{text}</Text>
            </View>
          ))}
        </Sheet>
      )}
      {entry && (
        <Sheet title={entry.title} action="К истории" bottom={insets.bottom} onClose={() => setSheet(null)}>
          <Text style={t(13, c.muted)}>
            {entry.label}, {entry.time} мск
          </Text>
          <Text style={[t(14, entry.charged ? c.accent : c.muted, fonts.sans600), s.status]}>
            {entry.charged === null ? 'Нет данных о списании' : entry.charged ? 'Списана 1 команда' : 'Без списания'}
          </Text>
          {!!entry.meta && <Text style={[t(13, c.muted), s.paragraph]}>{entry.meta}</Text>}
          <View style={s.rows}>
            {entryRows.map(([label, value]) => (
              <View key={label} style={[s.between, s.row, { borderColor: c.hair }]}>
                <Text style={t(13, c.muted)}>{label}</Text>
                <Text style={t(14, c.text, fonts.sans600)}>{value}</Text>
              </View>
            ))}
          </View>
          {entryNotes.map((note) => (
            <Text key={note} style={[t(13, c.muted), s.paragraph]}>
              {note}
            </Text>
          ))}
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
  of: { lineHeight: 18, letterSpacing: -0.5 },
  track: { height: px(9), borderRadius: px(5), overflow: 'hidden' },
  fill: { height: '100%', borderRadius: px(5) },
  update: { flexDirection: 'row', alignItems: 'center', gap: px(6), minHeight: hit(44), marginTop: px(2), marginBottom: px(13) },
  clock: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.2 },
  clockHour: { position: 'absolute', left: 5.2, top: 2.2, width: 1.2, height: 4.2 },
  clockMinute: { position: 'absolute', left: 5.2, top: 5.4, width: 3.6, height: 1.2 },
  help: { lineHeight: 18, marginBottom: px(12) },
  stats: { flexDirection: 'row', gap: px(6), marginTop: px(17), marginBottom: px(4) },
  statNext: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: px(12) },
  statNarrow: { paddingLeft: px(8) },
  statLast: { flex: 1.23, alignItems: 'flex-end' },
  statLabel: { lineHeight: 15, marginTop: px(3) },
  heading: { minHeight: px(44), marginTop: px(16), marginBottom: px(4) },
  headingText: { letterSpacing: -0.45 },
  chart: { flexDirection: 'row', height: px(124) },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  line1: { top: px(19) },
  line2: { top: px(58) },
  line3: { top: px(98) },
  column: { height: px(98), justifyContent: 'flex-end', alignItems: 'center' },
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
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { flexGrow: 0, flexShrink: 1, maxHeight: '94%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetBody: { padding: px(18) },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: px(8), marginBottom: px(6) },
  close: { width: hit(44), height: hit(44), marginTop: px(-8), marginRight: px(-10), alignItems: 'center', justifyContent: 'center' },
  action: { minHeight: px(45), marginTop: px(18), borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  helpItem: { marginTop: px(12) },
  paragraph: { lineHeight: 19, marginTop: px(4) },
  status: { marginTop: px(12) },
  rows: { marginTop: px(12), marginBottom: px(8) },
  row: { minHeight: px(42), borderBottomWidth: StyleSheet.hairlineWidth },
  spend: { minHeight: hit(44), marginTop: px(8) },
}));
