import { createContext, useContext, type ComponentType } from 'react';

/** Отдельный слот, чтобы базовые панели не загружали редактор снимков и обработчики жестов. null — кнопка выключена */
export const FeedbackSlot = createContext<ComponentType<{ snow?: number }> | null>(null);

export function FeedbackShortcut({ snow }: { snow?: number }) {
  const Button = useContext(FeedbackSlot);
  return Button ? <Button snow={snow} /> : null;
}
