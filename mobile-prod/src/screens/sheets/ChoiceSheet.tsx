/**
 * Окно с одним выбором и подтверждением: какие повторы затронуть (полоса дат подсвечивает выбранное)
 * и какую версию общего дела оставить. До подтверждения ничего не меняется.
 */
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { WEEKDAY_SHORT, weekdayOf } from '@/lib/recur';
import { Icon, fonts, size as S, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';

export type ChoiceItem = { label: string; sub?: string; /** Крупно справа: «16:00» */ value?: string; /** Затронутые даты */ dates?: readonly string[]; confirm?: string; danger?: boolean };
export type ChoiceInfo = {
  text?: string;
  lead?: { title: string; meta?: string; change?: string };
  days?: readonly { date: string; done?: boolean }[];
  /** Пояснение под вариантами; keep — подпись над текстом, который сохранится */
  hint?: string; keep?: string;
  /** Без выбора по умолчанию: версии равноправны */
  open?: boolean;
};

const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();

export const ChoiceSheet = memo(function ChoiceSheet({ title, info, items, onPick, onClose }: { title: string; info: ChoiceInfo; items: readonly ChoiceItem[]; onPick: (i: number) => void; onClose: () => void }) {
  const s = useStyles();
  const small = useWindowDimensions().width < 350;
  const { c } = useTheme();
  const [picked, setPicked] = useState<number | null>(info.open ? null : 0);
  const cur = picked === null ? undefined : items[picked];
  const cards = items.some((x) => x.value);
  return (
    <View>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[s.title, small && s.titleSmall, { color: c.text }]}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={s.close}>
          <Icon name="close" size={22} strokeWidth={1.7} color={c.text} />
        </Pressable>
      </View>
      {info.text ? <Text style={[s.text, { color: c.muted }]}>{info.text}</Text> : null}
      {info.lead ? (
        <View style={s.lead}>
          <View style={[s.stripe, { backgroundColor: c.accent }]} />
          <View style={s.grow}>
            <Text numberOfLines={2} style={[s.leadT, { color: c.text }]}>{info.lead.title}</Text>
            {info.lead.meta ? (
              <Text style={[s.meta, { color: c.muted }]}>
                {info.lead.meta}
                {info.lead.change ? <Text style={[s.meta, { fontFamily: fonts.sans500, color: c.accent }]}>{` → ${info.lead.change}`}</Text> : null}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {info.days?.length ? (
        <View style={[s.days, { backgroundColor: c.alt }]} accessibilityLabel={`Затронуто на экране: ${info.days.filter((d) => cur?.dates?.includes(d.date)).length}`}>
          {info.days.map((d) => {
            const on = !!cur?.dates?.includes(d.date);
            return (
              <View key={d.date} style={[s.day, on && { backgroundColor: c.accentSoft }]}>
                <View style={s.wd}>
                  <Text style={[s.wdT, { color: on ? c.accent : c.muted }]}>{capital(WEEKDAY_SHORT[weekdayOf(d.date) - 1] ?? '')}</Text>
                  {d.done ? <Icon name="check" size={11} strokeWidth={2} color={c.muted} /> : null}
                </View>
                <Text style={[s.num, { color: on ? c.accent : c.muted }]}>{Number(d.date.slice(8))}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" style={cards ? s.cards : null}>
        {items.map((x, i) => {
          const on = i === picked;
          const ring = (
            <View style={[s.ring, { borderColor: on ? c.accent : c.muted }]}>{on ? <View style={[s.dot, { backgroundColor: c.accent }]} /> : null}</View>
          );
          return (
            <Pressable key={x.label} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setPicked(i)}
              accessibilityLabel={[x.label, x.sub, x.value].filter(Boolean).join(', ')}
              style={cards ? [s.card, { backgroundColor: on ? c.accentSoft : c.alt }] : [s.option, i < items.length - 1 && { borderBottomWidth: S.hairline, borderBottomColor: c.hair }]}>
              {cards ? null : ring}
              <View style={s.grow}>
                <Text style={[s.label, { color: on ? c.accent : c.text }]}>{x.label}</Text>
                {x.sub ? <Text style={[s.sub, { color: c.muted }]}>{x.sub}</Text> : null}
              </View>
              {x.value ? <Text style={[x.value.length > 5 ? s.wide : s.value, { color: on ? c.accent : c.text }]}>{x.value}</Text> : null}
              {cards ? ring : null}
            </Pressable>
          );
        })}
      </View>
      {info.hint ? <View style={[s.hint, { backgroundColor: c.alt }]}><Text style={[s.sub, { color: c.muted }]}>{info.hint}</Text></View> : null}
      {info.keep ? (
        <View style={s.lead}>
          <View style={[s.stripe, { backgroundColor: c.accent }]} />
          <View style={s.grow}>
            <Text style={[s.sub, { color: c.muted }]}>Ваше описание сохранится</Text>
            <Text numberOfLines={4} style={[s.text, { color: c.text }]}>{info.keep}</Text>
          </View>
        </View>
      ) : null}
      <View style={s.actions}>
        <Pressable accessibilityRole="button" onPress={onClose} style={[s.cancel, { backgroundColor: c.alt }]}>
          <Text style={[s.btnT, { color: c.text }]}>Отмена</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={picked === null} accessibilityState={{ disabled: picked === null }} onPress={() => { if (picked !== null) onPick(picked); }}
          style={[s.go, { backgroundColor: cur?.danger ? c.red : c.text }, picked === null && s.off]}>
          <Text style={[s.btnT, { color: c.bg }]}>{cur?.confirm ?? items[0]?.confirm ?? 'Сохранить'}</Text>
        </Pressable>
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  head: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center' },
  titleSmall: { fontSize: 20, lineHeight: 26 },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 22, lineHeight: 28 },
  close: { width: hit(44), height: hit(44), marginRight: -9, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  lead: { flexDirection: 'row', gap: px(9), marginTop: px(8) },
  stripe: { width: 3, borderRadius: 1.5, alignSelf: 'stretch' },
  grow: { flex: 1, minWidth: 0, gap: px(3) },
  leadT: { fontFamily: fonts.sans500, fontSize: 17, lineHeight: 22 },
  meta: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
  days: { flexDirection: 'row', gap: 2, padding: px(4), borderRadius: 8, marginTop: px(12) },
  day: { flex: 1, minWidth: 0, minHeight: px(51), borderRadius: 5, alignItems: 'center', justifyContent: 'center', gap: px(3) },
  wd: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  wdT: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  num: { fontFamily: fonts.sans500, fontSize: 17, lineHeight: 21 },
  option: { minHeight: px(57), flexDirection: 'row', alignItems: 'center', gap: px(11), paddingVertical: px(8) },
  cards: { gap: px(6), marginTop: px(12) },
  card: { minHeight: px(58), borderRadius: 9, flexDirection: 'row', alignItems: 'center', gap: px(8), paddingHorizontal: px(12), paddingVertical: px(8) },
  ring: { width: px(20), height: px(20), borderRadius: px(10), borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: px(10), height: px(10), borderRadius: px(5) },
  label: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 21 },
  sub: { fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16 },
  value: { fontFamily: fonts.mono500, fontSize: 21, lineHeight: 26 },
  wide: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19, textAlign: 'right' },
  hint: { borderRadius: 7, paddingHorizontal: px(10), paddingVertical: px(9), marginTop: px(6) },
  actions: { flexDirection: 'row', gap: 8, marginTop: px(14) },
  cancel: { minHeight: hit(48), borderRadius: 7, paddingHorizontal: px(22), alignItems: 'center', justifyContent: 'center' },
  go: { flex: 1, minWidth: 0, minHeight: hit(48), borderRadius: 7, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontFamily: fonts.sans500, fontSize: 16, lineHeight: 21, textAlign: 'center' },
  off: { opacity: 0.4 },
}));
