/**
 * Цвет и символ: квадрат-превью, цвет («Авто», семь цветов палитры, свой — полосой спектра), символ на квадрате.
 * Ничего не сохраняется, пока не нажата СОХРАНИТЬ. Презентационный экран: черновик — пропсами.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { hexHue, hueHex } from '@/lib/personColors';
import { PERSON_COLORS, type Gender, type PaletteKey, type PersonColor } from '@/lib/types';
import { Icon, SectionBox, fonts, size as S, useTheme } from '@/ui';
import { AccountPage, type PageInsets } from './components/AccountPage';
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
  checking: 'Проверка…',
  free: 'Свободен',
  taken: 'Занят',
  invalid: 'Не подходит',
};

type GenderKey = Gender | 'none';

const GENDERS: Option<GenderKey>[] = [
  { key: 'm', label: 'Мужской' },
  { key: 'f', label: 'Женский' },
  { key: 'none', label: 'Не указан' },
];

const THUMB = 22;
const HUES = [0, 60, 120, 180, 240, 300, 360];
/** «Авто» (null) и семь цветов: два ряда по четыре */
const SWATCHES: (PaletteKey | null)[] = [null, ...PERSON_COLORS];
const SWATCH_ROWS = [SWATCHES.slice(0, 4), SWATCHES.slice(4)];

const upper = (s: string) => s.toLocaleUpperCase('ru-RU');
const firstLetter = (name: string) => upper(Array.from(name.trim())[0] ?? '?');

/* ---------- Группа формы: заголовок, подсказка справа, содержимое ---------- */

type GroupProps = {
  title: string;
  hint?: string;
  /** Скруглить поле ввода внутри */
  boxed?: boolean;
  footer?: ReactNode;
  children: ReactNode;
};

