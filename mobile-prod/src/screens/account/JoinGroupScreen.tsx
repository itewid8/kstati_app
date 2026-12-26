/**
 * Код приглашения в группу: шесть отдельных ячеек, снизу «Отмена» / «Проверить код».
 * Код проверяет сервер; не подошёл или нет связи — код остаётся, под ним причина. Презентационный экран.
 */
import { createDensityStyles } from '@/ui/density';
import { memo, useState } from 'react';
import { Platform, StyleSheet, View, type TextStyle } from 'react-native';
import { fonts, size as S, useTheme } from '@/ui';
import { Text, TextInput } from '@/ui/ScaledText';
import type { PageInsets } from './components/AccountPage';
import { GroupFrame } from './GroupFrame';
import { radius, controlSize } from '@/ui/tokens';

export const GROUP_CODE_LENGTH = 6;

const CELLS = Array.from({ length: GROUP_CODE_LENGTH }, (_, index) => index);
const VALID_CODE = /^[A-Z0-9]{6}$/;
const CYRILLIC = /[\u0400-\u04FF]/;

/** Фокус показывает рамка активной ячейки, поэтому обводка и курсор браузера скрыты */
const WEB_INPUT = Platform.OS === 'web'
  ? ({ outlineStyle: 'none', caretColor: 'transparent' } as unknown as TextStyle)
  : null;

function cleanCode(value: string): string {
  return value.replace(/[\s\-\u2010-\u2015\u2212]/g, '').toUpperCase().slice(0, GROUP_CODE_LENGTH);
}

export type JoinGroupScreenProps = {
  code: string;
  /** Сервер отказал: ячейки красные */
  error?: boolean;
  errorText?: string | null;
  busy?: boolean;
  /** Не показывается, оставлено для совместимости */
  caption?: string;
  autoFocus?: boolean;
  insets?: PageInsets;

  onBack?: () => void;
  onChangeCode?: (code: string) => void;
  onCancel?: () => void;
  onJoin?: () => void;
};

const NO_INSETS: PageInsets = { top: 0, bottom: 0 };

export const JoinGroupScreen = memo(function JoinGroupScreen(props: JoinGroupScreenProps) {
  const { c } = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  // Родитель может отбросить кириллицу из code, поэтому помним и последний ввод
  const [typedCyrillic, setTypedCyrillic] = useState(false);
  const { code, error = false, errorText, busy = false, autoFocus = false, insets = NO_INSETS, onBack, onChangeCode, onCancel, onJoin } = props;
  const value = cleanCode(code);
  const ready = VALID_CODE.test(value);
  const wrongLayout = typedCyrillic || CYRILLIC.test(value);
  const invalid = error || wrongLayout;
  const activeIndex = focused && !busy ? Math.min(value.length, GROUP_CODE_LENGTH - 1) : -1;

  const handleChange = (text: string) => {
    const next = cleanCode(text);
    setTypedCyrillic(CYRILLIC.test(next));
    onChangeCode?.(next);
  };

  return (
    <GroupFrame
      title="Код приглашения"
      insets={insets}
      onBack={onBack}
      onCancel={onCancel}
      submit="Проверить код"
      onSubmit={onJoin}
      disabled={!ready}
      busy={busy}
    >
      <View>
        <View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.cells, { backgroundColor: c.panel, borderColor: invalid ? c.red : c.border }]}
        >
          {CELLS.map((index) => {
            const active = index === activeIndex;
            return (
              <View
                key={index}
                style={[styles.cell, index > 0 && { borderLeftWidth: S.border, borderLeftColor: c.border }]}
              >
                <Text style={[styles.symbol, { color: value[index] ? c.text : c.muted }]}>{value[index] ?? '·'}</Text>
                {active ? <View style={[styles.caret, { backgroundColor: c.red }]} /> : null}
              </View>
            );
          })}
        </View>
        {/* Без maxLength: иначе вставка с пробелами или дефисом обрежется до очистки */}
        <TextInput
          value={value}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!busy}
          autoFocus={autoFocus}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          caretHidden
          selectionColor="transparent"
          underlineColorAndroid="transparent"
          returnKeyType="done"
          onSubmitEditing={ready && !busy ? onJoin : undefined}
          accessibilityLabel="Код приглашения"
          style={[styles.input, WEB_INPUT]}
        />
      </View>
      {wrongLayout ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.note, { color: c.red }]}>
          Проверьте раскладку. В коде только латинские буквы и цифры.
        </Text>
      ) : null}
      {errorText ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.note, { color: c.red }]}>
          {errorText}
        </Text>
      ) : null}
    </GroupFrame>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  cells: { flexDirection: 'row', borderRadius: radius.control, borderWidth: S.border },
  cell: { flex: 1, height: px(controlSize[60]), alignItems: 'center', borderRadius: radius.compact, justifyContent: 'center' },
  symbol: { fontFamily: fonts.mono600, fontSize: 26 },
  caret: { position: 'absolute', left: 9, right: 9, bottom: 10, height: 3 },
  /** Прозрачное поле поверх ячеек принимает ввод, нажатия и вставку */
  input: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'transparent',
    fontSize: 16,
  },
  note: { fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19 },
}));
