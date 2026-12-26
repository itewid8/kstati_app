import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { periodLabel } from '@/adapters/common/when';
import { Sheet } from '@/components/Sheet';
import { SheetButtons } from '@/screens/sheets/components/SheetButtons';
import { radius, spacing, type as T, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import type { Task } from '@/lib/types';
import type { PlanTransfer } from '@/lib/planTransfer';

const SEARCH_FROM = 6;
const PAGE = 20;

const normalize = (value: string) => value.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е');

type Props = {
  mode: PlanTransfer['mode'];
  source: Task;
  options: Task[];
  onClose: () => void;
  onMove: (chosen: Task) => void;
  onCreate: () => void;
};

export function PlanTransferSheet({ mode, source, options, onClose, onMove, onCreate }: Props) {
  const { c } = useTheme();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<Task['id'] | null>(null);

  const matches = useMemo(() => {
    const needle = normalize(query);
    return needle ? options.filter((t) => normalize(t.title).includes(needle)) : options;
  }, [options, query]);
  const shown = matches.slice(0, limit);
  // Переносим только то, что человек сейчас видит в списке.
  const chosen = shown.find((t) => t.id === selectedId) ?? null;

  const pickPlan = mode === 'pickPlan';
  const heading = pickPlan ? 'Куда перенести дело?' : 'Добавить в план';
  const createLabel = pickPlan ? 'Сделать это дело планом' : 'Новая подзадача';
  const sourcePeriod = periodLabel(source);
  const showSearch = options.length > SEARCH_FROM || query !== '';
  const noOptions = pickPlan ? 'Подходящих планов и дел пока нет' : 'Подходящих самостоятельных дел пока нет';

  const changeQuery = (value: string) => {
    setQuery(value);
    setLimit(PAGE);
  };

  return (
    <Sheet
      visible
      inset
      onClose={onClose}
      footer={
        <SheetButtons
          buttons={[
            { key: 'cancel', label: 'Отмена', onPress: onClose },
            {
              key: 'move',
              label: 'Перенести',
              tone: 'primary',
              disabled: !chosen,
              onPress: () => {
                if (chosen) onMove(chosen);
              },
            },
          ]}
        />
      }
    >
      <View style={s.content}>
        <View style={s.header}>
          <Text accessibilityRole="header" style={[T.phraseTitle, { color: c.text }]}>
            {heading}
          </Text>
          <Text numberOfLines={3} style={[T.body, { color: c.text }]}>
            {source.title}
          </Text>
          {sourcePeriod ? <Text style={[T.detail, { color: c.muted }]}>{sourcePeriod}</Text> : null}
        </View>

        {showSearch ? (
          <TextInput
            value={query}
            onChangeText={changeQuery}
            placeholder="Поиск по названию"
            placeholderTextColor={c.muted}
            accessibilityLabel="Поиск по названию"
            autoCorrect={false}
            returnKeyType="search"
            style={[T.body, s.search, { color: c.text, backgroundColor: c.bg, borderColor: c.hair }]}
          />
        ) : null}

        {shown.length > 0 ? (
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={heading}
            style={[s.list, { backgroundColor: c.panel, borderColor: c.hair }]}
          >
            {shown.map((option, index) => {
              const checked = option.id === selectedId;
              const period = periodLabel(option);
              return (
                <Pressable
                  key={option.id}
                  onPress={() => setSelectedId(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={period ? `${option.title}, ${period}` : option.title}
                  style={({ pressed }) => [
                    s.row,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hair },
                    pressed && s.pressed,
                  ]}
                >
                  <View style={[s.circle, { borderColor: checked ? c.accent : c.muted }]}>
                    {checked ? <View style={[s.dot, { backgroundColor: c.accent }]} /> : null}
                  </View>
                  <View style={s.rowText}>
                    <Text numberOfLines={3} style={[T.rowTitle, { color: c.text }]}>
                      {option.title}
                    </Text>
                    {period ? <Text style={[T.rowMeta, { color: c.muted }]}>{period}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text accessibilityLiveRegion="polite" style={[T.body, s.empty, { color: c.muted }]}>
            {options.length > 0 ? 'Ничего не найдено' : noOptions}
          </Text>
        )}

        {matches.length > shown.length ? (
          <Pressable
            onPress={() => setLimit((value) => value + PAGE)}
            accessibilityRole="button"
            style={({ pressed }) => [s.action, pressed && s.pressed]}
          >
            <Text style={[T.body, s.actionText, { color: c.accent }]}>Показать ещё</Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={onCreate}
          accessibilityRole="button"
          style={({ pressed }) => [s.action, s.create, { borderColor: c.hair }, pressed && s.pressed]}
        >
          <Text style={[T.body, s.actionText, { color: c.accent }]}>{createLabel}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  content: { gap: spacing[12], paddingBottom: spacing[16] },
  header: { gap: spacing[4] },
  search: {
    minHeight: 44,
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[10],
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control,
  },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, overflow: 'hidden' },
  row: {
    width: '100%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[12],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[10],
  },
  rowText: { flex: 1, minWidth: 0, gap: spacing[4] },
  circle: {
    width: 22,
    height: 22,
    flexShrink: 0,
    borderWidth: 2,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  empty: { textAlign: 'center', paddingVertical: spacing[16] },
  action: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
  },
  actionText: { textAlign: 'center' },
  create: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control },
  pressed: { opacity: 0.6 },
});
