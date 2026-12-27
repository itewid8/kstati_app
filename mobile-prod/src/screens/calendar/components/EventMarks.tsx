/**
 * Значки дела в календаре и списке: сделано (зелёная галочка), тип (день рождения, важный день, путешествие),
 * общее дело, повтор. Маленькие и приглушённые — не мешают читать; зелёная только галочка.
 */
import { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import type { TaskKind } from '@/lib/types';
import { Icon, KIND_ICON, useTheme } from '@/ui';
import { palettes, radius, spacing } from '@/ui/tokens';

/** Белая галочка на тёмно-зелёном: контраст около 5:1 в обеих темах */
const CHECK_BG = palettes.light.success;
const CHECK_INK = '#FFFFFF';
/** Веб: место высотой ровно в строку, прижатое к её верху, не растягивает lineHeight */
const INLINE_WEB = { display: 'inline-flex', verticalAlign: 'top' } as unknown as ViewStyle;
/** iOS/Android ставят View в тексте на базовую линию; середина строки выше неё примерно на эту долю lineHeight */
const LINE_CENTER = 0.28;

type DoneMarkProps = {
  /** Сторона зелёного квадрата */
  size: number;
  /** Размер галочки в нём (по умолчанию во весь квадрат) */
  iconSize?: number;
  /** Отступ до названия */
  gap?: number;
  lineHeight: number;
  /** Внутри Text, в начале первой строки: следующие строки идут под галочкой */
  inline?: boolean;
};

/** «Сделано» перед названием: зелёный квадрат с белой галочкой по центру строки */
export function DoneMark({ size, iconSize = size, gap = 0, lineHeight, inline }: DoneMarkProps) {
  const web = Platform.OS === 'web';
  const onBaseline = inline && !web;
  return (
    <View style={[styles.done, inline && web && INLINE_WEB, { width: size + gap, height: onBaseline ? size : lineHeight }]}>
      <View
        style={[
          styles.doneBox,
          { width: size, height: size },
          onBaseline && { transform: [{ translateY: size / 2 - lineHeight * LINE_CENTER }] },
        ]}
      >
        <Icon name="check" size={iconSize} color={CHECK_INK} />
      </View>
    </View>
  );
}

export type EventMarksProps = {
  done?: boolean;
  kind?: TaskKind;
  plan?: boolean;
  repeat?: boolean;
  size: number;
  /** Высота строки, по которой значки центрируются */
  lineHeight: number;
  /** В составе первой строки названия, с зазором после последнего значка */
  inlineGap?: number;
  /** Цвет значков (по умолчанию muted) */
  color?: string;
};

export const hasMarks = (p: Pick<EventMarksProps, 'done' | 'kind' | 'plan' | 'repeat'>) => !!(p.done || (p.kind && p.kind !== 'task') || p.plan || p.repeat);

export function eventMarksWidth({ kind, plan, repeat, done, size }: Omit<EventMarksProps, 'lineHeight'>) {
  const count = [kind && kind !== 'task', plan, repeat, done].filter(Boolean).length;
  return count ? count * size + (count - 1) * spacing[2] : 0;
}

export const EventMarks = memo(function EventMarks({ done, kind, plan, repeat, size, lineHeight, color, inlineGap }: EventMarksProps) {
  const { c, person } = useTheme();
  if (!hasMarks({ done, kind, plan, repeat })) return null;
  const ink = color ?? c.muted;
  const inline = inlineGap === undefined ? null : {
    width: eventMarksWidth({ done, kind, plan, repeat, size }) + inlineGap,
    height: Platform.OS === 'web' ? lineHeight : size,
  };
  return (
    <View style={[styles.row, { height: lineHeight }, inline && Platform.OS === 'web' && INLINE_WEB, inline]}>
      {done ? <Icon name="check" size={size} color={person('green')} /> : null}
      {kind && kind !== 'task' ? <Icon name={KIND_ICON[kind]} size={size} color={ink} /> : null}
      {plan ? <Icon name="plan" size={size} color={ink} /> : null}
      {repeat ? <Icon name="repeat" size={size} color={ink} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], flexShrink: 0 },
  done: { flexShrink: 0, justifyContent: 'center' },
  doneBox: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: radius.mark, backgroundColor: CHECK_BG },
});
