/** Строка связанной записи: ярлык типа, название и пояснение; справа — «×» (убрать связь) или галочка выбора */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { markParts, type LinkRow } from '@/adapters/links';
import { Icon, Marquee, fonts, size as S, useTheme } from '@/ui';

type Props = {
  row: LinkRow;
  onPress?: () => void;
  onRemove?: () => void;
  right?: ReactNode;
  /** Действие нажатия для скринридера: «Открыть», «Связать с» */
  pressLabel?: string;
};

/** Текст с выделением найденного; с совпадением переносится целиком, без него — обычная бегущая строка */
function Found({ text, words, field, style }: { text: string; words?: readonly string[]; field?: string; style: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  const parts = words ? markParts(text, words) : [];
  if (!parts.some((p) => p.hit)) return <Marquee style={style}>{text}</Marquee>;
  return (
    <Text style={style}>
      {field ? `${field}: ` : ''}
      {parts.map((p, i) =>
        p.hit ? (
          <Text key={i} style={[style, { color: c.text, backgroundColor: c.alt, textDecorationLine: 'underline' }]}>
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}

export const LinkRowView = memo(function LinkRowView({ row, onPress, onRemove, right, pressLabel }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const label = `${row.kind}: ${row.title}${row.meta ? `, ${row.match === 'meta' ? 'в подписи: ' : ''}${row.meta}` : ''}${row.snippet ? `, в описании: ${row.snippet}` : ''}`;
  return (
    <View style={[styles.row, { backgroundColor: c.panel, borderTopColor: c.hair }]}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress && pressLabel ? `${pressLabel}: ${label}` : label}
        onPress={onPress}
        disabled={!onPress}
        style={styles.main}
      >
        <View style={[styles.kind, { backgroundColor: c.alt }]}>
          <Text style={[styles.meta, { color: c.muted }]}>{row.kind}</Text>
        </View>
        <View style={styles.text}>
          <Found text={row.title} words={row.words} style={[styles.title, { color: c.text }]} />
          {row.snippet ? (
            <Found text={row.snippet} words={row.words} field="В описании" style={[styles.meta, { color: c.muted }]} />
          ) : null}
          {row.meta ? <Found text={row.meta} words={row.words} field="В подписи" style={[styles.meta, { color: c.muted }]} /> : null}
        </View>
      </Pressable>
      {right}
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Убрать связь с «${row.title}»`} onPress={onRemove} style={styles.remove}>
          <Icon name="close" size={14} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  row: { minHeight: hit(S.row), flexDirection: 'row', alignItems: 'center', gap: px(4), paddingLeft: px(12), paddingRight: px(4), borderTopWidth: S.hairline },
  main: { flex: 1, minWidth: 0, minHeight: hit(44), alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: px(8) },
  kind: { minHeight: 22, paddingHorizontal: px(6), borderRadius: 8, justifyContent: 'center', flexShrink: 0 },
  title: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  meta: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 17 },
  text: { flex: 1, minWidth: 0, gap: px(1) },
  remove: { width: hit(44), height: hit(44), alignItems: 'center', justifyContent: 'center' },
}));
