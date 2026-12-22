import type { UiScale } from '@/lib/uiScale';
import { useUiScale } from './ScaledText';
import { metrics } from './densityMetrics';

type Density = ReturnType<typeof metrics>;
const sizes = new Map<UiScale, Density>();

export function useDensity(): Density {
  const scale = useUiScale();
  const key = scale >= 100 ? 100 : scale;
  let value = sizes.get(key);
  if (!value) {
    value = metrics(key);
    sizes.set(key, value);
  }
  return value;
}

// Один набор стилей на размер, общий для всех экземпляров строки.
// Измеренные координаты, системные отступы и толщина разделителей остаются в пикселях.
export function createDensityStyles<T extends object>(build: (density: Density) => T) {
  const cache = new WeakMap<Density, T>();
  return function useDensityStyles(): T {
    const density = useDensity();
    let result = cache.get(density);
    if (!result) {
      result = build(density);
      cache.set(density, result);
    }
    return result;
  };
}
