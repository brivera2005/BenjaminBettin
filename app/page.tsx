import { Scoreboard } from '@/components/Scoreboard';
import { getPublicScoreboard } from '@/lib/scoreboard';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const board = await getPublicScoreboard();
  return <Scoreboard initial={board} />;
}
