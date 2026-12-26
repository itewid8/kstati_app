import { createDensityStyles, useDensity } from '@/ui/density';
import { router } from 'expo-router';
import { FeedbackShortcut, FeedbackSlot } from '@/ui/FeedbackShortcut';
import { memo, useContext, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { scaleFont } from '@/lib/uiScale';
import { FontScaleProvider, Text } from './ScaledText';
import { GroupBack, GroupReturn } from './GroupReturn';
import { IconButton } from './IconButton';
import { Marquee } from './Marquee';
import { size as S, space, type as T, controlSize, spacing, radius } from './tokens';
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
  /** Выбор группы со стрелкой вниз */
  | { kind: 'group'; label: string; /** Имя для чтения с экрана */ name?: string; onPress?: () => void }
  /** Назад, тип записи и название группы */
  | { kind: 'back'; label: string; onBack?: () => void; /** Подпись нажимается: выбор темы */ onLabel?: () => void; labelHint?: string }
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
  const styles = useStyles();
  const { px } = useDensity();
  const { c } = useTheme();
  // На компьютере группа, лента и профиль — в боковой панели: здесь остаются кнопки самого экрана
  const desktop = useDesktop();
  const actions = desktop ? all.filter((a) => a.key !== 'feed' && a.key !== 'me') : all;
  const { width } = useWindowDimensions();
  const chrome = !desktop && actions.some((a) => a.key === 'feed');
  // Панель основной вкладки: боковые поля одинаковы на всех вкладках и не зависят от масштаба
  const fixedSide = chrome && lead.kind === 'group' && StyleSheet.flatten(style)?.position === 'absolute';
  const side = fixedSide ? space.side : px(space.side);
  const Feedback = useContext(FeedbackSlot);
  const fromGroup = useContext(GroupReturn) !== null && !desktop;
  const gap = width < 346 ? 4 : px(space.barGap);
  // Справа: поиск, отзыв (если включён) и кнопки экрана
  const buttons = actions.length + (chrome ? (Feedback ? 2 : 1) : 0);
  const winter = WINTER && !!snow && !desktop;
  const hooks = useMemo(() => {
    if (!winter || after || !buttons) return null;
    const bar = width - 2 * side;
    const step = S.iconButton + gap;
    const right0 = bar - buttons * step;
    const left0 = fromGroup ? S.iconButton + gap : 0;
    const rights = Array.from({ length: buttons }, (_, k) => right0 + (k + 1) * step);
    return { at: [left0, (left0 + right0) / 2, right0, ...rights], per: [2, 2, ...rights.map(() => 2)] };
  }, [winter, after, buttons, width, side, gap, fromGroup]);
  let cap = 22;
  return (
    // Панель общая для всех вкладок: шкала календаря на её текст не действует
    <FontScaleProvider value={scaleFont}>
      <View style={[styles.bar, style, fixedSide && { left: side, right: side }, { gap }]}>
        {lead.kind === 'title' || lead.kind === 'group' ? <GroupBack /> : null}
        {lead.kind === 'back' ? (
          <IconButton icon="back" accessibilityLabel="Назад" onPress={lead.onBack} iconSize={S.iconSmall} />
        ) : null}
        {lead.kind === 'group' && desktop ? (
          <View style={styles.flex} />
        ) : lead.kind === 'group' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lead.name ?? lead.label}
            onPress={lead.onPress}
            style={[styles.group, { borderColor: c.border, backgroundColor: c.panel }]}
          >
            <Marquee style={[T.group, { flexShrink: 1 }, { color: c.text }]}>{lead.label}</Marquee>
            <View style={{ width: controlSize[12], flexShrink: 0 }}>
              <Icon name="chevronDown" size={12} color={c.text} strokeWidth={2.5} />
            </View>
            {winter ? <SnowCap seed={21} inset={S.border} /> : null}
          </Pressable>
        ) : lead.kind === 'title' ? (
          <Marquee style={[T.barTitle, styles.flex, styles.titleTail, { color: c.text }]}>
            {lead.text}
          </Marquee>
        ) : lead.kind === 'back' && lead.onLabel ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${lead.labelHint ?? ''} ${lead.label}`.trim()} onPress={lead.onLabel} style={[styles.group, { borderColor: c.border, backgroundColor: c.panel }]}>
            <Text numberOfLines={1} style={[T.group, { flexShrink: 1 }, { color: c.text }]}>{lead.label}</Text>
            <Icon name="chevronDown" size={12} color={c.text} strokeWidth={2.5} />
          </Pressable>
        ) : (
          <Marquee style={[lead.kind === 'back' ? T.backLabel : T.caption, styles.flex, { color: c.muted }]}>
            {lead.kind === 'caption' ? lead.text : lead.label}
          </Marquee>
        )}
        {after}
        {chrome ? <>
          <IconButton icon="search" accessibilityLabel="Поиск" onPress={() => router.push('/search')} snow={winter ? cap++ : undefined} />
          <FeedbackShortcut snow={winter && Feedback ? cap++ : undefined} />
        </> : null}
        {actions.map(({ key, ...a }) => (
          <IconButton key={key} {...a} iconSize={iconSize} snow={winter ? cap++ : undefined} />
        ))}
        {hooks ? <Garland hooks={hooks.at} per={hooks.per} top={S.topBarHeight - 4} /> : null}
      </View>
    </FontScaleProvider>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: px(space.barGap) },
  flex: { flex: 1 },
  /** Хвост последней буквы при отрицательном межбуквенном не срезается */
  titleTail: { paddingRight: px(spacing[2]) },
  group: {
    flex: 1,
    minWidth: 0,
    height: S.topBarHeight,
    borderRadius: radius.control,
    borderWidth: S.border,
    paddingHorizontal: px(space.groupPad),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: px(space.groupGap),
  },
}));
