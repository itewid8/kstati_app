/**
 * Панель действий режима выбора — на месте нижней навигации: «×» (выйти из выбора) и до трёх действий,
 * характерных для типа записей, с числом записей, к которым действие применится («ЗАКРЫТЬ 3»).
 * Число 0 — кнопка бледная; опасное действие — красная рамка. Одна на все экраны с выбором.
 */
import { createDensityStyles } from '@/ui/density';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { Icon } from './Icon';
import { fonts, size as S } from './tokens';
import { WIN } from './winter/season';
import { useTheme } from './useTheme';

/** n — к скольким применится (нет — без числа, например «ПЕРЕНЕСТИ…» с выбором) */
export type SelectAction = { label: string; n?: number; onPress?: () => void; danger?: boolean };

/** Панель из трёх кнопок: «Выбрано N», смена статуса, «Удалить» */
export type SteadySelect = {
  /** «Посмотрели», «Уже у меня» */
  doneLabel: string;
  /** «В очередь», «В «Хочу»» */
  undoLabel: string;
  /** Открыта история: без выбранных кнопка статуса показывает undoLabel */
  history?: boolean;
  /** По умолчанию «Выбрать все» */
  allLabel?: string;
  allSelected?: boolean;
  onSelectAll?: () => void;
  onClear?: () => void;
};

type Props = { actions: readonly SelectAction[]; onCancel?: () => void; style?: StyleProp<ViewStyle>;
  /** Единый счётчик слева вместо «×»; числа в действиях не повторяются */
  count?: number;
  /** «⋯» справа (вместе с count) */
  onMore?: () => void;
  /** Вид на всю ширину с тремя кнопками; число выбранных — в count */
  steady?: SteadySelect;
};

/** «КОПИРОВАТЬ» → «Копировать»; метки в смешанном регистре не трогаем */
const normalCase = (label: string) =>
  label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label;

/** Действие возвращает запись в исходный список */
const isUndo = (a: SelectAction) => /очеред|хочу|верн|списо/i.test(a.label);

