/**
 * Цвет и символ: квадрат-превью, цвет («Авто», семь цветов палитры, свой — полосой спектра), символ на квадрате.
 * Ничего не сохраняется, пока не нажата СОХРАНИТЬ. Презентационный экран: черновик — пропсами.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { graphemes, previewSymbol } from '@/adapters/account/avatar';
import { hexHue, hueHex } from '@/lib/personColors';
import { PERSON_COLORS, type Gender, type PaletteKey, type PersonColor } from '@/lib/types';
import { Icon, fonts, useTheme } from '@/ui';
import { AccountPage, type PageInsets } from './components/AccountPage';
import { AccountDialog } from './components/AccountDialog';
import { avatarTone, profileColor } from './components/avatarTone';
import { ErrorLine } from './components/ErrorLine';
import { Field } from './components/Field';
import { OptionGrid, type Option } from './components/OptionGrid';
import type { NickState } from './EditFieldScreen';

/** Поля «Личных данных»; имя — общее с превью */
export type PersonalFields = {
  /** Без «@» */
  nick: string;
  gender: Gender | null;
  nickState: NickState;
  nickError?: string | null;
  onChangeName: (name: string) => void;
  onChangeNick: (nick: string) => void;
  onChangeGender: (gender: Gender | null) => void;
};

/** Действия панели «Сохранить изменения?» */
export type LeaveActions = {
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
};

