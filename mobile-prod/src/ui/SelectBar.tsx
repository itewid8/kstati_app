/**
 * Панель действий режима выбора на месте нижней навигации: ячейки со значком и подписью.
 * Недоступное действие бледное, опасное красное. Одна на все экраны с выбором.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useUiScale } from '@/ui/ScaledText';
import { useStore } from '@/lib/store';
import { Icon, type IconName } from './Icon';
import { fonts, size as S, radius, spacing, controlSize, navEdges } from './tokens';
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
  /** Сколько выбрано; 0 — действия недоступны */
  count?: number;
  /** Ячейка «Ещё» */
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
  return (
    <Cells style={style} cells={[
      { key: 'count', icon: 'dots', label: `Выбрано ${count}`, off: !pickActions.length, onPress: () => setMenu({ title: 'Выбор записей', actions: pickActions }) },
      { key: 'status', icon: undo ? 'undo' : 'check', label: mixed ? 'Изменить статус' : undo ? undoLabel : doneLabel, off: !single, onPress: changeStatus },
      { key: 'delete', icon: 'trash', label: 'Удалить', danger: true, off: !canDelete, onPress: remove },
    ]} />
  );
}

type Cell = { key: string; icon: IconName; label: string; off?: boolean; danger?: boolean; onPress?: () => void };

/** Полоса ячеек 64px в рамке: значок и подпись под ним */
function Cells({ cells, style, children }: { cells: readonly Cell[]; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const styles = useStyles();
  const { c } = useTheme();
  const scale = useUiScale();
  const tight = useWindowDimensions().width < 350 && cells.length > 3 && scale > 100;
  return (
    <View style={[styles.bar, { borderColor: c.border, backgroundColor: c.panel }, style, StyleSheet.flatten(style)?.position === 'absolute' && navEdges]}>
      {cells.map((b, i) => {
        const color = b.danger ? c.red : c.text;
        return (
          <Pressable
            key={b.key}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            accessibilityState={{ disabled: !!b.off }}
            disabled={b.off}
            onPress={b.onPress}
            style={[styles.cell, i > 0 && styles.next, { borderLeftColor: c.border }]}
          >
            <View style={[styles.face, b.off && styles.off]}>
              <Icon name={b.icon} size={20} color={color} />
              <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.label, tight && styles.tight, { color }]}>{b.label}</Text>
            </View>
          </Pressable>
        );
      })}
      {children}
    </View>
  );
}

/** Квадрат выбора на месте галочки; order — номер выбора с 1; done — мини-галочка поверх, место не занимает */
export function SelectMark({ title, selected, order, done, onPress }: { title: string; selected: boolean; order?: number; done?: boolean; onPress?: () => void }) {
  const styles = useStyles();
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
      <SelectBox selected={selected} order={order} done={done} />
    </Pressable>
  );
}

/** Сам квадрат 20×20: пустой, с номером или с галочкой */
export function SelectBox({ selected, order, done }: { selected: boolean; order?: number; done?: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={[styles.box, { borderColor: c.hairStrong }, selected && { backgroundColor: c.text }]}>
      {selected && order ? (
        <Text maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.order, order > 99 && styles.orderSmall, { color: c.bg }]}>{order}</Text>
      ) : selected ? <Icon name="check" size={13} color={c.bg} strokeWidth={3} /> : null}
      {done ? (
        <View pointerEvents="none" style={[styles.mini, { backgroundColor: c.success, borderColor: c.panel }]}>
          <Icon name="check" size={8} color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );
}

const iconOf = (a: SelectAction): IconName =>
  a.danger ? 'trash' : /копир/i.test(a.label) ? 'copy' : /тему|архив/i.test(a.label) ? 'folder' : /перенес/i.test(a.label) ? 'calendar' : isUndo(a) ? 'undo' : 'check';

export const SelectBar = memo(function SelectBar({ actions, style, count, onMore, steady }: Props) {
  const styles = useStyles();
  if (steady) return <SteadyBar actions={actions} style={style} count={count ?? 0} steady={steady} />;
  return (
    <Cells style={style} cells={[
      ...actions.map((a): Cell => ({ key: a.label, icon: iconOf(a), label: normalCase(a.label), danger: a.danger, off: a.n === 0 || count === 0, onPress: a.onPress })),
      ...(onMore ? [{ key: 'more', icon: 'dots' as const, label: 'Ещё', onPress: onMore }] : []),
    ]}>
      {/* Число выбранных стоит в шапке секции; здесь — объявление для чтения с экрана */}
      {count !== undefined ? <View accessible accessibilityLabel={`Выбрано: ${count}`} accessibilityLiveRegion="polite" pointerEvents="none" style={styles.live} /> : null}
    </Cells>
  );
});

const useStyles = createDensityStyles(({ nav, px, hit }) => StyleSheet.create({
  tight: { fontSize: 8.5, letterSpacing: 0 },
  /** Низ совпадает с нижней панелью, верх на 8 выше */
  bar: { height: nav + 8, flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  cell: { flex: 1, borderRadius: radius.control, minWidth: 0 },
  next: { borderLeftWidth: S.border },
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: px(spacing[6]), paddingHorizontal: spacing[2] },
  label: { fontFamily: fonts.mono500, fontSize: 10, lineHeight: 12, letterSpacing: 0.4, textTransform: 'uppercase' },
  off: { opacity: 0.4 },
  live: { position: 'absolute', width: 1, height: 1 },
  mark: { width: hit(S.checkTap), height: hit(S.checkTap), alignItems: 'center', justifyContent: 'center' },
  box: { flexShrink: 0, width: controlSize[20], height: controlSize[20], borderRadius: radius.mark, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  order: { fontFamily: fonts.mono600, fontSize: 11, lineHeight: 14 },
  orderSmall: { fontSize: 8 },
  mini: { position: 'absolute', right: -6, bottom: -6, width: controlSize[12], height: controlSize[12], borderRadius: radius.mark, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
}));
