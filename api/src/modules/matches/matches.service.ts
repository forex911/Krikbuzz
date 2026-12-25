import { AppError } from '../../http/middleware/errors.js';
import { deriveMatchStateSummary, type OpenOver } from '../../simulator/engine.js';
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
  };
}
