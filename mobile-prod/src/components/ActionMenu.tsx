import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore, type Menu } from '@/lib/store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountDialog } from '@/screens/account/components/AccountDialog';
import { ActionSheet, ChoiceSheet } from '@/screens/sheets';
import { Sheet } from './Sheet';

/** Меню действий (долгое нажатие, «⋯», выбор «этот раз / вся серия»); одно действие — окно подтверждения */
export function ActionMenu() {
  const { bottom } = useSafeAreaInsets();
  const menu = useStore((s) => s.menu);
  const setMenu = useStore((s) => s.setMenu);
  // Держим последнее меню, чтобы окно не «пустело» во время закрытия
  const [shown, setShown] = useState<Menu | null>(menu);
  useEffect(() => {
    if (menu && !menu.accountMessage) setShown(menu);
  }, [menu]);

  // Следующее окно можно показать только после того, как система убрала предыдущее.
  const pending = useRef<(() => void) | null>(null);
  const afterClose = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    if (!useStore.getState().menu) next?.();
  }, []);
  const close = useCallback(() => setMenu(null), [setMenu]);
  const run = useCallback(
    (index: number) => {
      const action = shown?.actions[index];
      setMenu(null);
      if (action?.afterClose) pending.current = action.onPress;
      else action?.onPress();
    },
    [setMenu, shown],
  );

  if (menu?.accountMessage && menu.actions.length === 1) {
    const [action] = menu.actions;
    return (
      <AccountDialog
        mode="confirm"
        title={menu.title}
        message={menu.accountMessage}
        label={action.label}
        bottom={bottom}
        onStay={close}
        onConfirm={() => {
          if (useStore.getState().menu !== menu) return;
          close();
          action.onPress();
        }}
      />
    );
  }
  if (shown?.choice) {
    return (
      <Sheet visible={!!menu} onClose={close} inset>
        <ChoiceSheet key={shown.title + shown.actions.map((a) => a.label).join()} title={shown.title} info={shown.choice} items={shown.actions} onPick={run} onClose={close} />
      </Sheet>
    );
  }
  return (
    <Sheet visible={!!menu} onClose={close} inset onClosed={shown?.actions.some((a) => a.afterClose) ? afterClose : undefined}>
      {shown ? <ActionSheet title={shown.title} actions={shown.actions} onAction={run} onClose={close} /> : null}
    </Sheet>
  );
}

/** Открыть меню с лёгкой вибрацией */
export function openMenu(menu: Menu) {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  useStore.getState().setMenu(menu);
}

/**
 * Подтверждение вместо системного Alert: карточка с вопросом и «ОТМЕНА» + действие (danger — красная рамка).
 * Для экранов, где раньше был Alert.alert(…, [{ text: 'Отмена' }, { text: 'Удалить', style: 'destructive' }])
 */
export function openConfirm({ title, action, danger = true, onConfirm }: { title: string; action: string; danger?: boolean; onConfirm: () => void }) {
  openMenu({ title, actions: [{ label: action, danger, onPress: onConfirm }] });
}
