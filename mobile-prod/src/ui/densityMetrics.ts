import { scaleSpace, type UiScale } from '@/lib/uiScale';
import { size } from './tokens';

export function metrics(scale: UiScale) {
  const px = (value: number) => scaleSpace(value, scale);
  const hit = (value: number) => Math.max(Math.min(value, 38), px(value));
  // Одна геометрия для содержимого, нижней панели, жестов календаря и записи голоса.
  const nav = px(size.navHeight);
  const navButton = Math.max(44, px(52));
  const tab = Math.max(32, px(size.tab));
  const titleTop = size.topBarTop + size.topBarHeight + px(size.titleTop - size.topBarTop - size.topBarHeight);
  const tabsTop = titleTop + px(size.titleHeight) + px(size.tabsTop - size.titleTop - size.titleHeight);
  const contentTop = tabsTop + tab + px(size.contentTop - size.tabsTop - size.tab);
  // Панель форматирования добавляет к основной строке две строки инструментов.
  const noteTool = hit(44);
  const notePanel = 2 * (noteTool + px(4));
  return { scale, px, hit, noteTool, notePanel, nav, navButton, tab, titleTop, tabsTop, contentTop, bottom: nav + px(size.contentBottom - size.navHeight) };
}
