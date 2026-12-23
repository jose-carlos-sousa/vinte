import { randomInt } from './battle-crypto';
import {
  BATTLE_FORMAT,
  BATTLE_QUESTION_COUNT,
  BATTLE_QUESTION_TIME_MS,
  BATTLE_RECONNECT_GRACE_MS,
  BATTLE_WAITING_TIMEOUT_MS,
  answerRevealFor,
  battleResultForSlot,
  otherBattleSlot,
  toPublicBattleQuestion,
  type AnswerAckPayload,
  type BattleAnswerView,
  type BattleEndPayload,
  type BattleEndReason,
  type BattleFinishedRecord,
  type BattleFormat,
  type BattlePlayerRatingUpdate,
  type BattleProgressPayload,
  type BattleRatingChange,
  type BattleResultResponse,
  type BattleReviewQuestion,
  type BattleSlot,
  type BattleSnapshot,
  type QuestionStartPayload,
} from './battle-types';
import { gradeObjectiveQuestion } from './scoring';
import type { QuickItem } from './types';
import {
  applyBattleRatingUpdate,
  GLICKO2_DEFAULTS,
  isProvisionalRating,
  type GlickoConfig,
} from './glicko2';

export interface BattlePlayerInfo {
  id: string;
  rating: number;
  ratingDeviation: number;
  volatility: number;
  ratedGames: number;
  lastRatedAt?: string;
}

export interface BattleAnswerInternal {
  questionId: string;
  answeredAt: number;
  correct: boolean;
  timedOut: boolean;
  selectedOptionId?: string;
  text?: string;
}

export interface BattleSlotProgress {
  answers: BattleAnswerInternal[];
  startedAt?: number;
  deadline?: number;
  finishedAt?: number;
}

export interface BattleState {
  id: string;
  format: BattleFormat;
  status: 'waiting' | 'active' | 'finished';
  playerA: BattlePlayerInfo;
  playerB: BattlePlayerInfo;
  totalQuestions: number;
  questions: QuickItem[];
  createdAt: number;
  slots: Record<BattleSlot, BattleSlotProgress>;
  connected: Record<BattleSlot, boolean>;
  disconnected: Partial<Record<BattleSlot, number>>;
  forfeitDeadline?: number;
  startedAt?: number;
  endedAt?: number;
  winnerSlot?: BattleSlot;
  isDraw: boolean;
  endReason?: BattleEndReason;
  ratingUpdates?: Partial<Record<BattleSlot, BattlePlayerRatingUpdate>>;
  finishedRecord?: BattleFinishedRecord;
}

export type BattleEngineEvent =
  | { type: 'question_start'; slot: BattleSlot; payload: QuestionStartPayload }
  | { type: 'answer_ack'; slot: BattleSlot; payload: AnswerAckPayload }
  | { type: 'progress'; payload: BattleProgressPayload }
  | {
      type: 'presence';
      payload: {
        connected: Record<BattleSlot, boolean>;
        graceDeadline: number | null;
        serverNow: number;
      };
    }
  | { type: 'battle_end'; slot: BattleSlot; payload: BattleEndPayload }
  | { type: 'error'; slot: BattleSlot; payload: { code: string; message: string } };

export interface CreateBattleInput {
  id: string;
  format?: BattleFormat;
  playerA: BattlePlayerInfo;
  playerB: BattlePlayerInfo;
  questions: QuickItem[];
  createdAt: number;
}

export function selectBattleQuestions(
  items: readonly QuickItem[],
  limit = BATTLE_QUESTION_COUNT,
): QuickItem[] {
  const pool = [...items];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const current = pool[index];
    pool[index] = pool[swapIndex] as QuickItem;
    pool[swapIndex] = current as QuickItem;
  }
  return pool.slice(0, Math.min(limit, pool.length));
}

