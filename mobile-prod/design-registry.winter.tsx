// Реестр зимних экранов веб-версии для сверки с макетом «Зима в Кстати» (design/harness/run.mjs).
// Декабрь 2026, сегодня 18-е: на сетке видны снежинка «сегодня» и ёлка 31-го.
import { WishesScreen } from '@/screens/WishesScreen';
import { MonthScreen } from '@/screens/calendar/MonthScreen';
import { IdeasScreen } from '@/screens/lists/IdeasScreen';
import { WatchScreen } from '@/screens/lists/WatchScreen';
import { monthFixture } from '@/screens/fixtures/calendar/month';
import { ideasFixture } from '@/screens/fixtures/lists/ideas';
import { watchFixture } from '@/screens/fixtures/lists/watch';
import { wishesFixture } from '@/screens/fixtures/wishes';
import { WIN, type Scheme } from '@/ui';

type Props = { theme: Scheme };

const december = () => {
  const f = monthFixture();
  const items = Object.fromEntries(Object.entries(f.items).map(([d, v]) => [d.replace('-10-', '-12-'), v]));
  // Отступ содержимого календаря зимой даёт контейнер (useCalendarChrome) — здесь так же
  return { ...f, month: 12, today: '2026-12-18', selectedDate: '2026-12-18', items, insets: { top: WIN.calendar, bottom: 0 } };
};

export const screens = {
  'W-Month': (_: Props) => <MonthScreen {...december()} />,
  'W-Wishes': ({ theme }: Props) => <WishesScreen {...wishesFixture(theme)} />,
  'W-Watch': ({ theme }: Props) => <WatchScreen {...watchFixture(theme)} />,
  'W-Ideas': ({ theme }: Props) => <IdeasScreen {...ideasFixture(theme)} />,
};
