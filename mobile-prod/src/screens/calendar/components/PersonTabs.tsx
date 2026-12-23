/**
 * Вкладки людей у правого края сетки (неделя, день): 24×78, цветная полоса 3px слева, подпись снизу вверх.
 * Видимый человек — мягкая тонировка его цветом, скрытый — приглушён (дела скрытых отфильтровывает владелец данных).
 * Место вкладок закреплено (PERSON_TAB.top): не зависит от вида, числа полос на весь день и дел — не прыгают
 * при переключении дня, недели и вида.
 */
import { useDensity } from '@/ui/density';
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ID } from '@/lib/types';
import { Marquee, fonts, useTheme } from '@/ui';
import type { PersonFilterProps } from '../types';

export const PERSON_TAB = {
  width: 24,
  height: 78,
  /** Шаг вкладок: 78 + 4 */
  pitch: 82,
  /** Верх первой вкладки, px от верха экрана без safe area — в дне и неделе одинаково (на 19px ниже черты шапки, 184) */
  top: 203,
} as const;

type Props = PersonFilterProps & {
  /** safe area сверху */
  insetTop: number;
  insetBottom?: number;
};

/** Цветная полоса слева */
const TIP = 3;
/** Область справа от полосы — повёрнутая подпись центрируется в ней */
const INNER_W = PERSON_TAB.width - TIP;
const INNER_H = PERSON_TAB.height;
/** В макете подпись — writing-mode: vertical-rl + rotate(180°); её строка встаёт на 1px ниже повёрнутого текста */
const VERTICAL_RL_SHIFT = 1;

export const PersonTabs = memo(function PersonTabs({ people, hiddenPeople, onTogglePerson, insetTop, insetBottom = 0 }: Props) {
  const { bottom: navInset } = useDensity();
  const { c, person } = useTheme();
  const hidden = new Set<ID>(hiddenPeople ?? []);
  return (
    <ScrollView
      style={[styles.rail, { top: insetTop + PERSON_TAB.top, bottom: insetBottom + navInset }]}
      showsVerticalScrollIndicator={false} alwaysBounceVertical={false}
      contentContainerStyle={{ gap: PERSON_TAB.pitch - PERSON_TAB.height }}
    >
      {people.map((p) => {
        const on = !hidden.has(p.id);
        return (
          <Pressable
            key={p.id}
            accessibilityRole="switch"
            accessibilityState={{ checked: on }} aria-checked={on}
            accessibilityLabel={p.name}
            onPress={onTogglePerson ? () => onTogglePerson(p.id) : undefined}
            style={[styles.tab, !on && { backgroundColor: c.panel }]}
          >
            {on ? (
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: person(p.color), opacity: c.tintAlpha }]}
              />
            ) : null}
            <View pointerEvents="none" style={[styles.tip, { backgroundColor: person(p.color), opacity: on ? 1 : 0.35 }]} />
            <View style={styles.rotated}>
              <Marquee style={[styles.label, { color: on ? c.text : c.muted }]}>
                {p.tabLabel}
              </Marquee>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  rail: { position: 'absolute', right: 0, width: PERSON_TAB.width },
  tab: {
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    width: PERSON_TAB.width,
    height: PERSON_TAB.height,
    overflow: 'hidden',
  },
  tip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: TIP },
  rotated: {
    position: 'absolute',
    width: INNER_H,
    height: INNER_W,
    left: TIP + (INNER_W - INNER_H) / 2,
    top: (INNER_H - INNER_W) / 2 + VERTICAL_RL_SHIFT,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-90deg' }],
  },
  label: { fontFamily: fonts.sans500, fontSize: 12 },
});