export function createBattleState(input: CreateBattleInput): BattleState {
  const totalQuestions = Math.min(BATTLE_QUESTION_COUNT, input.questions.length);
  if (totalQuestions < 1) throw new Error('A battle needs at least one Quick question.');
  return {
    id: input.id,
    format: input.format ?? BATTLE_FORMAT,
    status: 'waiting',
    playerA: { ...input.playerA },
    playerB: { ...input.playerB },
    totalQuestions,
    questions: input.questions.slice(0, totalQuestions),
    createdAt: input.createdAt,
    slots: {
      a: { answers: [] },
      b: { answers: [] },
    },
    connected: { a: false, b: false },
    disconnected: {},
    isDraw: false,
  };
}

export function battlePlayerFromGlicko(
  id: string,
  rating: {
    rating: number;
    ratingDeviation: number;
    volatility: number;
    ratedGames: number;
    lastRatedAt?: string;
  },
): BattlePlayerInfo {
  return {
    id,
    rating: rating.rating,
    ratingDeviation: rating.ratingDeviation,
    volatility: rating.volatility,
    ratedGames: rating.ratedGames,
    lastRatedAt: rating.lastRatedAt,
  };
}

function slotInfo(state: BattleState, slot: BattleSlot): BattlePlayerInfo {
  return slot === 'a' ? state.playerA : state.playerB;
}

function correctCount(progress: BattleSlotProgress): number {
  return progress.answers.reduce((sum, answer) => sum + (answer.correct ? 1 : 0), 0);
}

function isSlotFinished(state: BattleState, slot: BattleSlot): boolean {
  return state.slots[slot].answers.length >= state.totalQuestions;
}

function scoresOf(state: BattleState): { a: number; b: number } {
  return {
    a: correctCount(state.slots.a),
    b: correctCount(state.slots.b),
  };
}

function progressEvent(state: BattleState, now: number): BattleEngineEvent {
  const entryFor = (slot: BattleSlot) => ({
    answered: state.slots[slot].answers.length,
    finished: isSlotFinished(state, slot),
  });
  return {
    type: 'progress',
    payload: {
      a: entryFor('a'),
      b: entryFor('b'),
      serverNow: now,
    },
  };
}

function presenceEvent(state: BattleState, now: number): BattleEngineEvent {
  return {
    type: 'presence',
    payload: {
      connected: { ...state.connected },
      graceDeadline: state.forfeitDeadline ?? null,
      serverNow: now,
    },
  };
}

function recomputeForfeitDeadline(state: BattleState): void {
  if (state.status !== 'active') {
    state.forfeitDeadline = undefined;
    return;
  }
  const disconnectedUnfinished = (['a', 'b'] as const).filter(
    (slot) => !isSlotFinished(state, slot) && state.disconnected[slot] !== undefined,
  );
  if (disconnectedUnfinished.length === 0) {
    state.forfeitDeadline = undefined;
    return;
  }
  if (disconnectedUnfinished.length === 2) {
    state.forfeitDeadline =
      Math.max(state.disconnected.a ?? 0, state.disconnected.b ?? 0) + BATTLE_RECONNECT_GRACE_MS;
    return;
  }
  const slot = disconnectedUnfinished[0]!;
  state.forfeitDeadline = (state.disconnected[slot] ?? 0) + BATTLE_RECONNECT_GRACE_MS;
}

function questionStartEvent(state: BattleState, slot: BattleSlot, now: number): BattleEngineEvent[] {
  const progress = state.slots[slot];
  if (isSlotFinished(state, slot)) return [];
  const questionIndex = progress.answers.length;
  const question = state.questions[questionIndex];
  if (!question) return [];
  progress.startedAt ??= now;
  progress.deadline ??= progress.startedAt + BATTLE_QUESTION_TIME_MS;
  return [
    {
      type: 'question_start',
      slot,
      payload: {
        questionIndex,
        totalQuestions: state.totalQuestions,
        question: toPublicBattleQuestion(question),
        startedAt: progress.startedAt,
        deadline: progress.deadline,
        ownCorrect: correctCount(progress),
        answeredCount: progress.answers.length,
        serverNow: now,
      },
    },
  ];
}

