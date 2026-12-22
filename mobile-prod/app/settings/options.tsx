import { Redirect, useLocalSearchParams } from 'expo-router';
import { SettingsContainer } from '@/containers/account/SettingsContainer';

export default function OptionsRoute() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  if (section === 'reminders') return <Redirect href="/settings/reminders" />;
  if (section !== 'theme' && section !== 'scale' && section !== 'voice' && section !== 'about') {
    return <Redirect href="/settings/app" />;
  }
  return <SettingsContainer section={section} key={section} />;
}
