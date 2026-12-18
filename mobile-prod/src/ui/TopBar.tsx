import { memo, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Marquee } from './Marquee';
import { size as S, space, type as T } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';
import { Garland, SnowCap } from './winter/Winter';
import { WINTER } from './winter/season';

export type TopBarAction = {
  key: string;
  accessibilityLabel: string;
  onPress?: () => void;
  icon?: IconName;
  letter?: string;
  fill?: string;
  ink?: string;
  badge?: boolean;
};

type Lead =
  /** Подпись слева «ВИШЛИСТЫ · 4 ЧЕЛОВЕКА» */
  | { kind: 'caption'; text: string }
  /** Выбор группы «МЫ С КАРИНОЙ ⌄» */
  | { kind: 'group'; label: string; onPress?: () => void }
  /** Назад + подпись «ДЕЛО · МЫ С КАРИНОЙ» */
  | { kind: 'back'; label: string; onBack?: () => void }
  /** Название экрана крупно — вместо отдельной строки заголовка (Заметки, Хочу) */
  | { kind: 'title'; text: string };

type Props = {
  lead: Lead;
  /** Между подписью (группой) и кнопками — переключатель «список / календарь» */
  after?: ReactNode;
  actions?: TopBarAction[];
  iconSize?: number;
  /**
   * Зимой (веб): сугробы на кнопках и гирлянда под ними. full — гирлянда от левого края выбора группы до последней кнопки,
   * buttons — только под кнопками справа
   */
  snow?: 'full' | 'buttons';
  style?: StyleProp<ViewStyle>;
};

/** Верхняя панель: 40px, кнопки 40×40 через 8px */
export const TopBar = memo(function TopBar({ lead, after, actions: all = [], iconSize = S.icon, snow, style }: Props) {
  const { c } = useTheme();
  // На компьютере группа, лента и профиль — в боковой панели: здесь остаются кнопки самого экрана
  const desktop = useDesktop();
  const actions = desktop ? all.filter((a) => a.key !== 'feed' && a.key !== 'me') : all;
  const winter = WINTER && !!snow;
  const [barW, setBarW] = useState(0);
  // Точки крепления гирлянды — нижние углы кнопок (как в макете «Зима в Кстати»)
  const garland = useMemo(() => {
    const n = actions.length;
    if (!winter || desktop || after || !barW || !n) return null;
    const step = S.iconButton + space.barGap;
    const right0 = barW - n * step;
    const rights = actions.map((_, k) => right0 + (k + 1) * step);
    if (snow === 'full' && lead.kind === 'group') {
      return { hooks: [0, right0 / 2, right0, ...rights], per: [3, 3, ...rights.map(() => 2)] };
    }
    const hooks = rights.flatMap((r) => [r - S.iconButton, r]);
    return { hooks, per: hooks.slice(1).map((_, i) => (i % 2 ? 0 : 2)) };
  }, [winter, desktop, after, barW, actions, snow, lead.kind]);
  return (
    <View style={[styles.bar, style]} onLayout={winter ? (e) => setBarW(e.nativeEvent.layout.width) : undefined}>
      {lead.kind === 'back' ? (
        <IconButton icon="back" accessibilityLabel="Назад" onPress={lead.onBack} iconSize={S.iconSmall} />
      ) : null}
      {lead.kind === 'group' && desktop ? (
        <View style={styles.flex} />
      ) : lead.kind === 'group' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={lead.label}
          onPress={lead.onPress}
          style={[styles.group, { borderColor: c.border, backgroundColor: c.panel }]}
        >
          <Marquee style={[T.group, styles.flex, { color: c.text }]}>{lead.label}</Marquee>
          <Icon name="chevronDown" size={12} color={c.text} strokeWidth={2.5} />
          {winter ? <SnowCap seed={21} inset={S.border} /> : null}
        </Pressable>
      ) : lead.kind === 'title' ? (
        <Marquee style={[T.barTitle, styles.flex, styles.titleTail, { color: c.text }]}>
          {lead.text}
        </Marquee>
      ) : (
        <Marquee style={[lead.kind === 'back' ? T.backLabel : T.caption, styles.flex, { color: c.muted }]}>
          {lead.kind === 'caption' ? lead.text : lead.label}
        </Marquee>
      )}
      {after}
      {actions.map(({ key, ...a }, k) => (
        <IconButton key={key} {...a} iconSize={iconSize} snow={winter ? 22 + k : undefined} />
      ))}
      {garland ? <Garland hooks={garland.hooks} per={garland.per} top={S.topBarHeight - 4} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: space.barGap },
  flex: { flex: 1 },
  /** Хвост последней буквы при отрицательном межбуквенном не срезается */
  titleTail: { paddingRight: 2 },
  group: {
    flex: 1,
    height: S.topBarHeight,
    borderWidth: S.border,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
