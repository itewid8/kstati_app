// Компьютерная раскладка зимы (окно 1440×920) для сверки с макетом «Зима в Кстати»: боковая панель и месяц.
import { DesktopShell } from '@/components/DesktopShell';
import { useStore } from '@/lib/store';
import { MonthScreen } from '@/screens/calendar/MonthScreen';
import { monthFixture } from '@/screens/fixtures/calendar/month';
import { WIN, type Scheme } from '@/ui';

type Props = { theme: Scheme };

(globalThis as { __harnessPath?: string }).__harnessPath = '/tasks';
useStore.setState({ me: { id: 'me', name: 'Саша', color: 'blue' } as never, session: 'harness' as never, authLost: false });

const december = () => {
  const f = monthFixture();
  const items = Object.fromEntries(Object.entries(f.items).map(([d, v]) => [d.replace('-10-', '-12-'), v]));
  return { ...f, month: 12, today: '2026-12-18', selectedDate: '2026-12-18', items, insets: { top: WIN.calendar, bottom: 0 } };
};

export const screens = {
  'WD-Month': (_: Props) => (
    <DesktopShell>
      <MonthScreen {...december()} />
    </DesktopShell>
  ),
};
