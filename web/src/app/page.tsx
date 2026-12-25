import { MatchCentre } from '@/components/MatchCentre';
import {
  SAMPLE_BALLS,
  SAMPLE_CHAT,
  SAMPLE_LEADERBOARD,
  SAMPLE_MATCH,
} from '@/lib/sampleData';

export default function HomePage() {
  return (
    <MatchCentre
      match={SAMPLE_MATCH}
      balls={SAMPLE_BALLS}
      leaderboard={SAMPLE_LEADERBOARD}
      chatMessages={SAMPLE_CHAT}
    />
  );
}
