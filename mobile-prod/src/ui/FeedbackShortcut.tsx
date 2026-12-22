import {createContext, useContext, type ComponentType} from 'react';

// Отдельный слот, чтобы базовые панели не загружали редактор снимков и обработчики жестов.
export const FeedbackSlot = createContext<ComponentType | null>(null);
export function FeedbackShortcut() {
 const Button = useContext(FeedbackSlot);
 return Button ? <Button/> : null;
}