function startNextQuestion(state: BattleState, slot: BattleSlot, now: number): BattleEngineEvent[] {
  const progress = state.slots[slot];
  if (isSlotFinished(state, slot)) return [];
  progress.startedAt = now;
  progress.deadline = now + BATTLE_QUESTION_TIME_MS;
  return questionStartEvent(state, slot, now);
}

function startBattle(state: BattleState, now: number): BattleEngineEvent[] {
  state.status = 'active';
  state.startedAt = now;
  const events: BattleEngineEvent[] = [];
  events.push(...startNextQuestion(state, 'a', now));
  events.push(...startNextQuestion(state, 'b', now));
  events.push(progressEvent(state, now));
  return events;
}

function reviewFor(state: BattleState, questionIndex: number): BattleReviewQuestion {
  const question = state.questions[questionIndex];
  if (!question) throw new Error(`Question ${questionIndex} does not exist.`);
  const viewFor = (slot: BattleSlot): BattleAnswerView => {
    const answer = state.slots[slot].answers[questionIndex];
    if (!answer) return { answered: false, correct: false, timedOut: false };
    return { answered: true, correct: answer.correct, timedOut: answer.timedOut };
  };
  return {
    questionIndex,
    question: toPublicBattleQuestion(question),
    submissions: { a: viewFor('a'), b: viewFor('b') },
    answer: answerRevealFor(question),
  };
}

export function buildBattleReview(state: BattleState): BattleReviewQuestion[] {
  return Array.from({ length: state.totalQuestions }, (_, index) => reviewFor(state, index));
}

function ratingChangeFromInfo(state: BattleState, slot: BattleSlot): BattleRatingChange {
  const info = slotInfo(state, slot);
  const update = state.ratingUpdates?.[slot];
  if (update) {
    return {
      before: update.before,
      after: update.after,
      delta: update.delta,
      provisionalBefore: update.provisionalBefore,
      provisionalAfter: update.provisionalAfter,
      ratedGames: update.ratedGames,
    };
  }
  return {
    before: info.rating,
    after: info.rating,
    delta: 0,
    provisionalBefore: isProvisionalRating(info),
    provisionalAfter: isProvisionalRating(info),
    ratedGames: info.ratedGames,
  };
}

function finishBattle(
  state: BattleState,
  options: { winnerSlot: BattleSlot | null; reason: BattleEndReason; rated: boolean },
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  if (state.status === 'finished') return [];
  state.status = 'finished';
  state.endedAt = now;
  state.forfeitDeadline = undefined;
  state.winnerSlot = options.winnerSlot ?? undefined;
  state.endReason = options.reason;
  state.isDraw = options.reason === 'completed' && options.winnerSlot === null;

  if (options.rated) {
    const scoreA: 0 | 0.5 | 1 =
      options.winnerSlot === 'a' ? 1 : options.winnerSlot === 'b' ? 0 : 0.5;
    const beforeA = state.playerA;
    const beforeB = state.playerB;
    const next = applyBattleRatingUpdate(
      {
        rating: beforeA.rating,
        ratingDeviation: beforeA.ratingDeviation,
        volatility: beforeA.volatility,
        ratedGames: beforeA.ratedGames,
        lastRatedAt: beforeA.lastRatedAt,
      },
      {
        rating: beforeB.rating,
        ratingDeviation: beforeB.ratingDeviation,
        volatility: beforeB.volatility,
        ratedGames: beforeB.ratedGames,
        lastRatedAt: beforeB.lastRatedAt,
      },
      scoreA,
      now,
      config,
    );
    const ratedAt = new Date(now).toISOString();
    const updateFor = (
      before: BattlePlayerInfo,
      after: ReturnType<typeof applyBattleRatingUpdate>['a'],
    ): BattlePlayerRatingUpdate => ({
      before: before.rating,
      after: after.rating,
      delta: after.rating - before.rating,
      provisionalBefore: isProvisionalRating(before, config),
      provisionalAfter: isProvisionalRating(after, config),
      ratedGames: after.ratedGames,
      ratingDeviation: after.ratingDeviation,
      volatility: after.volatility,
      lastRatedAt: after.lastRatedAt ?? ratedAt,
    });
    state.ratingUpdates = {
      a: updateFor(beforeA, next.a),
      b: updateFor(beforeB, next.b),
    };
    state.playerA = {
      ...beforeA,
      rating: next.a.rating,
      ratingDeviation: next.a.ratingDeviation,
      volatility: next.a.volatility,
      ratedGames: next.a.ratedGames,
      lastRatedAt: next.a.lastRatedAt,
    };
    state.playerB = {
      ...beforeB,
      rating: next.b.rating,
      ratingDeviation: next.b.ratingDeviation,
      volatility: next.b.volatility,
      ratedGames: next.b.ratedGames,
      lastRatedAt: next.b.lastRatedAt,
    };
  }

  const scores = scoresOf(state);
  const record: BattleFinishedRecord = {
    id: state.id,
    format: state.format,
    playerAId: state.playerA.id,
    playerBId: state.playerB.id,
    scoreA: scores.a,
    scoreB: scores.b,
    winnerSlot: options.winnerSlot,
    isDraw: state.isDraw,
    rated: options.rated,
    reason: options.reason,
    createdAt: state.createdAt,
    endedAt: now,
    ratingA: ratingChangeFromInfo(state, 'a'),
    ratingB: ratingChangeFromInfo(state, 'b'),
    review: buildBattleReview(state),
  };
  state.finishedRecord = record;

  const events: BattleEngineEvent[] = [];
  for (const slot of ['a', 'b'] as const) {
    const result: BattleResultResponse = battleResultForSlot(record, slot);
    events.push({
      type: 'battle_end',
      slot,
      payload: { battleId: state.id, slot, result, serverNow: now },
    });
  }
  return events;
}

