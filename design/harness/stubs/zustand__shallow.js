// useShallow для заглушки zustand: возвращает прежний объект, пока поля не поменялись (иначе бесконечный рендер)
const React = require('react');
const same = (a, b) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a); const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
};
function useShallow(sel) {
  const prev = React.useRef();
  return (state) => { const next = sel(state); return same(prev.current, next) ? prev.current : (prev.current = next); };
}
module.exports = { useShallow, shallow: same };
