import { scaleSpace, type UiScale } from '@/lib/uiScale';
import { size, space } from './tokens';

export function metrics(scale: UiScale) {
  const px = (value: number) => scaleSpace(value, scale);
  const hit = (value: number) => Math.max(Math.min(value, size.touchMin), px(value));
  // Одна геометрия для содержимого, нижней панели, жестов календаря и записи голоса.
  // Кнопки внутри рамки не ниже 44 даже при масштабе 75.
  const nav = Math.max(size.touchComfort + 2 * size.border, px(size.navHeight));
  const tab = Math.max(size.tabMin, px(size.tab));
  const titleTop = size.topBarTop + size.topBarHeight + px(size.titleTop - size.topBarTop - size.topBarHeight);
  const tabsTop = titleTop + px(size.titleHeight) + px(size.tabsTop - size.titleTop - size.titleHeight);
  const contentTop = tabsTop + tab + px(size.contentTop - size.tabsTop - size.tab);
  const listTabs = size.listTabsTop;
  const listTop = listTabs + tab + px(space.listGap);
  // Панель форматирования добавляет к основной строке две строки инструментов.
  const noteTool = hit(size.touchComfort);
  const notePanel = 2 * noteTool;
  return { scale, px, hit, noteTool, notePanel, nav, tab, titleTop, tabsTop, contentTop, listTabs, listTop, bottom: nav + px(size.contentBottom - size.navHeight) };
}
