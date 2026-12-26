/**
 * Расходы на ИИ (из Настроек, прототип и отладка): сумма за период, команды, токены, цена команды,
 * столбики по дням (сегодня — акцентом), разбивка по источникам, последние команды (повтор — красным: это дорого). Презентационный экран: данные — пропсами.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { SpendView } from '@/adapters/account/spend';
import { Icon, SectionBox, fonts, size as S, space, useTheme } from '@/ui';
import { AccountHeader } from './components/AccountHeader';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type SpendPeriod = { key: number; label: string; on: boolean };

export type SpendScreenProps = {
  periods: readonly SpendPeriod[];
  /** null — грузится; 'error' — нет связи */
  view: SpendView | null | 'error';
  insets?: { top: number; bottom: number };
  onBack?: () => void;
  onPeriod?: (days: number) => void;
  /** Оценка разбора команды: 👍 — good, 👎 — нет (контейнер спросит, что хотели) */
  onRate?: (id: string, good: boolean) => void;
  /** Повторная загрузка текущего периода после ошибки */
  onRetry?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
const BARS_H = 96;

/** Подпись периода обычным регистром */
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase('ru-RU') + s.slice(1).toLocaleLowerCase('ru-RU');

export const SpendScreen = memo(function SpendScreen({ periods, view, insets = NO_INSETS, onBack, onPeriod, onRate, onRetry }: SpendScreenProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const v = view && view !== 'error' ? view : null;
  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: c.bg }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + S.topBarTop, paddingBottom: insets.bottom + 40 }]}
      showsVerticalScrollIndicator={false}
    >
      <AccountHeader caption="Настройки" title="Расходы на ИИ" onBack={onBack} />
      <View style={styles.body}>
        <View style={styles.chips}>
          {periods.map((p) => (
            <Pressable
              key={p.key}
              accessibilityRole="radio"
              accessibilityState={{ selected: p.on }}
              onPress={onPeriod ? () => onPeriod(p.key) : undefined}
              style={[styles.chip, { borderColor: p.on ? c.accent : c.hair, backgroundColor: p.on ? c.alt : c.panel }]}
            >
              <Text style={[styles.chipText, { color: c.text }]}>{sentence(p.label)}</Text>
            </Pressable>
          ))}
        </View>

        {view === null ? <ActivityIndicator color={c.muted} style={styles.wait} /> : null}
        {view === 'error' ? (
          <View style={[styles.box, { borderColor: c.hair, backgroundColor: c.panel }]}>
            <Text style={[styles.title, { color: c.text }]}>Нет связи с сервером</Text>
            {onRetry ? (
              <Pressable
                accessibilityRole="button"
                onPress={onRetry}
                style={[styles.chip, { alignSelf: 'flex-start', borderColor: c.border, backgroundColor: c.alt }]}
              >
                <Text style={[styles.chipText, { color: c.text }]}>Повторить</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {v ? (
          <>
            <View style={[styles.box, { borderColor: c.hair, backgroundColor: c.panel }]}>
              <Text style={[styles.total, { color: c.text }]}>{v.total}</Text>
              <Text style={[styles.meta, { color: c.muted }]}>{v.todayLine}</Text>
              <View style={styles.totals}>
                {v.totals.map((t) => (
                  <View key={t.label} style={styles.cell}>
                    <Text style={[styles.cellValue, { color: c.text }]}>{t.value}</Text>
                    <Text style={[styles.meta, { color: c.muted }]}>{t.label}</Text>
                  </View>
                ))}
              </View>
            </View>

            <SectionBox title="По дням" count={v.barsMax}>
              <View style={[styles.chart, { backgroundColor: c.panel }]}>
                <View style={styles.bars} accessibilityLabel="Расход по дням">
                  {v.bars.map((b) => (
                    <View key={b.day} style={styles.barSlot}>
                      <View
                        style={[
                          styles.bar,
                          { height: Math.max(b.kop ? 2 : 1, Math.round(b.share * BARS_H)), backgroundColor: b.today ? c.accent : b.kop ? c.muted : c.hair },
                        ]}
                      />
                    </View>
                  ))}
                </View>
                <View style={styles.axis}>
                  <Text style={[styles.meta, { color: c.muted }]}>{v.bars[0]?.label}</Text>
                  <Text style={[styles.meta, { color: c.muted }]}>{v.bars.at(-1)?.label}</Text>
                </View>
              </View>
            </SectionBox>

            <SectionBox title="Откуда">
              {v.sources.map((s, i) => (
                <View key={s.key} style={[styles.row, { backgroundColor: c.panel }, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
                  <View style={styles.text}>
                    <Text style={[styles.title, { color: c.text }]}>{s.label}</Text>
                    <Text style={[styles.meta, { color: c.muted }]}>{s.meta}</Text>
                  </View>
                  <Text style={[styles.value, { color: c.text }]}>{s.value}</Text>
                </View>
              ))}
            </SectionBox>

            {v.recent.length ? (
              <SectionBox title="Последние команды" count={String(v.recent.length)}>
                {v.recent.map((r, i) => (
                  <View key={r.key} style={[styles.row, { backgroundColor: c.panel }, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
                    <View style={styles.text}>
                      <Text numberOfLines={2} style={[styles.title, { color: c.text }]}>{r.text}</Text>
                      <Text style={[styles.meta, { color: r.warn ? c.red : c.muted }]}>{r.meta}</Text>
                    </View>
                    <Text style={[styles.value, { color: r.warn ? c.red : c.text }]}>{r.value}</Text>
                    {r.id && onRate ? (
                      <View style={styles.rate}>
                        {([true, false] as const).map((good) => {
                          const on = r.rating === (good ? 'up' : 'down');
                          return (
                            <Pressable
                              key={String(good)}
                              accessibilityRole="button"
                              accessibilityLabel={good ? 'Разобрано верно' : 'Разобрано неверно'}
                              accessibilityState={{ selected: on }}
                              onPress={() => onRate(r.id!, good)}
                              style={({ pressed }) => [styles.rateBtn, { backgroundColor: on ? c.alt : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] }]}
                            >
                              <Icon name={good ? 'thumbUp' : 'thumbDown'} size={18} color={on ? c.accent : c.muted} />
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                ))}
              </SectionBox>
            ) : null}
          </>
        ) : null}
      </View>
    </ScrollView>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: px(space.side) },
  body: { marginTop: px(spacing[12]), gap: px(spacing[8]) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: px(spacing[6]) },
  chip: { minHeight: hit(controlSize[44]), minWidth: controlSize[44], paddingHorizontal: px(spacing[12]), borderRadius: radius.compact, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: fonts.sans500, fontSize: 13 },
  wait: { marginTop: px(spacing[24]) },
  box: { borderRadius: radius.control, borderWidth: S.hairline, padding: px(spacing[12]), gap: px(spacing[6]) },
  total: { fontFamily: fonts.sans600, fontSize: 28, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  totals: { flexDirection: 'row', flexWrap: 'wrap', marginTop: px(spacing[8]), gap: px(spacing[8]) },
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: 76, minWidth: 76, gap: px(spacing[3]) },
  cellValue: { fontFamily: fonts.sans500, fontSize: 17, fontVariant: ['tabular-nums'] },
  chart: { padding: px(spacing[10]), gap: px(spacing[6]) },
  bars: { height: BARS_H, flexDirection: 'row', alignItems: 'flex-end', gap: px(spacing[2]) },
  barSlot: { flex: 1, height: BARS_H, justifyContent: 'flex-end' },
  bar: { borderRadius: radius.mark, width: '100%',},
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { minHeight: hit(controlSize[52]), paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[6]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[10]) },
  text: { flex: 1, minWidth: 0, gap: px(spacing[3]) },
  title: { fontFamily: fonts.sans500, fontSize: 14 },
  meta: { fontFamily: fonts.sans500, fontSize: 13 },
  value: { fontFamily: fonts.sans500, fontSize: 13, fontVariant: ['tabular-nums'] },
  rate: { flexDirection: 'row' },
  rateBtn: { width: hit(controlSize[44]), height: hit(controlSize[44]), alignItems: 'center', borderRadius: radius.control, justifyContent: 'center' },
}));
