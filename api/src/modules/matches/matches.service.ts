import { AppError } from '../../http/middleware/errors.js';
import {
  deriveMatchStateSummary,
  deriveNextBallContext,
  isInningsEnded,
  type BallSnapshot,
  type OpenOver,
} from '../../simulator/engine.js';
import type { BallScore } from '../balls/ball.serializer.js';
import {
  findMatchWithLatestBall,
  listMatchesWithLatestBall,
  type MatchesDb,
  type MatchStatus,
} from './matches.repository.js';

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  lastSeq: number;
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  score: BallScore;
}

export interface MatchDetail extends MatchSummary {
  openOver: OpenOver;
  striker: string;
  nonStriker: string;
  bowler: string;
  extras: number;
  target: number | null;
}

function deriveCurrentParticipants(lastBall: BallSnapshot | null): {
  striker: string;
  nonStriker: string;
  bowler: string;
} {
  if (lastBall === null) {
    const next = deriveNextBallContext(null);
    return { striker: next.batter, nonStriker: next.nonStriker, bowler: next.bowler };
  }
  if (isInningsEnded(lastBall.inningsLegalBalls, lastBall.inningsWickets)) {
    return {
      striker: lastBall.batter,
      nonStriker: lastBall.nonStriker,
      bowler: lastBall.bowler,
    };
  }
  const next = deriveNextBallContext(lastBall);
  return { striker: next.batter, nonStriker: next.nonStriker, bowler: next.bowler };
}

export async function listMatches(db: MatchesDb): Promise<MatchSummary[]> {
  const rows = await listMatchesWithLatestBall(db);
  return rows.map(({ match, lastBall }) => {
    const state = deriveMatchStateSummary(
      { teamA: match.teamA, teamB: match.teamB },
      lastBall,
    );
    return {
      id: match.id,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      status: match.status,
      lastSeq: match.lastSeq,
      currentInnings: state.currentInnings,
      battingTeam: state.battingTeam,
      bowlingTeam: state.bowlingTeam,
      score: state.score,
    };
  });
}

export async function getMatchById(
  db: MatchesDb,
  matchId: string,
): Promise<MatchDetail> {
  const row = await findMatchWithLatestBall(db, matchId);
  if (!row) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
  }

  const state = deriveMatchStateSummary(
    { teamA: row.match.teamA, teamB: row.match.teamB },
    row.lastBall,
  );
  const participants = deriveCurrentParticipants(row.lastBall);
  const target = row.prevInningsRuns !== null ? row.prevInningsRuns + 1 : null;

  return {
    id: row.match.id,
    title: row.match.title,
    teamA: row.match.teamA,
    teamB: row.match.teamB,
    status: row.match.status,
    lastSeq: row.match.lastSeq,
    currentInnings: state.currentInnings,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    score: state.score,
    openOver: state.openOver,
    striker: participants.striker,
    nonStriker: participants.nonStriker,
    bowler: participants.bowler,
    extras: row.extras,
    target,
  };
}
