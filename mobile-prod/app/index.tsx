import { Redirect } from 'expo-router';
import { useSignedIn } from '@/containers/common/signedIn';

/** Вход в приложение и место, куда сворачивается стек при выходе: без входа (нет токена, 401) — на вход */
export default function Index() {
  const signedIn = useSignedIn();
  if (!signedIn) return <Redirect href="/login" />;
  // Первое знакомство (нет групп) — внутри «Домой»
  return <Redirect href="/home" />;
}
