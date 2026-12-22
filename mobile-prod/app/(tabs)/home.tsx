// Домой
import { offlineFirstLoad, OnboardingContainer } from '@/containers/account/OnboardingContainer';
import { HomeContainer } from '@/containers/HomeContainer';
import { useStore } from '@/lib/store';

export default function Home() {
  const retry = useStore(offlineFirstLoad);
  return retry ? <OnboardingContainer /> : <HomeContainer />;
}
