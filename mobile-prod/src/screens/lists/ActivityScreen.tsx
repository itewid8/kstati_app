/**
 * «Активность» (C-Activity): что сделали я и другие во всех группах, по дням. Без нижней навигации,
 * назад — кнопкой в верхней панели. Под заголовком — фильтры и «Прочитать все», дни прокручиваются до низа экрана.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import type { ID, PersonColor } from '@/lib/types';
import { SectionBox, size as S, space, type as T, useTheme } from '@/ui';
import { AccountHeader } from '../account/components/AccountHeader';
import { FeedRow } from './components/FeedRow';

export type FeedPerson = {
  /** «Карина» */
  name: string;
  /** «К» */
  letter: string;
  color: PersonColor;
};

export type FeedEvent = {
  id: ID;
  person: FeedPerson;
  /** Действие после имени: «добавила дело «Баня» на сб 10 окт · 15:00» */
  text: string;
  /** «17:40» */
  time: string;
  /** «Мы с Кариной»; пусто — места нет */
  group: string;
  /** Ещё не просмотрено */
  fresh?: boolean;
  /** Сделал я сам (по actor, а не по имени) */
  mine?: boolean;
};

export type FeedDay = {
  id: ID;
  /** «Сегодня», «Вчера», «Суббота» */
  label: string;
  /** «Пн 05» */
  date: string;
  events: FeedEvent[];
};

export type ActivityScreenProps = {
  /** «Все группы» */
  caption: string;
  days: FeedDay[];
  /** Число новых событий (по умолчанию — fresh в days); 0 — без отметки */
  newCount?: number;
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onOpenEvent?: (id: ID) => void;
  /** «Прочитать все» */
  onMarkAllSeen?: () => void;
};

const NO_INSETS = { top: 0, bottom: 0 };
/** Фильтры и дни начинаются сразу под заголовком */
const BODY_TOP = 60;

type Filter = 'all' | 'new' | 'mine' | 'others';

const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: 'all', label: 'Все', empty: 'За 30 дней событий нет' },
  { id: 'new', label: 'Новые', empty: 'Новых событий нет' },
  { id: 'mine', label: 'Мои', empty: 'За 30 дней у вас нет событий' },
  { id: 'others', label: 'Другие', empty: 'За 30 дней у других нет событий' },
];

function matches(e: FeedEvent, filter: Filter): boolean {
  if (filter === 'new') return !!e.fresh;
  if (filter === 'mine') return !!e.mine;
  if (filter === 'others') return !e.mine;
  return true;
}

type EventRowProps = { event: FeedEvent; onOpenEvent?: (id: ID) => void };

const EventRow = memo(function EventRow({ event, onOpenEvent }: EventRowProps) {
  const { person, personInk } = useTheme();
  return (
    <FeedRow
      letter={event.person.letter}
      color={person(event.person.color)}
      ink={personInk(event.person.color)}
      name={event.person.name}
      text={event.text}
      meta={event.group ? `${event.time} · ${event.group}` : event.time}
      fresh={event.fresh}
      onPress={onOpenEvent ? () => onOpenEvent(event.id) : undefined}
    />
  );
});

export const ActivityScreen = memo(function ActivityScreen({
  days,
  newCount,
  insets = NO_INSETS,
  onBack,
  onOpenEvent,
  onMarkAllSeen,
}: ActivityScreenProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const fresh = useMemo(
    () => newCount ?? days.reduce((n, d) => n + d.events.filter((e) => e.fresh).length, 0),
    [newCount, days],
  );
  const shown = useMemo(
    () =>
      days
        .map((d) => ({ ...d, events: d.events.filter((e) => matches(e, filter)) }))
        .filter((d) => d.events.length > 0),
    [days, filter],
  );
  const emptyText = FILTERS.find((f) => f.id === filter)?.empty;

  return (
    <View style={[styles.screen, { backgroundColor: c.bg }]}>
      <AccountHeader title="Активность" onBack={onBack} style={[styles.abs, { top: insets.top + S.topBarTop }]} />

      <View style={[styles.abs, { top: insets.top + BODY_TOP, bottom: 0 }]}>
        <View style={styles.filters} accessibilityRole="tablist">
          {FILTERS.map((f) => {
            const selected = f.id === filter;
            const label = f.id === 'new' && fresh > 0 ? `${f.label} ${fresh}` : f.label;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFilter(f.id)}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                aria-selected={selected}
                style={[styles.filter, { borderColor: c.text, backgroundColor: selected ? c.text : c.bg }]}
              >
                <Text style={[styles.label, { color: selected ? c.bg : c.text }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.summary}>
          <Text style={[styles.label, { color: c.text }]}>За 30 дней</Text>
          {fresh > 0 && onMarkAllSeen ? (
            <Pressable onPress={onMarkAllSeen} accessibilityRole="button" style={styles.readAll}>
              <Text style={[styles.label, styles.readAllText, { color: c.text }]}>Прочитать все</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          // Новый фильтр — список с начала
          key={filter}
          // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
          style={[styles.scroll, { backgroundColor: c.bg }]}
          contentContainerStyle={[styles.days, { paddingBottom: insets.bottom + space.side }]}
          showsVerticalScrollIndicator={false}
        >
          {shown.length === 0 ? <Text style={[styles.label, styles.empty, { color: c.text }]}>{emptyText}</Text> : null}
          {shown.map((d) => (
            <SectionBox key={d.id} title={d.label} count={d.date} style={styles.day}>
              {d.events.map((e) => (
                <EventRow key={e.id} event={e} onOpenEvent={onOpenEvent} />
              ))}
            </SectionBox>
          ))}
        </ScrollView>
      </View>
    </View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  screen: { flex: 1 },
  abs: { position: 'absolute', left: px(space.side), right: px(space.side) },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: px(6) },
  filter: { minHeight: hit(40), paddingHorizontal: px(10), borderWidth: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  label: { ...T.tabActive, fontSize: 14, lineHeight: 20, letterSpacing: 0, textTransform: 'none' },
  summary: { minHeight: hit(44), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: px(12) },
  readAll: { minHeight: hit(44), justifyContent: 'center' },
  readAllText: { textDecorationLine: 'underline' },
  scroll: { flex: 1 },
  empty: { textAlign: 'center', paddingVertical: px(32) },
  days: { gap: px(10) },
  day: { flexShrink: 0 },
}));