function expireSlotAtDeadline(
  state: BattleState,
  slot: BattleSlot,
  at: number,
): BattleEngineEvent[] {
  const progress = state.slots[slot];
  if (isSlotFinished(state, slot)) return [];
  const questionIndex = progress.answers.length;
  const question = state.questions[questionIndex];
  if (!question) return [];
  const answeredAt = progress.deadline ?? at;
  progress.answers.push({
    questionId: question.id,
    answeredAt,
    correct: false,
    timedOut: true,
  });
  progress.startedAt = undefined;
  progress.deadline = undefined;
  const finished = isSlotFinished(state, slot);
  if (finished) progress.finishedAt = answeredAt;
  const events: BattleEngineEvent[] = [
    {
      type: 'answer_ack',
      slot,
      payload: {
        questionIndex,
        correct: false,
        timedOut: true,
        ownCorrect: correctCount(progress),
        answeredCount: progress.answers.length,
        finished,
        serverNow: answeredAt,
      },
    },
  ];
  if (!finished) events.push(...startNextQuestion(state, slot, answeredAt));
  return events;
}

function collectDueTimeouts(
  state: BattleState,
  slot: BattleSlot,
  now: number,
): BattleEngineEvent[] {
  const events: BattleEngineEvent[] = [];
  const progress = state.slots[slot];
  let guard = 0;
  while (
    !isSlotFinished(state, slot) &&
    progress.deadline !== undefined &&
    now >= progress.deadline &&
    guard <= state.totalQuestions + 1
  ) {
    guard += 1;
    events.push(...expireSlotAtDeadline(state, slot, progress.deadline));
  }
  return events;
}

function finalizeIfBothFinished(
  state: BattleState,
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  if (state.status !== 'active') return [];
  if (!isSlotFinished(state, 'a') || !isSlotFinished(state, 'b')) return [];
  const scores = scoresOf(state);
  const winner: BattleSlot | null =
    scores.a > scores.b ? 'a' : scores.b > scores.a ? 'b' : null;
  return finishBattle(state, { winnerSlot: winner, reason: 'completed', rated: true }, now, config);
}

