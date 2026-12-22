/**
 * Карточка записи вверху окна (как в C-Ask*, C-Quick*): полоса цвета людей, название и ярлык в строку, подпись.
 * input — вместо названия поле ввода (правка в окне); onRemove — «×» справа (убрать запись из ответа);
 * onPress — карточка открывает полный редактор («›» справа).
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/ui/ScaledText';
import type { PersonColor } from '@/lib/types';
import { Icon, Marquee, fonts, size as S, useInputColors, useTheme } from '@/ui';
import { PersonStrip } from '../../voice/components/PersonStrip';

export type CardInput = {
  value: string;
  onChangeText: (text: string) => void;
  accessibilityLabel: string;
  multiline?: boolean;
  autoFocus?: boolean;
  maxLength?: number;
};

export type SheetCardProps = {
  title: string;
  /** Справа от названия: «ХОЧУ», «КАЖДУЮ НЕДЕЛЮ», «OZON.RU» */
  tag?: string;
  /** «ДОБАВИЛА КАРИНА · 28 СЕН» */
  meta?: string;
  /** Сверху вниз; пусто — без полосы */
  colors?: readonly PersonColor[];
  /** Название зачёркнуто (запись удаляется) */
  struck?: boolean;
  /** Обычный title (без input) переносится по строкам вместо бегущей строки */
  wrapTitle?: boolean;
  input?: CardInput;
  onPress?: () => void;
  onRemove?: () => void;
};

const NONE: readonly PersonColor[] = [];

export const SheetCard = memo(function SheetCard({ title, tag, meta, colors = NONE, struck, wrapTitle, input, onPress, onRemove }: SheetCardProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  const body = (
    <>
      <PersonStrip colors={colors} />
      <View style={styles.top}>
        {input ? (
          <TextInput
            value={input.value}
            onChangeText={input.onChangeText}
            accessibilityLabel={input.accessibilityLabel}
            multiline={input.multiline}
            autoFocus={input.autoFocus}
            maxLength={input.maxLength}
            textAlignVertical="top"
            selectionColor={ic.selectionColor}
            cursorColor={ic.cursorColor}
            style={[styles.title, styles.input, input.multiline && styles.multiline, { color: c.text }]}
          />
        ) : wrapTitle ? (
          <Text style={[styles.title, { color: c.text }, struck && styles.struck]}>{title}</Text>
        ) : (
          <Marquee style={[styles.title, { color: c.text }, struck && styles.struck]}>{title}</Marquee>
        )}
        {tag ? <Marquee style={[styles.tag, { color: c.muted }]}>{tag}</Marquee> : null}
        {onRemove ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Убрать: ${title}`} onPress={onRemove} style={styles.remove}>
            <Icon name="close" size={12} color={c.muted} />
          </Pressable>
        ) : null}
        {onPress ? (
          <View style={styles.icon}>
            <Icon name="chevronRight" size={12} color={c.muted} />
          </View>
        ) : null}
      </View>
      {meta ? <Marquee style={[styles.meta, { color: c.muted }]}>{meta}</Marquee> : null}
    </>
  );
  const frame = [styles.card, { borderColor: c.hair, backgroundColor: c.panel }];
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={frame}>
      {body}
    </Pressable>
  ) : (
    <View style={frame}>{body}</View>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  card: { borderWidth: S.hairline, borderRadius: 10, paddingVertical: px(10), paddingHorizontal: px(12), gap: px(4) },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(8) },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.sans600, fontSize: 15 },
  input: { padding: 0, minHeight: 20 },
  multiline: { maxHeight: 132, lineHeight: 20 },
  struck: { textDecorationLine: 'line-through' },
  tag: { flexShrink: 1, maxWidth: '45%', fontFamily: fonts.sans500, fontSize: 13 },
  meta: { fontFamily: fonts.sans500, fontSize: 13 },
  /** Зона нажатия 44 без увеличения высоты карточки */
  remove: { width: hit(44), height: hit(44), marginVertical: -12, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
}));