function SteadyBar({ actions, style, count, steady }: { actions: readonly SelectAction[]; style?: StyleProp<ViewStyle>; count: number; steady: SteadySelect }) {
  const styles = useStyles();
  const { c } = useTheme();
  const { doneLabel, undoLabel, history, allLabel = 'Выбрать все', allSelected, onSelectAll, onClear } = steady;
  const setMenu = useStore.getState().setMenu;
  const enabled = (a: SelectAction) => count > 0 && (a.n === undefined || a.n > 0);
  const labelOf = (a: SelectAction) => (isUndo(a) ? undoLabel : doneLabel);

  const active = actions.filter((a) => !a.danger && enabled(a));
  const single = active[0];
  const mixed = active.length > 1;
  const danger = actions.find((a) => a.danger);
  const canDelete = !!danger && enabled(danger);

  const pickActions = [
    ...(onSelectAll && !(allSelected && count > 0) ? [{ label: allLabel, onPress: () => onSelectAll() }] : []),
    ...(onClear && count > 0 ? [{ label: 'Снять выделение', onPress: () => onClear() }] : []),
  ];
  const changeStatus = () => {
    if (mixed) {
      setMenu({
        title: 'Изменить статус',
        actions: active.map((a) => ({ label: `${labelOf(a)} · ${a.n ?? count}`, onPress: () => a.onPress?.() })),
      });
    } else single?.onPress?.();
  };
  const remove = () => {
    if (!danger || !canDelete) return;
    setMenu({
      title: 'Переместить в корзину?',
      actions: [{ label: `В корзину · ${danger.n ?? count}`, danger: true, onPress: () => danger.onPress?.() }],
    });
  };
  const undo = !mixed && (single ? isUndo(single) : !!history);
  const buttons = [
    { key: 'count', icon: 'dots' as const, label: `Выбрано ${count}`, color: c.accent, off: !pickActions.length, onPress: () => setMenu({ title: 'Выбор записей', actions: pickActions }) },
    { key: 'status', icon: undo ? ('undo' as const) : ('check' as const), label: mixed ? 'Изменить статус' : undo ? undoLabel : doneLabel, color: c.accent, off: !single, onPress: changeStatus },
    { key: 'delete', icon: 'trash' as const, label: 'Удалить', color: c.red, off: !canDelete, onPress: remove },
  ];
  return (
    <View style={[styles.steadyBar, { backgroundColor: c.panel, borderTopColor: c.hair }, style]}>
      {buttons.map((b) => (
        <Pressable
          key={b.key}
          accessibilityRole="button"
          accessibilityLabel={b.label}
          accessibilityState={{ disabled: b.off }}
          disabled={b.off}
          onPress={b.onPress}
          style={[styles.steadyButton, b.off && styles.off]}
        >
          <Icon name={b.icon} size={20} color={b.color} />
          <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.steadyText, { color: b.color }]}>{b.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Круг выбора в конце строки; order — номер выбора с 1; done — мини-галочка поверх круга, место не занимает */
export function SelectMark({ title, selected, order, done, onPress }: { title: string; selected: boolean; order?: number; done?: boolean; onPress?: () => void }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const fill = dark ? '#a6c9ff' : '#295fae';
  const ink = dark ? '#0d2345' : '#fff';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={selected && order ? `Снять выбор: ${title}, номер ${order}` : `Выбрать: ${title}`}
      accessibilityState={{ checked: selected, disabled: !onPress }}
      aria-checked={selected}
      disabled={!onPress}
      onPress={onPress}
      style={styles.mark}
    >
      <View style={styles.markBox}>
        <View style={[styles.circle, { borderColor: selected ? fill : c.muted, backgroundColor: selected ? fill : 'transparent' }]}>
          {selected && order ? (
            <Text maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.order, order > 99 && styles.orderSmall, { color: ink }]}>{order}</Text>
          ) : selected ? <Icon name="check" size={12} color={ink} /> : null}
        </View>
        {done ? (
          <View pointerEvents="none" style={[styles.mini, { backgroundColor: c.success, borderColor: c.bg }]}>
            <Icon name="check" size={8} color={c.bg} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export const SelectBar = memo(function SelectBar({ actions, onCancel, style, count, onMore, steady }: Props) {
  const styles = useStyles();
  const { c } = useTheme();
  const compact = count !== undefined;
  if (steady) return <SteadyBar actions={actions} style={style} count={count ?? 0} steady={steady} />;
  return (
    <View style={[styles.bar, style]}>
      {compact ? (
        <View accessible accessibilityLabel={`Выбрано: ${count}`} accessibilityLiveRegion="polite" style={styles.counter}>
          <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.countText, { color: c.text }]}>{count}</Text>
        </View>
      ) : (
      <Pressable accessibilityRole="button" accessibilityLabel="Выйти из выбора" onPress={onCancel} style={[styles.cancel, { borderColor: c.border, backgroundColor: c.alt }]}>
        <Icon name="close" size={16} color={c.text} />
      </Pressable>
      )}
      {actions.map((a) => {
        const off = a.n === 0 || count === 0;
        const label = normalCase(a.label);
        const color = a.danger ? c.red : c.text;
        return (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            accessibilityLabel={!compact && a.n ? `${label} ${a.n}` : label}
            accessibilityState={{ disabled: off }}
            disabled={off}
            onPress={a.onPress}
            style={[styles.button, compact ? styles.fit : styles.grow, { borderColor: a.danger ? c.red : c.border, backgroundColor: c.panel }, off && styles.off]}
          >
            <View style={[styles.content, compact && styles.contentFit]}>
              <Text maxFontSizeMultiplier={1.15} numberOfLines={compact ? 1 : undefined} style={[styles.text, { color }]}>{label}</Text>
              {!compact && a.n ? <Text maxFontSizeMultiplier={1.15} style={[styles.text, { color }]}>{a.n}</Text> : null}
            </View>
          </Pressable>
        );
      })}
      {compact && onMore ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Ещё" onPress={onMore} style={[styles.cancel, { backgroundColor: c.alt }]}>
          <Icon name="dots" size={16} color={c.text} />
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ nav, px, hit }) => StyleSheet.create({
  bar: { height: Math.max(40, nav + WIN.nav - 10), marginBottom: px(6), flexDirection: 'row', gap: px(6), alignItems: 'stretch' },
  cancel: { width: hit(44), borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  counter: { width: 36, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 21 },
  grow: { flex: 1 },
  // Ширина по тексту: три действия помещаются на экране 320
  fit: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  contentFit: { width: 'auto' },
  button: { minWidth: 0, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: px(2) },
  // Счётчик — отдельный элемент: при нехватке ширины целиком уходит на вторую строку
  content: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: px(3) },
  text: { maxWidth: '100%', fontFamily: fonts.sans500, fontSize: 11, lineHeight: 14, textAlign: 'center' },
  off: { opacity: 0.4 },
  steadyBar: { height: nav + WIN.nav, borderTopWidth: 1, flexDirection: 'row', alignItems: 'stretch' },
  steadyButton: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  steadyText: { maxWidth: '100%', fontFamily: fonts.sans400, fontSize: 12, lineHeight: 16, textAlign: 'center' },
  /** Та же зона, что у галочки ListRow */
  mark: { width: hit(S.rowAction), height: 44, marginRight: -3, alignItems: 'center', justifyContent: 'center' },
  markBox: { width: 22, height: 22 },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  order: { fontFamily: fonts.sans600, fontSize: 13, lineHeight: 16, letterSpacing: -0.25, fontVariant: ['tabular-nums'], textAlign: 'center' },
  /** Три цифры в 13 px шире круга */
  orderSmall: { fontSize: 10 },
  /** Внутри 13×13 с радиусом 3, вокруг обводка 2 px цвета фона */
  mini: { position: 'absolute', right: -9, bottom: -9, width: 17, height: 17, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
}));
