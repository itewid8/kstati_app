/**
 * Новая группа: название и категория, снизу «Отмена» / «Настроить доступ». Презентационный экран.
 * С editing — изменение существующей группы: «Отмена» / «Сохранить».
 */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CATEGORIES, CATEGORY_LABEL, type GroupCategory } from '@/lib/types';
import { SectionBox, size as S, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';
import { createDensityStyles } from '@/ui/density';
import type { PageInsets } from './components/AccountPage';
import { Field } from './components/Field';
import { GroupFrame } from './GroupFrame';
import { spacing, controlSize, radius } from '@/ui/tokens';

export type CreateGroupScreenProps = {
  name: string;
  category: GroupCategory;
  /** Не показывается, оставлено для совместимости */
  caption?: string;
  insets?: { top: number; bottom: number };
  /** Сохранённые значения группы: включает режим изменения, onCreate тогда сохраняет */
  editing?: { name: string; category: GroupCategory };

  onBack?: () => void;
  onChangeName?: (name: string) => void;
  onChangeCategory?: (category: GroupCategory) => void;
  onCancel?: () => void;
  onCreate?: () => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

export const CreateGroupScreen = memo(function CreateGroupScreen(props: CreateGroupScreenProps) {
  const { name, category, insets = NO_INSETS, editing, onBack, onChangeName, onChangeCategory, onCancel, onCreate } = props;
  const { c } = useTheme();
  const styles = useStyles();
  const trimmed = name.trim();
  const changed = !editing || trimmed !== editing.name.trim() || category !== editing.category;
  const ready = trimmed.length > 0 && changed;
  return (
    <GroupFrame
      caption={editing ? 'Группа' : undefined}
      title={editing ? 'О группе' : 'Новая группа'}
      insets={insets}
      onBack={onBack}
      onCancel={onCancel}
      submit={editing ? 'Сохранить' : 'Настроить доступ'}
      onSubmit={onCreate}
      disabled={!ready}
    >
      <SectionBox title="Название группы" style={styles.fit}>
        <Field
          framed={false}
          value={name}
          onChangeText={onChangeName}
          placeholder="Название"
          accessibilityLabel="Название группы"
          maxLength={40}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={ready ? onCreate : undefined}
        />
      </SectionBox>
      <SectionBox title="Тип группы" style={styles.fit}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Тип группы" style={[styles.options, { backgroundColor: c.panel }]}>
          {CATEGORIES.map((key) => {
            const selected = key === category;
            return (
              <Pressable
                key={key}
                onPress={() => onChangeCategory?.(key)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                style={[styles.option, { borderColor: selected ? c.text : c.border, backgroundColor: selected ? c.text : c.panel }]}
              >
                <Text style={[selected ? T.tabActive : T.tab, { color: selected ? c.bg : c.text }]}>{CATEGORY_LABEL[key]}</Text>
              </Pressable>
            );
          })}
        </View>
      </SectionBox>
    </GroupFrame>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  fit: { flexShrink: 0 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: px(spacing[6]), padding: px(spacing[7]) },
  option: { minHeight: hit(controlSize[44]), flexGrow: 1, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[12]), alignItems: 'center', justifyContent: 'center' },
}));
