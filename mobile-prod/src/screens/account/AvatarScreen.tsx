/**
 * Цвет и символ: квадрат-превью, цвет («Авто», семь цветов палитры, свой — полосой спектра), символ на квадрате.
 * Ничего не сохраняется, пока не нажата СОХРАНИТЬ. Презентационный экран: черновик — пропсами.
 */
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { hexHue, hueHex } from '@/lib/personColors';
import { PERSON_COLORS, type Gender, type PaletteKey, type PersonColor } from '@/lib/types';
import { Icon, SectionBox, fonts, size as S, useTheme } from '@/ui';
import { AccountPage, type PageInsets } from './components/AccountPage';
import { accountText, gridColumn } from './components/accountTheme';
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
  checking: 'ПРОВЕРКА…',
  free: 'Свободен',
  taken: 'Занят',
  invalid: 'НЕ ПОДХОДИТ',
};

type GenderKey = Gender | 'none';

const GENDERS: Option<GenderKey>[] = [
  { key: 'm', label: 'Мужской' },
  { key: 'f', label: 'Женский' },
  { key: 'none', label: 'Не указан' },
];

const STRIP = 32;
const HUES = [0, 60, 120, 180, 240, 300, 360];
const CELL = gridColumn(PERSON_COLORS.length + 1);

const upper = (s: string) => s.toLocaleUpperCase('ru-RU');
const firstLetter = (name: string) => upper(Array.from(name.trim())[0] ?? '?');

/* ---------- Полоса спектра: провести пальцем — свой цвет ---------- */

type SpectrumProps = {
  /** Оттенок своего цвета (бегунок); null — свой цвет не выбран */
  hue: number | null;
  /** Пока палец на полосе — оттенок под ним */
  onDrag: (hue: number | null) => void;
  onPick?: (color: PersonColor) => void;
};

const Spectrum = memo(function Spectrum({ hue, onDrag, onPick }: SpectrumProps) {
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
        style={[styles.strip, { borderColor: c.border }]}
      >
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
        {hue !== null && width > 0 ? (
          <View pointerEvents="none" style={[styles.thumb, { left: (hue / 360) * width - 3, backgroundColor: c.text, borderColor: c.bg }]} />
        ) : null}
      </View>
    </GestureDetector>
  );
});

/* ---------- Экран ---------- */

export const AvatarScreen = memo(function AvatarScreen(props: AvatarScreenProps) {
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
  const { c, person, personInk } = useTheme();
  const [dragHue, setDragHue] = useState<number | null>(null);
  const custom = color?.startsWith('#') ? color : null;
  const shown: PersonColor = dragHue !== null ? hueHex(dragHue) : (color ?? autoColor);
  const letter = symbol.trim() ? upper(symbol.trim()) : firstLetter(name);
  const pick = busy ? undefined : onPickColor;

  const square = (
    <View
      accessible
      accessibilityLabel={`Иконка: ${letter}`}
      style={[styles.preview, personal && styles.previewSmall, { borderColor: c.border, backgroundColor: person(shown) }]}
    >
      <Text numberOfLines={1} style={[styles.letter, personal && styles.letterSmall, { color: personInk(shown) }]}>
        {letter}
      </Text>
    </View>
  );

  const page = (
    <AccountPage
      caption="ПРОФИЛЬ"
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
          <SectionBox title="Имя">
            <Field
              framed={false}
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
          </SectionBox>
          <SectionBox title="Никнейм" count={NICK_STATE[personal.nickState]}>
            <Field
              framed={false}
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
          </SectionBox>
          <ErrorLine text={personal.nickError} />
          <SectionBox title="Пол">
            <OptionGrid
              options={GENDERS}
              value={personal.gender ?? 'none'}
              onChange={busy ? undefined : (key: GenderKey) => personal.onChangeGender(key === 'none' ? null : key)}
            />
          </SectionBox>
        </>
      ) : (
        <View style={styles.identity}>
          {square}
          <Text style={[styles.name, { color: c.text }]}>{name}</Text>
        </View>
      )}

      <SectionBox title="Цвет">
        <View style={[styles.panel, { backgroundColor: c.panel }]}>
          <View accessibilityRole="radiogroup" style={styles.cells}>
            <View style={styles.cell}>
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel="Авто"
                accessibilityState={{ selected: color === null }}
                onPress={pick ? () => pick(null) : undefined}
                style={[styles.swatch, { borderColor: c.border, backgroundColor: color === null ? c.text : c.panel }]}
              >
                <Text style={[color === null ? accountText.optionActive : accountText.option, { color: color === null ? c.bg : c.text }]}>
                  Авто
                </Text>
              </Pressable>
            </View>
            {PERSON_COLORS.map((key) => {
              const on = color === key;
              return (
                <View key={key} style={styles.cell}>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityLabel={COLOR_NAME[key]}
                    accessibilityState={{ selected: on }}
                    onPress={pick ? () => pick(key) : undefined}
                    style={[styles.swatch, { borderColor: c.border, backgroundColor: person(key) }]}
                  >
                    {on ? <Icon name="check" size={14} color={personInk(key)} strokeWidth={3} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Spectrum hue={dragHue ?? (custom ? hexHue(custom) : null)} onDrag={setDragHue} onPick={pick} />
        </View>
      </SectionBox>

      <SectionBox title="Символ">
        <Field
          framed={false}
          value={symbol}
          onChangeText={onChangeSymbol}
          placeholder={firstLetter(name)}
          accessibilityLabel="Символ"
          maxLength={16}
          autoCorrect={false}
          editable={!busy}
          returnKeyType="done"
        />
      </SectionBox>

      {personal ? null : <ErrorLine text={error} />}
    </AccountPage>
  );

  return page;
});

const styles = StyleSheet.create({

  pinned: { paddingHorizontal: 12, paddingVertical: 8, gap: 6, borderBottomWidth: S.border },
  pinnedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pinnedText: { flex: 1, minWidth: 0 },
  pinnedName: { fontFamily: fonts.sans600, fontSize: 18, lineHeight: 22, letterSpacing: -0.6 },
  pinnedNick: { fontFamily: fonts.sans600, fontSize: 12, lineHeight: 16, opacity: 0.7 },
  previewSmall: { width: 44, height: 44 },
  letterSmall: { fontSize: 20, letterSpacing: -0.8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  preview: { width: 64, height: 64, borderWidth: S.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: fonts.sans600, fontSize: 30, letterSpacing: -1.2 },
  name: { flex: 1, fontFamily: fonts.sans600, fontSize: 32, lineHeight: 34, letterSpacing: -1.6 },
  panel: { padding: 6, gap: 6 },
  /** Восемь равных колонок с зазором 6: у ячейки поле справа, у ряда — компенсация */
  cells: { flexDirection: 'row', marginRight: -6 },
  cell: { width: CELL, paddingRight: 6 },
  swatch: { height: 32, borderWidth: S.border, alignItems: 'center', justifyContent: 'center' },
  strip: { height: STRIP, borderWidth: S.border, overflow: 'hidden' },
  thumb: { position: 'absolute', top: 0, bottom: 0, width: 6, borderLeftWidth: S.border, borderRightWidth: S.border },
});
