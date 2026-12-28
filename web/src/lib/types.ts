export type ExtraType = 'wide' | 'noball' | null;
export type UserRole = 'fan' | 'admin';
export type MatchStatus = 'live' | 'finished';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type ConnectionStatus = 'sample' | 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface BallScore {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export interface BallMessage {
  type: 'ball';
  seq: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  commentary: string | null;
  createdAt: string;
  score: BallScore;
}

export interface CommentaryMessage {
  type: 'commentary';
  ballSeq: number;
  text: string;
}

export interface PublicChatMessage {
  id: number;
  name: string;
  text: string;
  createdAt: string;
}

export interface ChatHubMessage {
  type: 'chat';
  message: PublicChatMessage;
}

export interface LeaderboardEntry {
  name: string;
  points: number;
}

export interface LeaderboardMessage {
  type: 'leaderboard';
  entries: LeaderboardEntry[];
}

export type HubMessage =
  | BallMessage
  | CommentaryMessage
  | ChatHubMessage
  | LeaderboardMessage;

export interface OpenOver {
  innings: number;
  overNo: number;
}

export interface MatchDetail {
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
  openOver: OpenOver;
  striker?: string;
  nonStriker?: string;
  bowler?: string;
  extras?: number;
  target?: number | null;
}

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface PublicPrediction {
  id: number;
  userId: number;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  createdAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
