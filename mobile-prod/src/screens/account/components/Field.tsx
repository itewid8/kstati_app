import { createDensityStyles } from '@/ui/density';
import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Text, TextInput } from '@/ui/ScaledText';
import { fonts, size as S, useInputColors, useTheme } from '@/ui';

type Props = {
  value: string;
  onChangeText?: (text: string) => void;
  /** Название поля внутри него: «Почта», «Пароль» */
  placeholder?: string;
  /** Знак перед текстом: «@» у никнейма */
  prefix?: string;
  /** Поле в своей рамке; внутри SectionBox — без рамки и с разделителем сверху, как строки секций */
  framed?: boolean;
  /** Вид формы входа: высота 51, рамка 1, у пароля — кнопка «показать» */
  auth?: boolean;
  /** Вид «Личных данных»: высота 46 (44 на узком экране), рамка 1, скругление 6 */
  personal?: boolean;
  divider?: boolean;
  /** Неверно: красная полоса слева */
  invalid?: boolean;
  secureTextEntry?: boolean;
  autoComplete?: 'email' | 'current-password' | 'new-password' | 'name' | 'username' | 'off';
  textContentType?: 'emailAddress' | 'password' | 'newPassword' | 'givenName' | 'nickname' | 'none';
  keyboardType?: 'default' | 'email-address';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  autoFocus?: boolean;
  editable?: boolean;
  maxLength?: number;
  returnKeyType?: 'done' | 'next' | 'go';
  onSubmitEditing?: () => void;
  onBlur?: () => void;
  accessibilityLabel?: string;
};

/** Поле ввода 44px: Geist 16 (меньше — Safari на iOS увеличивает страницу при фокусе), тонкая рамка */
export const Field = forwardRef<TextInput, Props>(function Field(
  { value, onChangeText, placeholder, prefix, framed = true, auth = false, personal = false, divider = !framed, invalid = false, secureTextEntry, onSubmitEditing, onBlur, accessibilityLabel, ...input },
  ref,
) {
  const styles = useStyles();
  const { c } = useTheme();
  const ic = useInputColors();
  const narrow = useWindowDimensions().width <= 365;
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const eye = auth && !!secureTextEntry;
  return (
    <View
      style={[
        styles.box,
        { backgroundColor: c.panel },
        framed && styles.framed,
        auth && styles.auth,
        personal && styles.personal,
        personal && narrow && styles.personalNarrow,
        framed && { borderColor: invalid ? c.red : focused ? c.accent : auth || personal ? c.border : c.hair },
        divider && { borderTopWidth: S.hairline, borderTopColor: c.hair },
      ]}
    >
      {invalid && !auth ? <View style={[styles.strip, { backgroundColor: c.red }]} /> : null}
      {prefix ? <Text style={[styles.text, styles.prefix, personal && styles.personalText, personal && styles.personalPrefix, { color: c.muted }]}>{prefix}</Text> : null}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={auth ? c.muted + 'd6' : c.muted}
        selectionColor={ic.selectionColor}
        cursorColor={ic.cursorColor}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); onBlur?.(); }}
        onSubmitEditing={onSubmitEditing ? () => onSubmitEditing() : undefined}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        style={[styles.text, styles.input, auth && styles.authText, personal && styles.personalText, personal && styles.personalInput, { color: c.text }]}
        secureTextEntry={secureTextEntry && !(eye && shown)}
        autoCapitalize={eye ? 'none' : undefined}
        autoCorrect={eye ? false : undefined}
        {...input}
      />
      {eye ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={(shown ? 'Скрыть' : 'Показать') + (accessibilityLabel === 'Повторите пароль' ? ' повтор пароля' : ' пароль')}
          disabled={input.editable === false}
          onPress={() => setShown((v) => !v)}
          style={styles.eye}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={c.muted} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <Circle cx={12} cy={12} r={3} />
            {shown ? <Path d="M4 4l16 16" /> : null}
          </Svg>
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = createDensityStyles(({ hit, px }) => StyleSheet.create({
  box: { minHeight: hit(S.row), flexDirection: 'row', alignItems: 'center', paddingHorizontal: px(12) },
  framed: { borderWidth: S.hairline, borderRadius: 10, overflow: 'hidden' },
  auth: { minHeight: hit(51), borderWidth: 1, borderRadius: 9 },
  authText: { lineHeight: 21 },
  personal: { minHeight: hit(46), borderWidth: 1, borderRadius: 6, paddingHorizontal: px(11) },
  personalNarrow: { minHeight: hit(44) },
  personalText: { fontFamily: fonts.sans500, lineHeight: 21 },
  personalPrefix: { marginRight: px(5) },
  personalInput: { paddingVertical: px(8) },
  eye: { width: 44, height: 44, marginRight: -px(10), alignItems: 'center', justifyContent: 'center' },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: S.strip },
  text: { fontFamily: fonts.sans400, fontSize: 16, lineHeight: 22 },
  prefix: { marginRight: px(2) },
  /** outlineWidth 0 — без рамки фокуса браузера (стенд сверки); рамка поля — у обёртки */
  input: { flex: 1, minWidth: 0, paddingVertical: px(10), paddingHorizontal: 0, outlineWidth: 0 },
}));