export type AvatarScreenProps = {
  name: string;
  /** Задано — экран «Личные данные» с закреплённым превью; нет — только иконка */
  personal?: PersonalFields;
  /** Цвет черновика; null — «Авто» (подбирается по группам) */
  color: PersonColor | null;
  /** Каким будет «Авто» */
  autoColor: PersonColor;
  /** Символ черновика; пусто — первая буква имени */
  symbol: string;
  symbolInvalid?: boolean;
  /** Задано — открыто подтверждение выхода */
  leave?: LeaveActions;
  canSave: boolean;
  busy?: boolean;
  error?: string | null;
  insets?: PageInsets;

  onBack?: () => void;
  onPickColor?: (color: PersonColor | null) => void;
  onChangeSymbol?: (symbol: string) => void;
  onCancel?: () => void;
  onSave?: () => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

const COLOR_NAME: Record<PaletteKey, string> = {
  blue: 'Синий',
  pink: 'Розовый',
  green: 'Зелёный',
  yellow: 'Жёлтый',
  orange: 'Оранжевый',
  violet: 'Фиолетовый',
  teal: 'Бирюзовый',
};

const NICK_STATE: Record<NickState, string | undefined> = {
  same: undefined,
  empty: undefined,
  checking: 'Проверяем…',
  free: 'Свободен',
  taken: 'Уже занят',
  invalid: 'Проверьте формат',
};

type GenderKey = Gender | 'none';

const GENDERS: Option<GenderKey>[] = [
  { key: 'm', label: 'Мужской' },
  { key: 'f', label: 'Женский' },
  { key: 'none', label: 'Не указан' },
];

const THUMB = 24;
/** До этой ширины окна — узкий вариант макета */
const NARROW_WIDTH = 365;
const HUES = [0, 60, 120, 180, 240, 300, 360];
/** «Авто» (null) и семь цветов: два ряда по четыре */
const SWATCHES: (PaletteKey | null)[] = [null, ...PERSON_COLORS];
const SWATCH_ROWS = [SWATCHES.slice(0, 4), SWATCHES.slice(4)];

const useNarrow = () => useWindowDimensions().width <= NARROW_WIDTH;

/* ---------- Группа формы: заголовок, подсказка справа, содержимое ---------- */

type GroupProps = {
  title: string;
  hint?: string;
  /** По умолчанию приглушённый */
  hintColor?: string;
  /** Последняя перед разделителем: отступ задаёт он */
  last?: boolean;
  footer?: ReactNode;
  children: ReactNode;
};

function Group({ title, hint, hintColor, last = false, footer, children }: GroupProps) {
  const styles = useStyles();
  const narrow = useNarrow();
  const { c } = useTheme();
  return (
    <View style={[styles.group, narrow && styles.groupNarrow, last && styles.groupLast]}>
      <View style={[styles.groupHead, narrow && styles.groupHeadNarrow]}>
        <Text style={[styles.groupTitle, { color: c.text }]}>{title}</Text>
        {hint ? (
          <Text numberOfLines={1} style={[styles.groupHint, { color: hintColor ?? c.muted }]}>
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
      {footer}
    </View>
  );
}

/* ---------- Полоса спектра: провести пальцем — свой цвет ---------- */

type SpectrumProps = {
  /** Оттенок своего цвета (бегунок); null — свой цвет не выбран */
  hue: number | null;
  /** Пока палец на полосе — оттенок под ним */
  onDrag: (hue: number | null) => void;
  onPick?: (color: PersonColor) => void;
};

const Spectrum = memo(function Spectrum({ hue, onDrag, onPick }: SpectrumProps) {
  const styles = useStyles();
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const gesture = useMemo(() => {
    const hueAt = (x: number) => Math.max(0, Math.min(359, (x / Math.max(1, width)) * 360));
    return Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .onBegin((e) => onDrag(hueAt(e.x)))
      .onUpdate((e) => onDrag(hueAt(e.x)))
      .onEnd((e) => {
        onDrag(null);
        onPick?.(hueHex(hueAt(e.x)));
      })
      .onFinalize(() => onDrag(null));
  }, [width, onDrag, onPick]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Свой цвет"
        onLayout={onLayout}
        style={styles.stripZone}
      >
        <View pointerEvents="none" style={styles.strip}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="kstatiSpectrum" x1="0" y1="0" x2="1" y2="0">
                {HUES.map((h) => (
                  <Stop key={h} offset={h / 360} stopColor={hueHex(h % 360)} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#kstatiSpectrum)" />
          </Svg>
        </View>
        {width > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                left: Math.max(0, Math.min(width - THUMB, ((hue ?? 0) / 360) * width - THUMB / 2)),
                backgroundColor: hueHex(hue ?? 0),
                borderColor: c.bg,
              },
            ]}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
});

/* ---------- Экран ---------- */

export const AvatarScreen = memo(function AvatarScreen(props: AvatarScreenProps) {
  const styles = useStyles();
  const {
    name,
    personal,
    color,
    autoColor,
    symbol,
    canSave,
    busy = false,
    error,
    insets = NO_INSETS,
    onBack,
    onPickColor,
    onChangeSymbol,
    onCancel,
    onSave,
    symbolInvalid = false,
    leave,
  } = props;
  const { c, dark } = useTheme();
  const narrow = useNarrow();
  const [dragHue, setDragHue] = useState<number | null>(null);
  const custom = color?.startsWith('#') ? color : null;
  const shown: PersonColor = dragHue !== null ? hueHex(dragHue) : (color ?? autoColor);
  const letter = previewSymbol(symbol, name);
  const noName = !name.trim();
  const nickBad = personal?.nickState === 'taken' || personal?.nickState === 'invalid';
  const shownTone = avatarTone(profileColor(shown), c);
  const multi = graphemes(letter).length > 1;
  const pick = busy ? undefined : onPickColor;
  const colorLabel =
    dragHue !== null || custom ? 'Свой оттенок' : color === null ? 'Автоматически' : COLOR_NAME[color as PaletteKey];

  const square = (
    <View
      accessible
      accessibilityLabel={`Иконка: ${letter}`}
      style={[
        styles.preview,
        personal && styles.previewSmall,
        personal && narrow && styles.previewSmallNarrow,
        { backgroundColor: shownTone.fill },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.letter,
          personal && styles.letterSmall,
          personal && narrow && styles.letterSmallNarrow,
          personal && multi && (narrow ? styles.letterMultiNarrow : styles.letterMulti),
          { color: shownTone.ink },
        ]}
      >
        {letter}
      </Text>
    </View>
  );

  const page = (
    <AccountPage
      caption={'Профиль'}
      title={personal ? 'Личные данные' : 'Иконка'}
      insets={insets}
      pinned={personal ? (<View style={[styles.pinned, narrow && styles.pinnedNarrow, { borderBottomColor: c.hair }]}>
        <View style={[styles.pinnedRow, narrow && styles.pinnedRowNarrow]}>
          {square}
          <View style={styles.pinnedText}>
            <Text numberOfLines={2} style={[styles.pinnedName, narrow && styles.pinnedNameNarrow, { color: c.text }]}>
              {name.trim() || 'Имя'}
            </Text>
            <Text numberOfLines={1} style={[styles.pinnedNick, narrow && styles.pinnedNickNarrow, { color: c.muted }]}>
              {personal.nick ? `@${personal.nick}` : 'Без никнейма'}
            </Text>
          </View>
        </View>
        {error ? <ErrorLine text={error} /> : null}
      </View>) : null}
      onBack={onBack}
      save={{ canSave, busy, onCancel, onSave }}
    >
      {personal ? (
        <>
          <Group
            title="Имя"
            hint={noName ? 'Введите имя' : name.length > 30 ? `${name.length} / 40` : undefined}
            hintColor={noName ? c.red : undefined}
          >
            <Field
              framed
              personal
              value={name}
              onChangeText={personal.onChangeName}
              placeholder="Имя"
              accessibilityLabel="Имя"
              autoComplete="name"
              textContentType="givenName"
              maxLength={40}
              invalid={noName}
              editable={!busy}
              returnKeyType="done"
            />
          </Group>
          <Group
            title="Никнейм"
            hint={NICK_STATE[personal.nickState] ?? 'Необязательно'}
            hintColor={nickBad ? c.red : personal.nickState === 'free' ? c.success : undefined}
            footer={<ErrorLine text={personal.nickError} />}
          >
            <Field
              framed
              personal
              value={personal.nick}
              onChangeText={personal.onChangeNick}
              prefix="@"
              placeholder="Никнейм"
              accessibilityLabel="Никнейм"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="nickname"
              maxLength={20}
              editable={!busy}
              invalid={nickBad}
              returnKeyType="done"
            />
          </Group>
          <Group title="Пол" last>
            <OptionGrid
              options={GENDERS}
              value={personal.gender ?? 'none'}
              onChange={busy ? undefined : (key: GenderKey) => personal.onChangeGender(key === 'none' ? null : key)}
            />
          </Group>
          <View style={[styles.divider, narrow && styles.dividerNarrow, { backgroundColor: c.hair }]} />
          <Text
            accessibilityRole="header"
            style={[styles.avatarTitle, narrow && styles.avatarTitleNarrow, { color: c.text }]}
          >
            Аватар
          </Text>
        </>
      ) : (
        <View style={styles.identity}>
          {square}
          <Text style={[styles.name, { color: c.text }]}>{name}</Text>
        </View>
      )}

      <Group
        title="Символ"
        hint={symbolInvalid ? 'Один знак или две буквы' : 'Инициалы или эмодзи'}
        hintColor={symbolInvalid ? c.red : undefined}
      >
        <Field
          framed
          personal
          value={symbol}
          onChangeText={onChangeSymbol}
          placeholder="Первая буква имени"
          accessibilityLabel="Символ"
          maxLength={16}
          invalid={symbolInvalid}
          autoCorrect={false}
          editable={!busy}
          returnKeyType="done"
        />
      </Group>

      <Group title="Цвет" hint={colorLabel}>
        <View accessibilityRole="radiogroup" style={[styles.swatches, { marginTop: narrow ? 0 : 2 }, narrow && styles.swatchesNarrow]}>
          {SWATCH_ROWS.map((row, index) => (
            <View key={index} style={[styles.swatchRow, narrow && styles.swatchesNarrow]}>
              {row.map((key) => {
                const on = color === key;
                const tone = key === null ? { fill: dark ? '#2c2e2e' : '#e7e7e0', ink: c.text } : avatarTone(profileColor(key), c);
                return (
                  <Pressable
                    key={key ?? 'auto'}
                    accessibilityRole="radio"
                    accessibilityLabel={key === null ? 'Авто' : COLOR_NAME[key]}
                    accessibilityState={{ selected: on, checked: on }} aria-checked={on}
                    onPress={pick ? () => pick(key) : undefined}
                    style={[styles.swatch, { backgroundColor: tone.fill }]}
                  >
                    {on ? <Icon name="check" size={18} color={tone.ink} strokeWidth={3} /> : null}
                    {key === null ? (
                      <Text numberOfLines={1} style={[styles.autoText, narrow && styles.smallTextNarrow, { color: tone.ink }]}>
                        Авто
                      </Text>
                    ) : on ? null : (
                      <View style={[styles.dot, { backgroundColor: profileColor(key) }]} />
                    )}
                    {on ? (
                      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring, { borderColor: tone.ink }]} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <View style={[styles.hueRow, narrow && { gap: 11, marginTop: 6 }]}>
          <Text style={[styles.hueLabel, narrow && styles.smallTextNarrow, { color: c.text }]}>Свой оттенок</Text>
          <Spectrum hue={dragHue ?? hexHue(profileColor(shown))} onDrag={setDragHue} onPick={pick} />
        </View>
      </Group>

      {personal ? null : <ErrorLine text={error} />}
    </AccountPage>
  );

  return (
    <>
      {page}
      {leave ? <AccountDialog mode="changes" {...leave} canSave={canSave} bottom={insets.bottom} /> : null}
    </>
  );
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({

  pinned: { marginHorizontal: px(18), paddingTop: px(9), paddingBottom: px(16), gap: px(6), borderBottomWidth: 1 },
  pinnedNarrow: { marginHorizontal: px(13), paddingTop: px(6), paddingBottom: px(10) },
  pinnedRow: { flexDirection: 'row', alignItems: 'center', gap: px(14) },
  pinnedRowNarrow: { gap: px(12) },
  pinnedText: { flex: 1, minWidth: 0, gap: px(4) },
  pinnedName: { fontFamily: fonts.sans600, fontSize: 20, lineHeight: 23, letterSpacing: -0.5 },
  pinnedNameNarrow: { fontSize: 18, lineHeight: 21 },
  pinnedNick: { fontFamily: fonts.sans500, fontSize: 13, lineHeight: 16 },
  pinnedNickNarrow: { fontSize: 12, lineHeight: 15 },
  previewSmall: { width: px(60), height: px(60), borderRadius: 8 },
  previewSmallNarrow: { width: px(48), height: px(48) },
  letterSmall: { fontSize: 28, lineHeight: 34, letterSpacing: -1 },
  letterSmallNarrow: { fontSize: 23, lineHeight: 27 },
  letterMulti: { fontSize: 22, lineHeight: 27 },
  letterMultiNarrow: { fontSize: 17, lineHeight: 21 },
  group: { marginBottom: px(14) },
  groupNarrow: { marginBottom: px(9) },
  groupLast: { marginBottom: 0 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(5), marginBottom: px(6) },
  groupHeadNarrow: { marginBottom: px(4) },
  groupTitle: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 20, letterSpacing: -0.2 },
  groupHint: { flexShrink: 1, fontFamily: fonts.sans500, fontSize: 12.5, lineHeight: 17, textAlign: 'right' },
  divider: { height: 1, marginTop: px(20), marginBottom: px(18) },
  dividerNarrow: { marginTop: px(12), marginBottom: px(11) },
  avatarTitle: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 23, letterSpacing: -0.5, marginBottom: px(10) },
  avatarTitleNarrow: { marginBottom: px(6) },
  identity: { flexDirection: 'row', alignItems: 'center', gap: px(12), marginBottom: px(6) },
  preview: { width: 64, height: hit(64), borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: fonts.sans600, fontSize: 30, letterSpacing: -1.2 },
  name: { flex: 1, fontFamily: fonts.sans600, fontSize: 32, lineHeight: 34, letterSpacing: -1.6 },
  swatches: { gap: px(8) },
  swatchesNarrow: { gap: px(6) },
  swatchRow: { flexDirection: 'row', gap: px(8) },
  swatch: {
    flex: 1,
    minWidth: 0,
    height: hit(44),
    borderRadius: 7,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: px(4),
  },
  autoText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  smallTextNarrow: { fontSize: 13 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  ring: { borderWidth: 2, borderRadius: 7 },
  hueRow: { minHeight: hit(44), flexDirection: 'row', alignItems: 'center', gap: px(15), marginTop: px(10) },
  hueLabel: { flexShrink: 0, fontFamily: fonts.sans500, fontSize: 14, lineHeight: 18 },
  /** Зона касания 44, сама полоска тонкая */
  stripZone: { flex: 1, minWidth: 0, height: hit(44), justifyContent: 'center' },
  strip: { height: 9, borderRadius: 4.5, overflow: 'hidden' },
  thumb: {
    position: 'absolute',
    top: '50%',
    marginTop: -THUMB / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.17,
    shadowRadius: 1,
    shadowOffset: { width: 0, height: 0 },
  },
}));
