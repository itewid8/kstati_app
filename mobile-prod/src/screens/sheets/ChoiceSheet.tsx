/**
 * Окно с одним выбором и подтверждением: какие повторы затронуть (полоса дат подсвечивает выбранное)
 * и какую версию общего дела оставить. До подтверждения ничего не меняется.
 */
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { WEEKDAY_SHORT, weekdayOf } from '@/lib/recur';
import { Icon, PushButton, SheetHead, fonts, size as S, type as T, useTheme } from '@/ui';
import { createDensityStyles } from '@/ui/density';
import { Text } from '@/ui/ScaledText';
import { spacing, radius, controlSize } from '@/ui/tokens';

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
  const { c } = useTheme();
  const [picked, setPicked] = useState<number | null>(info.open ? null : 0);
  const cur = picked === null ? undefined : items[picked];
  const cards = items.some((x) => x.value);
  return (
    <View style={s.root}>
      <SheetHead title={title} onClose={onClose} />
      {info.text ? <Text style={[s.text, { color: c.muted }]}>{info.text}</Text> : null}
      {info.lead ? (
        <View style={s.lead}>
          <View style={[s.stripe, { backgroundColor: c.text }]} />
          <View style={s.grow}>
            <Text numberOfLines={2} style={[s.leadT, { color: c.text }]}>{info.lead.title}</Text>
            {info.lead.meta ? (
              <Text style={[T.rowMeta, { color: c.muted }]}>
                {info.lead.meta}
                {info.lead.change ? <Text style={[T.rowMeta, { fontFamily: fonts.mono600, color: c.text }]}>{` → ${info.lead.change}`}</Text> : null}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {info.days?.length ? (
        <View style={[s.days, { borderColor: c.border, backgroundColor: c.panel }]} accessibilityLabel={`Затронуто на экране: ${info.days.filter((d) => cur?.dates?.includes(d.date)).length}`}>
          {info.days.map((d) => {
            const on = !!cur?.dates?.includes(d.date);
            return (
              <View key={d.date} style={[s.day, on && { backgroundColor: c.text }]}>
                <View style={s.wd}>
                  <Text style={[T.rowMeta, { color: on ? c.bg : c.muted }]}>{capital(WEEKDAY_SHORT[weekdayOf(d.date) - 1] ?? '')}</Text>
                  {d.done ? <Icon name="check" size={11} strokeWidth={2} color={on ? c.bg : c.muted} /> : null}
                </View>
                <Text style={[s.num, { color: on ? c.bg : c.text }]}>{Number(d.date.slice(8))}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" style={[s.options, { borderColor: c.border, backgroundColor: c.panel }]}>
        {items.map((x, i) => {
          const on = i === picked;
          const ring = (
            <View style={[s.ring, { borderColor: c.hairStrong }]}>{on ? <View style={[s.dot, { backgroundColor: c.text }]} /> : null}</View>
          );
          return (
            <Pressable key={x.label} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setPicked(i)}
              accessibilityLabel={[x.label, x.sub, x.value].filter(Boolean).join(', ')}
              style={[s.option, cards && s.tall, i > 0 && { borderTopWidth: S.hairline, borderTopColor: c.hair }]}>
              {ring}
              <View style={s.grow}>
                <Text style={[s.label, { color: c.text }]}>{x.label}</Text>
                {x.sub ? <Text style={[T.rowMeta, { color: c.muted }]}>{x.sub}</Text> : null}
              </View>
              {x.value ? <Text style={[x.value.length > 5 ? s.wide : s.value, { color: c.text }]}>{x.value}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {info.hint ? <Text style={[T.rowMeta, { color: c.muted }]}>{info.hint}</Text> : null}
      {info.keep ? (
        <View style={s.lead}>
          <View style={[s.stripe, { backgroundColor: c.text }]} />
          <View style={s.grow}>
            <Text style={[T.rowMeta, { color: c.muted }]}>Ваше описание сохранится</Text>
            <Text numberOfLines={4} style={[s.text, { color: c.text }]}>{info.keep}</Text>
          </View>
        </View>
      ) : null}
      <View style={s.actions}>
        <PushButton label="Отмена" onPress={onClose} style={s.grow} />
        <PushButton kind={cur?.danger ? 'danger' : 'primary'} label={cur?.confirm ?? items[0]?.confirm ?? 'Сохранить'} disabled={picked === null} onPress={() => { if (picked !== null) onPick(picked); }} style={s.grow} />
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  root: { gap: px(spacing[12]) },
  text: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20 },
  lead: { flexDirection: 'row', gap: px(spacing[9]) },
  stripe: { width: S.strip, alignSelf: 'stretch' },
  grow: { flex: 1, minWidth: 0, gap: px(spacing[2]) },
  leadT: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 21 },
  days: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  day: { flex: 1, minWidth: 0, minHeight: px(controlSize[48]), alignItems: 'center', justifyContent: 'center', gap: px(spacing[3]) },
  wd: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  num: { fontFamily: fonts.mono600, fontSize: 15, lineHeight: 19 },
  options: { borderRadius: radius.control, borderWidth: S.border },
  option: { minHeight: hit(controlSize[52]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[12]), paddingHorizontal: px(spacing[12]), paddingVertical: px(spacing[8]) },
  tall: { minHeight: hit(controlSize[60]) },
  /** Переключатель выбора: в макете он круглый */
  ring: { width: controlSize[20], height: controlSize[20], borderRadius: 10, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { fontFamily: fonts.sans600, fontSize: 15, lineHeight: 19 },
  value: { fontFamily: fonts.mono600, fontSize: 22, lineHeight: 26, letterSpacing: -0.66 },
  wide: { flexShrink: 1, fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: px(spacing[8]) },
}));
