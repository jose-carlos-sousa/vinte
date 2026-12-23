import type {
  CorrectShortAnswer,
  QuestionOption,
  QuickItem,
  RichBlock,
} from './types';

export const BATTLE_FORMAT = 'quick-1v1' as const;
export type BattleFormat = typeof BATTLE_FORMAT;
export type BattleSlot = 'a' | 'b';
export type BattleEndReason = 'completed' | 'forfeit' | 'abandoned';

export const BATTLE_QUESTION_COUNT = 10;
export const BATTLE_QUESTION_TIME_MS = 30_000;
export const BATTLE_RECONNECT_GRACE_MS = 20_000;
export const BATTLE_WAITING_TIMEOUT_MS = 30_000;
export const BATTLE_QUEUE_TTL_MS = 60_000;
export const BATTLE_MATCHED_TTL_MS = 10 * 60_000;
export const BATTLE_PRIVATE_INVITE_TTL_MS = 30 * 60_000;
export const BATTLE_PRIVATE_CODE_PATTERN = /^[A-F0-9]{8}$/;

export class BattleHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'BattleHttpError';
  }
}

export function otherBattleSlot(slot: BattleSlot): BattleSlot {
  return slot === 'a' ? 'b' : 'a';
}

export interface PublicBattleQuestion {
  id: string;
  questionId: string;
  examId: string;
  examTitle: string;
  year: number;
  phaseLabel: string;
  version: string;
  number: string;
  points: number;
  kind: 'multiple-choice' | 'short-answer';
  context: RichBlock[];
  statement: RichBlock[];
  options?: QuestionOption[];
  topics: string[];
  estimatedSeconds: number;
  source: QuickItem['source'];
}

export function toPublicBattleQuestion(item: QuickItem): PublicBattleQuestion {
  return {
    id: item.id,
    questionId: item.questionId,
    examId: item.examId,
    examTitle: item.examTitle,
    year: item.year,
    phaseLabel: item.phaseLabel,
    version: item.version,
    number: item.number,
    points: item.points,
    kind: item.kind,
    context: item.context,
    statement: item.statement,
    options: item.options,
    topics: item.topics,
    estimatedSeconds: item.estimatedSeconds,
    source: item.source,
  };
}

export interface BattleAnswerReveal {
  correctOptionId?: string;
  correctAnswer?: CorrectShortAnswer;
  explanation: string;
  source: QuickItem['source'];
}

export function answerRevealFor(item: QuickItem): BattleAnswerReveal {
  return {
    correctOptionId: item.correctOptionId,
    correctAnswer: item.correctAnswer,
    explanation: item.explanation,
    source: item.source,
  };
}

export interface BattleScores {
  a: number;
  b: number;
}

export interface BattleAnswerView {
  answered: boolean;
  correct: boolean;
  timedOut: boolean;
}

export interface BattleSubmissionsView {
  a: BattleAnswerView;
  b: BattleAnswerView;
}

export interface BattleReviewQuestion {
  questionIndex: number;
  question: PublicBattleQuestion;
  submissions: BattleSubmissionsView;
  answer: BattleAnswerReveal;
}

export interface QuestionStartPayload {
  questionIndex: number;
  totalQuestions: number;
  question: PublicBattleQuestion;
  startedAt: number;
  deadline: number;
  ownCorrect: number;
  answeredCount: number;
  serverNow: number;
}

export interface AnswerAckPayload {
  questionIndex: number;
  correct: boolean;
  timedOut: boolean;
  ownCorrect: number;
  answeredCount: number;
  finished: boolean;
  serverNow: number;
}

export interface BattleProgressEntry {
  answered: number;
  finished: boolean;
}

export interface BattleProgressPayload {
  a: BattleProgressEntry;
  b: BattleProgressEntry;
  serverNow: number;
}

export interface BattleRatingChange {
  before: number;
  after: number;
  delta: number;
  provisionalBefore: boolean;
  provisionalAfter: boolean;
  ratedGames: number;
}

export interface BattleOpponentResult {
  id: string;
  ratingBefore: number;
  ratingAfter: number;
  provisionalBefore: boolean;
  provisionalAfter: boolean;
}

export interface BattleFinishedRecord {
  id: string;
  format: BattleFormat;
  playerAId: string;
  playerBId: string;
  scoreA: number;
  scoreB: number;
  winnerSlot: BattleSlot | null;
  isDraw: boolean;
  rated: boolean;
  reason: BattleEndReason;
  createdAt: number;
  endedAt: number;
  ratingA: BattleRatingChange;
  ratingB: BattleRatingChange;
  review: BattleReviewQuestion[];
}

export interface BattlePlayerRatingUpdate extends BattleRatingChange {
  ratingDeviation: number;
  volatility: number;
  lastRatedAt: string;
}

export function battleSlotForPlayer(
  record: Pick<BattleFinishedRecord, 'playerAId' | 'playerBId'>,
  playerId: string,
): BattleSlot | null {
  if (record.playerAId === playerId) return 'a';
  if (record.playerBId === playerId) return 'b';
  return null;
}

