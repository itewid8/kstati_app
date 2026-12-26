/**
 * Сворачивание разделов прямо в тексте заметки (веб). Поле — один документ ProseMirror, менять его разметку нельзя,
 * поэтому стрелка, счётчик «2/5» и скрытые строки — это правила CSS по номеру абзаца. На iOS и Android поле
 * системное, там разделы сворачиваются в панели «Разделы».
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { SECTION_MOTION } from '@/ui/sectionMotion';

/** Зона стрелки у правого края заголовка */
const ARROW = 56;

type Look = { text: string; font: string };
type Section = { at: number; end: number; key: string; done: number; total: number };

function sectionsOf(root: Element): Section[] {
  const kids = [...root.children];
  const level = (el: Element) => (/^H[1-3]$/.test(el.tagName) ? Number(el.tagName[1]) : 0);
  const seen = new Map<string, number>();
  return kids.flatMap((el, at) => {
    const own = level(el);
    if (own < 2 || !el.textContent?.trim()) return [];
    let end = at + 1;
    while (end < kids.length && !(level(kids[end]!) && level(kids[end]!) <= own)) end++;
    if (end === at + 1) return [];
    const name = el.textContent.trim();
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    const checks = kids.slice(at + 1, end).flatMap((k) => [...k.querySelectorAll('li[data-checked]')]);
    return [{ at, end, key: n > 1 ? `${name}#${n}` : name, done: checks.filter((x) => x.getAttribute('data-checked') === 'true').length, total: checks.length }];
  });
}

const arrow = (color: string, open: boolean) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2.5'><path d='${open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}'/></svg>`)}")`;

export function useNoteFolds(scope: string, folds: readonly string[], onFold: ((key: string) => void) | undefined, look: Look) {
  const live = useRef({ folds, onFold });
  live.current = { folds, onFold };
  const draw = useRef<() => void>(() => {});
  const { text, font } = look;

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const wrap = document.getElementById(scope);
    if (!wrap) return undefined;
    const sheet = document.createElement('style');
    document.head.append(sheet);
    let frame = 0;
    // Содержимое ProseMirror нельзя оборачивать в дополнительные узлы. Анимируем исходные блоки
    // только при нажатии на заголовок. Первое открытие, набор текста и синхронизация мгновенны.
    const motion = document.createElement('style');
    document.head.append(motion);
    let clearMotion: ReturnType<typeof setTimeout> | undefined;
    const root = () => wrap.querySelector('.tiptap');
    const render = () => {
      frame = 0;
      const el = root();
      if (!el || !live.current.onFold) return;
      const nth = (i: number) => `#${scope} .tiptap>:nth-child(${i + 1})`;
      sheet.textContent = sectionsOf(el).map((s) => {
        const open = !live.current.folds.includes(s.key);
        const count = s.total ? `${s.done}/${s.total}` : '';
        const hide = open ? '' : `${Array.from({ length: s.end - s.at - 1 }, (_, i) => nth(s.at + 1 + i)).join(',')}{display:none!important}`;
        return `${nth(s.at)}{display:flex;align-items:center;gap:10px}`
          + `${nth(s.at)}::before{content:"${count}";order:2;flex:none;box-sizing:content-box;width:auto;min-height:20px;padding-right:24px;color:${text};font:600 12px/20px ${font};letter-spacing:.06em;cursor:pointer;background:${arrow(text, open)} right center/14px no-repeat}`
          + `${nth(s.at)}::after{content:"";flex:1;min-width:8px}${hide}`;
      }).join('\n');
    };
    const later = () => { frame ||= requestAnimationFrame(render); };
    draw.current = later;
    const watch = new MutationObserver(later);
    watch.observe(wrap, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-checked'] });
    const hit = (e: MouseEvent) => {
      const el = root();
      const head = (e.target as Element | null)?.closest?.('h2,h3');
      if (!el || !head || head.parentElement !== el || e.clientX < head.getBoundingClientRect().right - ARROW) return null;
      const at = [...el.children].indexOf(head);
      return sectionsOf(el).find((s) => s.at === at) ?? null;
    };
    // Нажатие на стрелку не ставит курсор и не открывает клавиатуру
    const down = (e: MouseEvent) => { if (hit(e)) { e.preventDefault(); e.stopPropagation(); } };
    const click = (e: MouseEvent) => {
      const s = hit(e);
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      if (CSS.supports('interpolate-size', 'allow-keywords') && CSS.supports('transition-behavior', 'allow-discrete')
          && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const blocks = `#${scope} .tiptap>:nth-child(n+${s.at + 2}):nth-child(-n+${s.end})`;
        const { duration, curve } = SECTION_MOTION;
        const collapsed = 'height:0!important;min-height:0!important;margin-block:0!important;padding-block:0!important;border-block-width:0!important';
        motion.textContent = `${blocks}{interpolate-size:allow-keywords;overflow:clip;transition-property:height,min-height,margin-block,padding-block,border-block-width,display;transition-behavior:allow-discrete;transition-duration:${duration}ms;transition-timing-function:cubic-bezier(${curve.join(',')})}`
          + `@starting-style{${blocks}{${collapsed}}}`;
        // При закрытии размер должен меняться до того, как display станет none.
        if (!live.current.folds.includes(s.key)) motion.textContent += `${blocks}{${collapsed}}`;
        clearTimeout(clearMotion);
        clearMotion = setTimeout(() => { motion.textContent = ''; }, duration + 80);
      }
      live.current.onFold?.(s.key);
    };
    // Курсор попал в скрытые строки (Enter в свёрнутом заголовке, отмена) — раздел раскрываем
    const reveal = () => {
      const el = root();
      const node = document.getSelection()?.anchorNode;
      if (!el || !node || !el.contains(node) || node === el) return;
      let top: Node = node;
      while (top.parentNode && top.parentNode !== el) top = top.parentNode;
      const at = [...el.children].indexOf(top as Element);
      for (const s of sectionsOf(el)) if (at > s.at && at < s.end && live.current.folds.includes(s.key)) live.current.onFold?.(s.key);
    };
    wrap.addEventListener('mousedown', down, true);
    wrap.addEventListener('click', click, true);
    document.addEventListener('selectionchange', reveal);
    later();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      wrap.removeEventListener('mousedown', down, true);
      wrap.removeEventListener('click', click, true);
      document.removeEventListener('selectionchange', reveal);
      clearTimeout(clearMotion);
      motion.remove();
      sheet.remove();
    };
  }, [scope, text, font]);

  useEffect(() => draw.current(), [folds]);
}
