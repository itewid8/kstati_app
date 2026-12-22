import { createContext, type Ref, useContext } from 'react';
import {
  StyleSheet, Text as NativeText, TextInput as NativeInput,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle,
} from 'react-native';
import { scaleFont, scaleRow, type UiScale } from '@/lib/uiScale';

// Измерение и отрисовка, включая бегущие строки, используют одну шкалу.
const FontScaler = createContext(scaleFont);
export const FontScaleProvider = FontScaler.Provider;
export const useFontScaler = () => useContext(FontScaler);

const Scale = createContext<UiScale>(100);
export const ScaleProvider = Scale.Provider;
export const useUiScale = () => useContext(Scale);
export const useRowHeight = (height: number) => scaleRow(height, useUiScale());

// Вложенный Text без своего размера наследует кегль от родителя.
function useScaledStyle(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const scale = useUiScale();
  const resize = useFontScaler();
  if (scale === 100) return style;
  const base = StyleSheet.flatten<TextStyle>(style);
  if (!base) return style;
  const { fontSize, lineHeight } = base;
  if (typeof fontSize !== 'number' && typeof lineHeight !== 'number') return style;
  const next: TextStyle = {};
  if (typeof fontSize === 'number') next.fontSize = resize(fontSize, scale);
  if (scale < 100 && typeof base.letterSpacing === 'number' && base.letterSpacing <= -0.5) {
    next.letterSpacing = (base.letterSpacing * scale) / 100;
  }
  if (typeof lineHeight === 'number') {
    next.lineHeight = Math.max(next.fontSize ?? 0, Math.round(resize(lineHeight, scale)));
  }
  return [style, next];
}

export type Text = NativeText;
export type TextInput = NativeInput;

// React 19 передаёт ref как обычный проп. Курсор и измерения остаются у нативного поля.
export function Text(props: TextProps & { ref?: Ref<NativeText> }) {
  return <NativeText {...props} style={useScaledStyle(props.style)} />;
}

export function TextInput(props: TextInputProps & { ref?: Ref<NativeInput> }) {
  return <NativeInput {...props} style={useScaledStyle(props.style)} />;
}
