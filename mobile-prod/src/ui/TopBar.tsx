import { createDensityStyles, useDensity } from '@/ui/density';
import { router } from 'expo-router';
import { FeedbackShortcut } from '@/ui/FeedbackShortcut';
import { memo, useContext, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { Text } from './ScaledText';
import { GroupBack, GroupReturn, groupHeaderTop } from './GroupReturn';
import { IconButton } from './IconButton';
import { Marquee } from './Marquee';
import { size as S, space, type as T } from './tokens';
import { useTheme } from './useTheme';
import { useDesktop } from './desktop';
import { SagGarland } from './winter/Winter';
import { WIN, WINTER } from './winter/season';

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
  | { kind: 'group'; label: string; onPress?: () => void }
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
  const winter = WINTER && !!snow;
  const { width } = useWindowDimensions();
  // Зимние мобильные Хочу, Смотреть, Заметки: кнопки по центру шапки barH, гирлянда под ними, как на Домой
  const winterList = winter && Platform.OS === 'web' && !desktop && snow === 'buttons' && lead.kind === 'group'
    && all.some((a) => a.key === 'feed') && all.some((a) => a.key === 'me');
  const barH = Math.max(44, px(width < 346 ? 47 : 51));
  // Отступ панели от safe area; экран уже задаёт top: insets.top + 24
  const fromGroup = useContext(GroupReturn) !== null && !desktop;
  const barOffset = fromGroup ? groupHeaderTop(width) + (44 - S.topBarHeight) / 2 : (barH - S.topBarHeight) / 2;
  // Пять кнопок в ряд: зазор меньше, иначе название группы не помещается
  const barTight = winterList || fromGroup || (!desktop && lead.kind === 'group' && all.some((a) => a.key === 'feed'));
  return (
    <View style={[styles.bar, style, (winterList || fromGroup) && { marginTop: barOffset - S.topBarTop - WIN.bar }, barTight && { gap: 3 }]}>
      {winter && !desktop ? <View pointerEvents="none" style={{ position: 'absolute', left: -px(space.side), top: winterList ? barH - 2 - barOffset : -24 }}>
        <SagGarland width={width} top={0} />
      </View> : null}
      {lead.kind === 'title' || lead.kind === 'group' ? <GroupBack /> : null}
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
          style={styles.group}
        >
          <Marquee style={[T.group, { flexShrink: 1 }, { color: c.text }]}>{lead.label}</Marquee>
          <View style={{ width: winterList ? 14 : 12, flexShrink: 0 }}>
            <Icon name="chevronDown" size={winterList ? 14 : 12} color={winterList ? c.muted : c.text} strokeWidth={2.5} />
          </View>
        </Pressable>
      ) : lead.kind === 'title' ? (
        <Marquee style={[T.barTitle, styles.flex, styles.titleTail, { color: c.text }]}>
          {lead.text}
        </Marquee>
      ) : lead.kind === 'back' && lead.onLabel ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${lead.labelHint ?? ''} ${lead.label}`.trim()} onPress={lead.onLabel} style={styles.group}>
          <Text numberOfLines={1} style={[T.group, { flexShrink: 1 }, { color: c.text }]}>{lead.label}</Text>
          <Icon name="chevronDown" size={14} color={c.muted} />
        </Pressable>
      ) : (
        <Marquee style={[lead.kind === 'back' ? T.backLabel : T.caption, styles.flex, { color: c.muted }]}>
          {lead.kind === 'caption' ? lead.text : lead.label}
        </Marquee>
      )}
      {after}
      {!desktop && actions.some(a=>a.key==='feed') && <>
        <FeedbackShortcut />
        <IconButton icon="search" accessibilityLabel="Поиск" onPress={()=>router.push('/search')} iconSize={winterList ? 20 : 19}/>
      </>}
      {actions.map(({ key, ...a }, k) => (
        <IconButton key={key} {...a} iconSize={winterList && key === 'feed' ? 20 : iconSize} snow={winter && !!a.letter ? 22 + k : undefined} />
      ))}
    </View>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  bar: { height: S.topBarHeight, flexDirection: 'row', alignItems: 'center', gap: px(space.barGap) },
  flex: { flex: 1 },
  /** Хвост последней буквы при отрицательном межбуквенном не срезается */
  titleTail: { paddingRight: px(2) },
  group: {
    flex: 1,
    height: S.topBarHeight,
    paddingRight: px(4),
    flexDirection: 'row',
    alignItems: 'center',
    gap: px(8),
  },
}));
