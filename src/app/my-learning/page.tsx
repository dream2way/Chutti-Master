import { redirect } from 'next/navigation';

export default function LegacyLearningRedirect() {
  redirect('/student/learning');
}
