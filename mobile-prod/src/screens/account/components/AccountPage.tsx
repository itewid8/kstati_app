import { createDensityStyles } from '@/ui/density';
import { memo, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ScreenTitle, size as S, space, useTheme } from '@/ui';
import { AccountPage as MenuPage } from './AccountMenu';
import { AccountHeader } from './AccountHeader';
import { SaveBar } from './SaveBar';

export type PageInsets = { top: number; bottom: number };

export type PageSave = {
  canSave: boolean;
  busy?: boolean;
  /** «СОХРАНИТЬ» по умолчанию */
  label?: string;
  onCancel?: () => void;
  onSave?: () => void;
};

type Props = {
  /** Подпись рядом с «Назад»: «ПРОФИЛЬ», «ГРУППЫ» */
  caption?: string;
  title: string;
  insets: PageInsets;
  /** Без «Назад» (вход, первая группа) */
  back?: boolean;
  onBack?: () => void;
  /** Справа в шапке (знак приложения в регистрации и сбросе пароля) */
  headerRight?: ReactNode;
  /** Баннер над заголовком вместо шапки; только для страниц без «Назад» */
  banner?: ReactNode;
  pinned?: ReactNode;
  /** Нижняя плашка ОТМЕНА / СОХРАНИТЬ; нет — страница без неё */
  save?: PageSave;
  /** Под содержимым, прижато к низу (ссылка «ПОЗЖЕ», «СОЗДАТЬ АККАУНТ») */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * Страница аккаунта: «Назад» и название с подписью одной строкой (top 8; без «Назад» — подпись и заголовок 40/42),
 * разделы через 8,
 * снизу — плашка ОТМЕНА / СОХРАНИТЬ. Клавиатура поднимает плашку вместе со страницей
 */
export const AccountPage = memo(function AccountPage(props: Props) {
  const styles = useStyles();
  const { caption, title, insets, back = true, onBack, headerRight, banner, save, footer, children } = props;
  const { c } = useTheme();
  const saveBar = save ? (
    <SaveBar
      canSave={save.canSave}
      busy={save.busy}
      saveLabel={save.label}
      bottomInset={insets.bottom}
      onCancel={save.onCancel}
      onSave={save.onSave}
    />
  ) : null;
  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {props.pinned ? (
        <MenuPage title={title} insets={insets} onBack={onBack} pinned={props.pinned} footer={saveBar}>
          {children}
        </MenuPage>
      ) : (
        <>
          <ScrollView
            // Непрозрачный фон: на web прозрачный слой прокрутки выключает субпиксельное сглаживание текста
            style={[styles.screen, { backgroundColor: c.bg }]}
            contentContainerStyle={[styles.content, { paddingTop: banner ? 0 : insets.top + S.topBarTop, paddingBottom: save ? 24 : insets.bottom + 18 }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {back ? (
              <AccountHeader caption={caption} title={title} onBack={onBack} right={headerRight} />
            ) : (
              <>
                {banner ?? <AccountHeader caption={caption} back={false} right={headerRight} />}
                <ScreenTitle title={title} style={styles.title} />
              </>
            )}
            <View style={styles.body}>{children}</View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </ScrollView>
          {saveBar}
        </>
      )}
    </KeyboardAvoidingView>
  );
});

const useStyles = createDensityStyles(({ px }) => StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: px(space.side) },
  title: { marginTop: px(14) },
  body: { marginTop: px(12), gap: px(8) },
  footer: { marginTop: 'auto', paddingTop: px(24) },
}));
