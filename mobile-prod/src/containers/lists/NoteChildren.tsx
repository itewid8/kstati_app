import { createDensityStyles } from '@/ui/density';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { notePreview } from '@/lib/note';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { fonts, Icon, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { NEW_NOTE, nav } from '../common';
import { toTopic } from '../common/go';
import { holdIdea } from '../quick/quickStore';
import { controlSize, spacing } from '@/ui/tokens';

/** В основной заметке — последние вложенные записи. Вся тема, доступ и выбор — по заголовку. */
export function NoteChildren({ topicId, rootId, editable }: { topicId: ID; rootId: ID; editable: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  const ideas = useStore(s => s.ideas);
  const children = useMemo(() => ideas.filter(i => i.topicId === topicId && i.id !== rootId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [ideas, topicId, rootId]);
  return (
    <View>
      <View style={[styles.head, { borderTopColor: c.hair }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Открыть тему" style={styles.open} onPress={() => toTopic(topicId)}>
          <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>Заметки в теме · {children.length}</Text>
          <Icon name="chevronRight" size={14} color={c.muted} />
        </Pressable>
        {editable && <Pressable accessibilityRole="button" accessibilityLabel="Добавить заметку в тему" style={styles.add}
          onPress={() => router.push(nav.note(NEW_NOTE, topicId))}>
          <Icon name="plus" size={21} color={c.accent} />
        </Pressable>}
      </View>
      {children.slice(0, 2).map(i => (
        <Pressable key={i.id} accessibilityRole="button" style={[styles.child, { borderTopColor: c.hair }]}
          onPress={() => router.push(nav.note(i.id))} onLongPress={() => holdIdea(i.id)}>
          <Text numberOfLines={1} style={[styles.label, { color: c.text }]}>{notePreview(i.text).title || 'Без названия'}</Text>
          <Icon name="chevronRight" size={14} color={c.muted} />
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  open: { flex: 1, minHeight: hit(controlSize[44]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[6]) },
  title: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 15 },
  add: { width: hit(controlSize[44]), height: hit(controlSize[44]), alignItems: 'center', justifyContent: 'center' },
  child: { flexDirection: 'row', alignItems: 'center', minHeight: hit(controlSize[44]), gap: px(spacing[8]), borderTopWidth: StyleSheet.hairlineWidth },
  label: { flex: 1, fontFamily: fonts.sans500, fontSize: 14 },
}));
