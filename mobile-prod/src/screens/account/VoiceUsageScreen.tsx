import { createDensityStyles } from '@/ui/density';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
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

export function VoiceUsageScreen({ insets, onBack, quota, period, onPeriod, days, entries, loading, error, retry, onSpend }: UsageProps) {
  const s = useStyles();
  const { c } = useTheme();
  const [help, setHelp] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'charged' | 'free'>('all');
  const [open, setOpen] = useState<string | null>(null);

  const t = (fontSize: number, color: string = c.text, fontFamily: string = fonts.sans400) => ({ fontSize, color, fontFamily });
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
  const prev: UsageDay | undefined = days[index < 0 ? days.length - 1 : index - 1];
  const next: UsageDay | undefined = index < 0 ? undefined : days[index + 1];

  const shown = entries
    .filter((e) => (!day || e.date === day.date) && (filter === 'all' || e.charged === (filter === 'charged')))
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    .slice(0, 30);

  const arrow = (name: 'back' | 'forward', target: UsageDay | undefined) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name === 'back' ? 'Предыдущий день' : 'Следующий день'}
      accessibilityState={{ disabled: !target }}
      disabled={!target}
      onPress={() => target && setDate(target.date)}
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
          <View style={s.between}>
            <Text style={t(13, c.muted)}>Использовано сегодня</Text>
            {quota && <Text style={t(13, c.muted)}>Осталось</Text>}
          </View>
          <View style={s.quota}>
            <Text style={t(32, c.text, fonts.sans600)}>
              {quota ? quota.used : '—'}
              <Text style={t(16, c.muted)}>{quota ? ` из ${quota.limit}` : ' неизвестно'}</Text>
            </Text>
            {quota && <Text style={t(32, c.accent, fonts.sans600)}>{Math.max(0, quota.limit - quota.used)}</Text>}
          </View>
          <View style={[s.track, { backgroundColor: c.alt }]}>
            {quota && quota.limit > 0 && (
              <View style={[s.fill, { backgroundColor: c.accent, width: `${Math.min(100, Math.max(0, (quota.used / quota.limit) * 100))}%` }]} />
            )}
          </View>
          <View style={s.between}>
            <Text style={t(12, c.muted)}>Обновление в 00:00 мск</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: help }} onPress={() => setHelp(!help)} style={s.link}>
              <Text style={t(12, c.accent, fonts.sans500)}>Как считается</Text>
            </Pressable>
          </View>
          {help && (
            <Text style={[t(13, c.muted), s.help]}>Списываются только успешные команды. Сбой или непонятная команда лимит не тратит.</Text>
          )}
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
              setDate(null);
              onPeriod(v as '7' | '30');
            }}
          />
          <View style={s.stats}>
            {stats.map((x) => (
              <View key={x.label} style={s.flex}>
                <Text style={t(20, c.text, fonts.sans600)}>{num(x.value)}</Text>
                <Text style={t(12, c.muted)}>{x.label}</Text>
              </View>
            ))}
          </View>
          {incomplete && (
            <Text style={[t(12, c.muted), s.help]}>«—» означает, что данных за часть дней нет. Итог по неполным данным не считаем.</Text>
          )}

          <View style={[s.between, s.heading]}>
            <Text style={t(16, c.text, fonts.sans600)}>Списано по дням</Text>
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
              <View style={[s.chart, { gap: week ? 8 : 2 }]}>
                {days.map((d) => (
                  <Pressable
                    key={d.date}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.label}, ${d.charged === null ? 'нет данных' : `списано ${d.charged}`}`}
                    accessibilityState={{ selected: d.date === day?.date }}
                    onPress={() => setDate(d.date === day?.date ? null : d.date)}
                    style={[s.flex, { opacity: !day || d.date === day.date ? 1 : 0.35 }]}
                  >
                    <View style={[s.column, { height: week ? 108 : 90 }]}>
                      {(week || d.charged === null) && (
                        <Text numberOfLines={1} allowFontScaling={false} style={t(week ? 12 : 8, d.charged === null ? c.muted : c.text)}>
                          {num(d.charged)}
                        </Text>
                      )}
                      {d.charged !== null && (
                        <View style={[s.bar, { backgroundColor: c.accent, height: Math.max(2, (d.charged / max) * 90) }]} />
                      )}
                    </View>
                    {week && (
                      <Text numberOfLines={1} allowFontScaling={false} style={[t(12, c.muted), s.weekday]}>
                        {d.weekday}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
              {!week && (
                <View style={[s.between, s.range]}>
                  <Text style={t(11, c.muted)}>{days[0]?.label}</Text>
                  <Text style={t(11, c.muted)}>{days[days.length - 1]?.label}</Text>
                </View>
              )}
              <View style={[s.nav, { backgroundColor: c.panel, borderColor: c.hair }]}>
                {arrow('back', prev)}
                <Pressable accessibilityRole="button" disabled={!day} onPress={() => setDate(null)} style={s.center}>
                  {day && (
                    <Text numberOfLines={1} style={t(13, c.text, fonts.sans500)}>
                      {day.label} · {day.charged === null ? 'нет данных' : `списано ${day.charged}`}
                    </Text>
                  )}
                  <Text style={t(13, day ? c.accent : c.text, fonts.sans500)}>Весь период</Text>
                  {!day && <Text style={t(12, c.muted)}>Выберите день на графике</Text>}
                </Pressable>
                {arrow('forward', next)}
              </View>
            </>
          )}

          <Text style={[t(16, c.text, fonts.sans600), s.heading]}>История</Text>
          <OptionGrid
            options={[
              { key: 'all', label: 'Все' },
              { key: 'charged', label: 'Списания' },
              { key: 'free', label: 'Без списания' },
            ]}
            value={filter}
            onChange={(v) => setFilter(v as 'all' | 'charged' | 'free')}
          />
          {shown.length === 0 && (
            <Text style={[t(13, c.muted), s.empty]}>
              {entries.length === 0 ? 'В истории пока нет записей' : 'В доступной истории нет подходящих записей'}
            </Text>
          )}
          {shown.map((e, i) => (
            <View key={e.key}>
              {shown[i - 1]?.date !== e.date && <Text style={[t(12, c.muted, fonts.sans500), s.date]}>{e.label}</Text>}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open === e.key }}
                onPress={() => setOpen(open === e.key ? null : e.key)}
                style={[s.entry, { borderColor: c.hair }]}
              >
                <View style={s.entryRow}>
                  <View style={s.flex}>
                    <Text numberOfLines={open === e.key ? undefined : 1} style={t(14, c.text, fonts.sans500)}>
                      {e.title}
                    </Text>
                    <Text style={t(12, c.muted)}>{e.time} мск</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={t(14, c.text, fonts.sans600)}>{e.tokens.toLocaleString('ru-RU')}</Text>
                    <Text style={t(12, c.muted)}>ток.</Text>
                  </View>
                  <Icon name={open === e.key ? 'chevronUp' : 'forward'} size={14} color={c.muted} />
                </View>
                {open === e.key && (
                  <View style={s.details}>
                    {!!e.meta && <Text style={t(12, c.muted)}>{e.meta}</Text>}
                    <Text style={t(12, e.charged ? c.accent : c.muted, fonts.sans500)}>
                      {e.charged === null ? 'Нет данных о списании' : e.charged ? 'Команда списана' : 'Без списания'}
                    </Text>
                  </View>
                )}
              </Pressable>
            </View>
          ))}
          {shown.length > 0 && <Text style={[t(12, c.muted), s.empty]}>Показываем до 30 последних записей</Text>}
        </>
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
  quota: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: px(8), marginBottom: px(8) },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  help: { lineHeight: 18, marginBottom: px(12) },
  stats: { flexDirection: 'row', gap: px(8), marginVertical: px(14) },
  heading: { marginTop: px(12), marginBottom: px(10) },
  chart: { flexDirection: 'row' },
  column: { justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '100%', maxWidth: 28, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  weekday: { textAlign: 'center', marginTop: px(4) },
  range: { marginTop: px(4) },
  nav: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, marginTop: px(10) },
  arrow: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, minWidth: 0, minHeight: hit(44), alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', paddingVertical: px(14) },
  date: { marginTop: px(14), marginBottom: px(2) },
  entry: { paddingVertical: px(10), borderBottomWidth: StyleSheet.hairlineWidth },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: px(12) },
  details: { gap: px(4), marginTop: px(6) },
  spend: { minHeight: hit(44), marginTop: px(8) },
}));