export function connectPlayerToBattle(
  state: BattleState,
  slot: BattleSlot,
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  if (state.status === 'finished') return [];
  state.connected[slot] = true;
  delete state.disconnected[slot];
  recomputeForfeitDeadline(state);
  const events: BattleEngineEvent[] = [presenceEvent(state, now)];
  if (state.status === 'waiting' && state.connected.a && state.connected.b) {
    events.push(...startBattle(state, now));
  } else if (state.status === 'active') {
    events.push(...tickBattle(state, now, config));
  }
  return events;
}

export function disconnectPlayerFromBattle(
  state: BattleState,
  slot: BattleSlot,
  now: number,
): BattleEngineEvent[] {
  if (state.status === 'finished') {
    state.connected[slot] = false;
    return [];
  }
  state.connected[slot] = false;
  state.disconnected[slot] = now;
  recomputeForfeitDeadline(state);
  return [presenceEvent(state, now)];
}

export function submitBattleAnswer(
  state: BattleState,
  slot: BattleSlot,
  message: { questionIndex?: number; selectedOptionId?: string; text?: string },
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  const error = (code: string, text: string): BattleEngineEvent[] => [
    { type: 'error', slot, payload: { code, message: text } },
  ];
  if (state.status !== 'active') {
    return error('not_active', 'A batalha não está ativa.');
  }
  if (isSlotFinished(state, slot)) {
    return error('finished', 'Já respondeste a todas as perguntas.');
  }
  const progress = state.slots[slot];

  const dueTimeouts = collectDueTimeouts(state, slot, now);
  if (dueTimeouts.length > 0) {
    const events: BattleEngineEvent[] = [
      ...error('timeout', 'O tempo desta pergunta terminou.'),
      ...dueTimeouts,
      progressEvent(state, now),
    ];
    events.push(...finalizeIfBothFinished(state, now, config));
    return events;
  }

  if (message.questionIndex !== progress.answers.length) {
    return error('invalid_question', 'Essa pergunta já terminou.');
  }
  const questionIndex = progress.answers.length;
  const question = state.questions[questionIndex];
  if (!question) return error('invalid_question', 'Pergunta inválida.');

  if (question.kind === 'multiple-choice') {
    const selectedOptionId = message.selectedOptionId?.trim();
    if (!selectedOptionId) {
      return error('empty_answer', 'Escolhe uma opção antes de responder.');
    }
    if (!(question.options ?? []).some((option) => option.id === selectedOptionId)) {
      return error('invalid_option', 'Opção inválida.');
    }
  } else if (!message.text?.trim()) {
    return error('empty_answer', 'Escreve a tua resposta antes de responder.');
  }

  const response =
    question.kind === 'multiple-choice'
      ? { selectedOptionId: message.selectedOptionId?.trim() }
      : { text: message.text?.trim() };
  const graded = gradeObjectiveQuestion(question, response);
  if (!graded.answered) {
    return error('empty_answer', 'Responde antes de enviar.');
  }

  progress.answers.push({
    questionId: question.id,
    answeredAt: now,
    correct: graded.correct,
    timedOut: false,
    selectedOptionId:
      question.kind === 'multiple-choice' ? message.selectedOptionId?.trim() : undefined,
    text: question.kind === 'short-answer' ? message.text?.trim() : undefined,
  });
  progress.startedAt = undefined;
  progress.deadline = undefined;
  const finished = isSlotFinished(state, slot);
  if (finished) progress.finishedAt = now;

  const events: BattleEngineEvent[] = [
    {
      type: 'answer_ack',
      slot,
      payload: {
        questionIndex,
        correct: graded.correct,
        timedOut: false,
        ownCorrect: correctCount(progress),
        answeredCount: progress.answers.length,
        finished,
        serverNow: now,
      },
    },
  ];
  if (!finished) events.push(...startNextQuestion(state, slot, now));
  events.push(progressEvent(state, now));
  events.push(...finalizeIfBothFinished(state, now, config));
  return events;
}

export function forfeitBattle(
  state: BattleState,
  slot: BattleSlot,
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  if (state.status === 'finished') return [];
  if (state.status === 'waiting') {
    return finishBattle(state, { winnerSlot: null, reason: 'abandoned', rated: false }, now, config);
  }
  if (isSlotFinished(state, slot)) return [];
  return finishBattle(
    state,
    { winnerSlot: otherBattleSlot(slot), reason: 'forfeit', rated: true },
    now,
    config,
  );
}

