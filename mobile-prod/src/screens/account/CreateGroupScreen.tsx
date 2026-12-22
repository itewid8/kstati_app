/**
 * Новая группа: название и категория, снизу «Отмена» / «Далее». Презентационный экран.
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { CATEGORIES, CATEGORY_LABEL, type GroupCategory } from '@/lib/types';
import { fonts, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import type { PageInsets } from './components/AccountPage';
import { GroupFrame, GroupLead } from './GroupFrame';

export type CreateGroupScreenProps = {
  name: string;
  category: GroupCategory;
  /** Не показывается, оставлено для совместимости */
  caption?: string;
  insets?: { top: number; bottom: number };

  onBack?: () => void;
  onChangeName?: (name: string) => void;
  onChangeCategory?: (category: GroupCategory) => void;
  onCancel?: () => void;
  onCreate?: () => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

export const CreateGroupScreen = memo(function CreateGroupScreen(props: CreateGroupScreenProps) {
  const { name, category, insets = NO_INSETS, onBack, onChangeName, onChangeCategory, onCancel, onCreate } = props;
  const { c, scheme } = useTheme();
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 365;
  const ready = name.trim().length > 0;
  return (
    <GroupFrame
      title="Новая группа"
      insets={insets}
      onBack={onBack}
      onCancel={onCancel}
      submit="Далее"
      onSubmit={onCreate}
      disabled={!ready}
    >
      <GroupLead>Сначала в группе будете только вы. Код для приглашения появится после создания.</GroupLead>
      <Text style={[styles.label, { color: c.text }]}>Название группы</Text>
      <TextInput
        value={name}
        onChangeText={onChangeName}
        placeholder="Например, «Книжный клуб»"
        placeholderTextColor={scheme === 'light' ? '#757575' : c.muted}
        maxLength={40}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={ready ? onCreate : undefined}
        accessibilityLabel="Название группы"
        style={[styles.input, { color: c.text, backgroundColor: c.panel, borderColor: c.border }]}
      />
      <Text style={[styles.label, styles.typeLabel, { color: c.text }]}>Тип группы</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Тип группы" style={styles.options}>
        {CATEGORIES.map((key) => {
          const selected = key === category;
          return (
            <Pressable
              key={key}
              onPress={() => onChangeCategory?.(key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              style={[styles.option, narrow && styles.optionNarrow, { backgroundColor: selected ? c.text : c.alt }]}
            >
              <Text style={[styles.optionText, { color: selected ? c.bg : c.text }]}>{CATEGORY_LABEL[key]}</Text>
            </Pressable>
          );
        })}
      </View>
    </GroupFrame>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  label: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 17.5, marginBottom: px(8) },
  typeLabel: { marginTop: px(15) },
  input: {
    minHeight: hit(48),
    paddingHorizontal: px(12),
    paddingVertical: 0,
    borderWidth: 1,
    borderRadius: px(6),
    fontFamily: fonts.sans500,
    fontSize: 16,
    lineHeight: 21,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: px(6) },
  option: {
    minHeight: hit(44),
    paddingHorizontal: px(14),
    borderRadius: px(6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionNarrow: { paddingHorizontal: px(12) },
  optionText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 17.5 },
}));