export function battleOpponentForSlot(
  record: Pick<BattleFinishedRecord, 'playerAId' | 'playerBId'>,
  slot: BattleSlot,
): { id: string; slot: BattleSlot } {
  return slot === 'a'
    ? { id: record.playerBId, slot: 'b' }
    : { id: record.playerAId, slot: 'a' };
}

export interface BattleResultResponse {
  battleId: string;
  format: BattleFormat;
  slot: BattleSlot;
  rated: boolean;
  reason: BattleEndReason;
  winnerSlot: BattleSlot | null;
  isDraw: boolean;
  scores: BattleScores;
  endedAt: number;
  rating: BattleRatingChange;
  opponent: BattleOpponentResult;
  review: BattleReviewQuestion[];
}

export function battleResultForSlot(
  record: BattleFinishedRecord,
  slot: BattleSlot,
): BattleResultResponse {
  const ownRating = slot === 'a' ? record.ratingA : record.ratingB;
  const opponentRating = slot === 'a' ? record.ratingB : record.ratingA;
  const opponent = battleOpponentForSlot(record, slot);
  return {
    battleId: record.id,
    format: record.format,
    slot,
    rated: record.rated,
    reason: record.reason,
    winnerSlot: record.winnerSlot,
    isDraw: record.isDraw,
    scores: { a: record.scoreA, b: record.scoreB },
    endedAt: record.endedAt,
    rating: { ...ownRating },
    opponent: {
      id: opponent.id,
      ratingBefore: opponentRating.before,
      ratingAfter: opponentRating.after,
      provisionalBefore: opponentRating.provisionalBefore,
      provisionalAfter: opponentRating.provisionalAfter,
    },
    review: record.review,
  };
}

export interface BattleEndPayload {
  battleId: string;
  slot: BattleSlot;
  result: BattleResultResponse;
  serverNow: number;
}

export interface BattleCurrentQuestionSnapshot {
  questionIndex: number;
  question: PublicBattleQuestion;
  startedAt: number;
  deadline: number;
  ownCorrect: number;
  answeredCount: number;
}

export interface BattleSnapshot {
  battleId: string;
  slot: BattleSlot;
  status: 'waiting' | 'active' | 'finished';
  totalQuestions: number;
  connected: Record<BattleSlot, boolean>;
  graceDeadline: number | null;
  serverNow: number;
  ownCorrect: number;
  ownAnswered: number;
  ownFinished: boolean;
  opponentAnswered: number;
  opponentFinished: boolean;
  currentQuestion: BattleCurrentQuestionSnapshot | null;
  result: BattleResultResponse | null;
  review: BattleReviewQuestion[];
}

export type BattleServerMessage =
  | { type: 'state'; snapshot: BattleSnapshot }
  | { type: 'question_start'; payload: QuestionStartPayload }
  | { type: 'answer_ack'; payload: AnswerAckPayload }
  | { type: 'progress'; payload: BattleProgressPayload }
  | {
      type: 'presence';
      payload: {
        connected: Record<BattleSlot, boolean>;
        graceDeadline: number | null;
        serverNow: number;
      };
    }
  | { type: 'battle_end'; payload: BattleEndPayload }
  | { type: 'error'; payload: { code: string; message: string } };

export type BattleClientMessage =
  | { type: 'submit'; questionIndex: number; selectedOptionId?: string; text?: string }
  | { type: 'forfeit' }
  | { type: 'ping'; at?: number };

export interface BattlePlayerProfile {
  id: string;
  rating: number;
  provisional: boolean;
  ratedGames: number;
  wins: number;
  losses: number;
  draws: number;
  createdAt: string;
}

export interface BattleHistoryItem {
  id: string;
  format: BattleFormat;
  playedAt: number;
  opponent: { id: string; rating: number; provisional: boolean };
  outcome: 'win' | 'loss' | 'draw';
  ownScore: number;
  opponentScore: number;
  ratingBefore: number;
  ratingAfter: number;
  ratingDelta: number;
  rated: boolean;
  reason: BattleEndReason;
}

export interface BattleMeResponse {
  player: BattlePlayerProfile;
  battles: BattleHistoryItem[];
}

export type BattleQueueStatus = 'idle' | 'queued' | 'matched';

export interface BattleQueueResponse {
  status: BattleQueueStatus;
  battleId?: string;
  matchedAt?: number;
  queueSize?: number;
}

export interface BattlePrivateInviteResponse {
  status: 'waiting' | 'matched';
  code: string;
  battleId?: string;
  expiresAt: number;
}

export interface BattleApi {
  getMe(userId: string): Promise<BattleMeResponse>;
  getQueue(userId: string): Promise<BattleQueueResponse>;
  joinQueue(userId: string): Promise<BattleQueueResponse>;
  leaveQueue(userId: string): Promise<BattleQueueResponse>;
  getBattle(userId: string, battleId: string): Promise<BattleResultResponse | null>;
  createPrivateInvite(userId: string): Promise<BattlePrivateInviteResponse>;
  getPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse>;
  joinPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse>;
  cancelPrivateInvite(userId: string, code: string): Promise<{ ok: boolean }>;
}