export function tickBattle(
  state: BattleState,
  now: number,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleEngineEvent[] {
  if (state.status === 'finished') return [];
  if (state.status === 'waiting') {
    if (now >= state.createdAt + BATTLE_WAITING_TIMEOUT_MS) {
      return finishBattle(state, { winnerSlot: null, reason: 'abandoned', rated: false }, now, config);
    }
    return [];
  }

  if (state.forfeitDeadline !== undefined && now >= state.forfeitDeadline) {
    const disconnectedUnfinished = (['a', 'b'] as const).filter(
      (slot) => !isSlotFinished(state, slot) && state.disconnected[slot] !== undefined,
    );
    if (disconnectedUnfinished.length === 2) {
      return finishBattle(state, { winnerSlot: null, reason: 'abandoned', rated: false }, now, config);
    }
    if (disconnectedUnfinished.length === 1) {
      const forfeitingSlot = disconnectedUnfinished[0]!;
      return finishBattle(
        state,
        { winnerSlot: otherBattleSlot(forfeitingSlot), reason: 'forfeit', rated: true },
        now,
        config,
      );
    }
    state.forfeitDeadline = undefined;
  }

  const events: BattleEngineEvent[] = [];
  let changed = false;
  for (const slot of ['a', 'b'] as const) {
    const slotEvents = collectDueTimeouts(state, slot, now);
    if (slotEvents.length > 0) {
      changed = true;
      events.push(...slotEvents);
    }
  }
  if (changed) {
    events.push(progressEvent(state, now));
  }
  events.push(...finalizeIfBothFinished(state, now, config));
  return events;
}

export function nextBattleTickAt(state: BattleState): number | null {
  if (state.status === 'finished') return null;
  if (state.status === 'waiting') return state.createdAt + BATTLE_WAITING_TIMEOUT_MS;
  const candidates: number[] = [];
  if (state.forfeitDeadline !== undefined) candidates.push(state.forfeitDeadline);
  for (const slot of ['a', 'b'] as const) {
    const progress = state.slots[slot];
    if (!isSlotFinished(state, slot) && progress.deadline !== undefined) {
      candidates.push(progress.deadline);
    }
  }
  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

export function buildBattleSnapshot(
  state: BattleState,
  slot: BattleSlot,
  now: number,
): BattleSnapshot {
  const ownProgress = state.slots[slot];
  const opponentSlot = otherBattleSlot(slot);
  const opponentProgress = state.slots[opponentSlot];
  const ownFinished = isSlotFinished(state, slot);
  const result =
    state.status === 'finished' && state.finishedRecord
      ? battleResultForSlot(state.finishedRecord, slot)
      : null;

  let currentQuestion: BattleSnapshot['currentQuestion'] = null;
  if (state.status === 'active' && !ownFinished) {
    const questionIndex = ownProgress.answers.length;
    const question = state.questions[questionIndex];
    if (question && ownProgress.startedAt !== undefined && ownProgress.deadline !== undefined) {
      currentQuestion = {
        questionIndex,
        question: toPublicBattleQuestion(question),
        startedAt: ownProgress.startedAt,
        deadline: ownProgress.deadline,
        ownCorrect: correctCount(ownProgress),
        answeredCount: ownProgress.answers.length,
      };
    }
  }

  return {
    battleId: state.id,
    slot,
    status: state.status,
    totalQuestions: state.totalQuestions,
    connected: { ...state.connected },
    graceDeadline: state.forfeitDeadline ?? null,
    serverNow: now,
    ownCorrect: correctCount(ownProgress),
    ownAnswered: ownProgress.answers.length,
    ownFinished,
    opponentAnswered: opponentProgress.answers.length,
    opponentFinished: isSlotFinished(state, opponentSlot),
    currentQuestion,
    result,
    review: result?.review ?? [],
  };
}

