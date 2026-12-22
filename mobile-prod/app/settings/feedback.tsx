import { router } from 'expo-router';
import { FeedbackEditor } from '@/components/BugReport';

const draft = { route: '/settings/feedback', shot: null };
const back = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

export default function FeedbackRoute() {
  return <FeedbackEditor draft={draft} close={back} />;
}