function Group({ title, hint, boxed = false, footer, children }: GroupProps) {
  const styles = useStyles();
  const { c } = useTheme();
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Text style={[styles.groupTitle, { color: c.text }]}>{title}</Text>
        {hint ? (
          <Text numberOfLines={1} style={[styles.groupHint, { color: c.text }]}>
            {hint}
          </Text>
        ) : null}
      </View>
      {boxed ? <View style={styles.fieldBox}>{children}</View> : children}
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
  } = props;
  const { c, person } = useTheme();
  const [dragHue, setDragHue] = useState<number | null>(null);
  const custom = color?.startsWith('#') ? color : null;
  const shown: PersonColor = dragHue !== null ? hueHex(dragHue) : (color ?? autoColor);
  const letter = symbol.trim() ? upper(symbol.trim()) : firstLetter(name);
  const pick = busy ? undefined : onPickColor;
  const colorLabel =
    dragHue !== null || custom ? 'Свой оттенок' : color === null ? 'Авто' : COLOR_NAME[color as PaletteKey];

  const square = (
    <View
      accessible
      accessibilityLabel={`Иконка: ${letter}`}
      style={[styles.preview, personal && styles.previewSmall]}
    >
      <View style={[StyleSheet.absoluteFill, styles.tint, { backgroundColor: person(shown) }]} />
      <Text numberOfLines={1} style={[styles.letter, personal && styles.letterSmall, { color: c.text }]}>
        {letter}
      </Text>
    </View>
  );

  const page = (
    <AccountPage
      caption={personal ? 'Профиль' : 'ПРОФИЛЬ'}
      title={personal ? 'Личные данные' : 'Иконка'}
      insets={insets}
      pinned={personal ? (<View style={[styles.pinned, { borderColor: c.border }]}>
        <View style={styles.pinnedRow}>
          {square}
          <View style={styles.pinnedText}>
            <Text numberOfLines={1} style={[styles.pinnedName, { color: c.text }]}>
              {name.trim() || 'Имя'}
            </Text>
            {personal.nick ? (
              <Text numberOfLines={1} style={[styles.pinnedNick, { color: c.text }]}>
                @{personal.nick}
              </Text>
            ) : null}
          </View>
        </View>
        {error ? <ErrorLine text={error} /> : null}
      </View>) : null}
      onBack={onBack}
      save={{ canSave, busy, onCancel, onSave }}
    >
      {personal ? (
        <>
          <Group title="Имя" boxed>
            <Field
              framed
              value={name}
              onChangeText={personal.onChangeName}
              placeholder="Имя"
              accessibilityLabel="Имя"
              autoComplete="name"
              textContentType="givenName"
              maxLength={40}
              editable={!busy}
              returnKeyType="done"
            />
          </Group>
          <Group
            title="Никнейм"
            hint={NICK_STATE[personal.nickState] ?? 'Необязательно'}
            boxed
            footer={<ErrorLine text={personal.nickError} />}
          >
            <Field
              framed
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
              invalid={personal.nickState === 'taken' || personal.nickState === 'invalid'}
              returnKeyType="done"
            />
          </Group>
          <SectionBox title="Пол">
            <OptionGrid
              options={GENDERS}
              value={personal.gender ?? 'none'}
              onChange={busy ? undefined : (key: GenderKey) => personal.onChangeGender(key === 'none' ? null : key)}
            />
          </SectionBox>
          <View style={[styles.divider, { backgroundColor: c.border }]} />
          <Text accessibilityRole="header" style={[styles.avatarTitle, { color: c.text }]}>
            Аватар
          </Text>
        </>
      ) : (
        <View style={styles.identity}>
          {square}
          <Text style={[styles.name, { color: c.text }]}>{name}</Text>
        </View>
      )}

      <Group title="Символ" hint="Инициалы или эмодзи" boxed>
        <Field
          framed
          value={symbol}
          onChangeText={onChangeSymbol}
          placeholder="Первая буква имени"
          accessibilityLabel="Символ"
          maxLength={16}
          autoCorrect={false}
          editable={!busy}
          returnKeyType="done"
        />
      </Group>

      <Group title="Цвет" hint={colorLabel}>
        <View accessibilityRole="radiogroup" style={styles.swatches}>
          {SWATCH_ROWS.map((row, index) => (
            <View key={index} style={styles.swatchRow}>
              {row.map((key) => {
                const on = color === key;
                return (
                  <Pressable
                    key={key ?? 'auto'}
                    accessibilityRole="radio"
                    accessibilityLabel={key === null ? 'Авто' : COLOR_NAME[key]}
                    accessibilityState={{ selected: on, checked: on }} aria-checked={on}
                    onPress={pick ? () => pick(key) : undefined}
                    style={styles.swatch}
                  >
                    <View style={[StyleSheet.absoluteFill, styles.tint, { backgroundColor: person(key ?? autoColor) }]} />
                    {on ? <Icon name="check" size={14} color={c.text} strokeWidth={3} /> : null}
                    {key === null ? (
                      <Text numberOfLines={1} style={[styles.autoText, { color: c.text }]}>
                        Авто
                      </Text>
                    ) : on ? null : (
                      <View style={[styles.dot, { backgroundColor: person(key) }]} />
                    )}
                    {on ? (
                      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring, { borderColor: c.text }]} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <View style={styles.hueRow}>
          <Text style={[styles.hueLabel, { color: c.text }]}>Свой оттенок</Text>
          <Spectrum hue={dragHue ?? hexHue(person(shown))} onDrag={setDragHue} onPick={pick} />
        </View>
      </Group>

      {personal ? null : <ErrorLine text={error} />}
    </AccountPage>
  );

  return page;
});

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({

  pinned: { paddingHorizontal: px(12), paddingVertical: px(8), gap: px(6), borderBottomWidth: S.border },
  pinnedRow: { flexDirection: 'row', alignItems: 'center', gap: px(10) },
  pinnedText: { flex: 1, minWidth: 0 },
  pinnedName: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 22, letterSpacing: -0.6 },
  pinnedNick: { fontFamily: fonts.sans600, fontSize: 12, lineHeight: 16, opacity: 0.7 },
  previewSmall: { width: 60, height: hit(60) },
  letterSmall: { fontSize: 26, letterSpacing: -1 },
  tint: { opacity: 0.22 },
  group: { marginBottom: px(12) },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: px(8), marginBottom: px(6) },
  groupTitle: { fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18 },
  groupHint: { flexShrink: 1, fontFamily: fonts.sans600, fontSize: 12, lineHeight: 16, opacity: 0.6, textAlign: 'right' },
  fieldBox: { borderRadius: 8, overflow: 'hidden' },
  divider: { height: S.border, marginTop: px(12), marginBottom: px(12) },
  avatarTitle: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 22, letterSpacing: -0.6, marginBottom: px(8) },
  identity: { flexDirection: 'row', alignItems: 'center', gap: px(12), marginBottom: px(6) },
  preview: { width: 64, height: hit(64), borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: fonts.sans600, fontSize: 30, letterSpacing: -1.2 },
  name: { flex: 1, fontFamily: fonts.sans600, fontSize: 32, lineHeight: 34, letterSpacing: -1.6 },
  swatches: { gap: px(8) },
  swatchRow: { flexDirection: 'row', gap: px(8) },
  swatch: {
    flex: 1,
    minWidth: 0,
    height: hit(44),
    borderRadius: 8,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: px(4),
  },
  autoText: { fontFamily: fonts.sans600, fontSize: 13, lineHeight: 18 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  ring: { borderWidth: 2, borderRadius: 8 },
  hueRow: { flexDirection: 'row', alignItems: 'center', gap: px(12), marginTop: px(4) },
  hueLabel: { flexShrink: 0, fontFamily: fonts.sans600, fontSize: 13, lineHeight: 18 },
  /** Зона касания 44, сама полоска тонкая */
  stripZone: { flex: 1, minWidth: 0, height: hit(44), justifyContent: 'center' },
  strip: { height: 10, borderRadius: 5, overflow: 'hidden' },
  thumb: {
    position: 'absolute',
    top: (44 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
}));
