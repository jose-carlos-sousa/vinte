import { describe, expect, it } from 'vitest';
import {
  buildBattleSnapshot,
  connectPlayerToBattle,
  createBattleState,
  disconnectPlayerFromBattle,
  forfeitBattle,
  nextBattleTickAt,
  selectBattleQuestions,
  submitBattleAnswer,
  tickBattle,
  type BattleEngineEvent,
  type BattlePlayerInfo,
  type BattleState,
} from '../shared/battle-engine';
import {
  BATTLE_QUESTION_TIME_MS,
  BATTLE_RECONNECT_GRACE_MS,
  BATTLE_WAITING_TIMEOUT_MS,
  type AnswerAckPayload,
  type QuestionStartPayload,
} from '../shared/battle-types';
import type { QuickItem } from '../shared/types';

const NOW = 1_700_000_000_000;

function mc(id: string, seconds = 20): QuickItem {
  return {
    id,
    questionId: id,
    examId: 'exam-1',
    examTitle: 'Matemática A — Prova 635 — 1.ª Fase 2026',
    subjectSlug: 'matematica-a',
    subjectName: 'Matemática A',
    examCode: '635',
    year: 2026,
    phaseLabel: '1.ª Fase',
    version: '1',
    number: id.replace('q', ''),
    points: 12,
    kind: 'multiple-choice',
    context: [],
    statement: [{ type: 'paragraph', text: `Pergunta ${id}` }],
    options: [
      { id: 'A', content: [{ type: 'paragraph', text: 'Opção A' }] },
      { id: 'B', content: [{ type: 'paragraph', text: 'Opção B' }] },
      { id: 'C', content: [{ type: 'paragraph', text: 'Opção C' }] },
      { id: 'D', content: [{ type: 'paragraph', text: 'Opção D' }] },
    ],
    correctOptionId: 'B',
    explanation: `Explicação ${id}.`,
    estimatedSeconds: seconds,
    topics: ['combinatoria'],
    source: {
      examPage: 1,
      criteriaPage: 2,
      examUrl: 'https://example.com/exam.pdf',
      criteriaUrl: 'https://example.com/criteria.pdf',
    },
  };
}

function sa(id: string, value = '5'): QuickItem {
  return {
    id,
    questionId: id,
    examId: 'exam-1',
    examTitle: 'Matemática A — Prova 635 — 1.ª Fase 2026',
    subjectSlug: 'matematica-a',
    subjectName: 'Matemática A',
    examCode: '635',
    year: 2026,
    phaseLabel: '1.ª Fase',
    version: '1',
    number: id.replace('q', ''),
    points: 12,
    kind: 'short-answer',
    context: [],
    statement: [{ type: 'paragraph', text: `Pergunta ${id}` }],
    correctAnswer: { value, accepted: [value, '5,0'] },
    explanation: `Explicação ${id}.`,
    estimatedSeconds: 30,
    topics: ['funcoes'],
    source: {
      examPage: 3,
      criteriaPage: 4,
      examUrl: 'https://example.com/exam.pdf',
      criteriaUrl: 'https://example.com/criteria.pdf',
    },
  };
}

function player(id: string, rating = 1200, ratingDeviation = 350, ratedGames = 0): BattlePlayerInfo {
  return { id, rating, ratingDeviation, volatility: 0.06, ratedGames };
}

function questions(count = 10): QuickItem[] {
  return Array.from({ length: count }, (_, index) => mc(`q${index + 1}`));
}

function createState(list: QuickItem[] = questions()): BattleState {
  return createBattleState({
    id: 'b_test',
    playerA: player('p_a'),
    playerB: player('p_b'),
    questions: list,
    createdAt: NOW,
  });
}

function eventsOf<T extends BattleEngineEvent['type']>(
  events: readonly BattleEngineEvent[],
  type: T,
): Array<Extract<BattleEngineEvent, { type: T }>> {
  return events.filter(
    (event): event is Extract<BattleEngineEvent, { type: T }> => event.type === type,
  );
}

function startBoth(
  state: BattleState,
  now = NOW,
): { events: BattleEngineEvent[]; a: QuestionStartPayload; b: QuestionStartPayload } {
  connectPlayerToBattle(state, 'a', now);
  const events = connectPlayerToBattle(state, 'b', now);
  const starts = eventsOf(events, 'question_start').map((event) => event.payload);
  if (starts.length !== 2) throw new Error('Expected a question_start for each player.');
  return { events, a: starts[0]!, b: starts[1]! };
}

function answer(
  state: BattleState,
  slot: 'a' | 'b',
  questionIndex: number,
  optionId: string,
  now: number,
): BattleEngineEvent[] {
  return submitBattleAnswer(state, slot, { questionIndex, selectedOptionId: optionId }, now);
}

describe('own-rhythm battle engine', () => {
  it('starts only after both players connect and hides answer keys', () => {
    const state = createState();
    expect(state.status).toBe('waiting');
    expect(state.totalQuestions).toBe(10);

    const firstEvents = connectPlayerToBattle(state, 'a', NOW);
    expect(state.status).toBe('waiting');
    expect(eventsOf(firstEvents, 'question_start')).toHaveLength(0);

    const secondEvents = connectPlayerToBattle(state, 'b', NOW + 100);
    expect(state.status).toBe('active');
    const starts = eventsOf(secondEvents, 'question_start');
    expect(starts).toHaveLength(2);
    expect(starts.map((event) => event.slot).sort()).toEqual(['a', 'b']);
    for (const event of starts) {
      const payload = event.payload;
      expect(payload.questionIndex).toBe(0);
      expect(payload.totalQuestions).toBe(10);
      expect(payload.startedAt).toBe(NOW + 100);
      expect(payload.deadline).toBe(NOW + 100 + BATTLE_QUESTION_TIME_MS);
      expect(payload.ownCorrect).toBe(0);
      const raw = payload.question as unknown as Record<string, unknown>;
      expect(raw.correctOptionId).toBeUndefined();
      expect(raw.correctAnswer).toBeUndefined();
      expect(raw.explanation).toBeUndefined();
    }

    const snapshot = buildBattleSnapshot(state, 'a', NOW + 100);
    expect(snapshot.currentQuestion?.questionIndex).toBe(0);
    expect(snapshot.currentQuestion?.question.id).toBe('q1');
    expect(snapshot.ownAnswered).toBe(0);
    expect(snapshot.ownFinished).toBe(false);
    expect(snapshot.review).toEqual([]);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('correctOptionId');
    expect(serialized).not.toContain('Explicação q1');
    expect(serialized).not.toContain('correctAnswer');
  });

  it('lets each player advance at their own rhythm without waiting for the opponent', () => {
    const state = createState();
    startBoth(state);
    const deadlineB = state.slots.b.deadline;

    let lastAckA: AnswerAckPayload | null = null;
    for (let index = 0; index < 10; index += 1) {
      const events = answer(state, 'a', index, 'B', NOW + 1000 + index * 100);
      const ack = eventsOf(events, 'answer_ack')[0]!.payload;
      lastAckA = ack;
      expect(ack.correct).toBe(true);
      expect(ack.questionIndex).toBe(index);
      expect(ack.answeredCount).toBe(index + 1);
      expect(ack.finished).toBe(index === 9);
      if (index < 9) {
        const next = eventsOf(events, 'question_start')[0]!.payload;
        expect(next.questionIndex).toBe(index + 1);
        expect(next.question.id).toBe(`q${index + 2}`);
        expect(next.deadline).toBe(NOW + 1000 + index * 100 + BATTLE_QUESTION_TIME_MS);
      } else {
        expect(eventsOf(events, 'question_start')).toHaveLength(0);
      }
      expect(state.slots.b.answers.length).toBe(0);
      expect(state.slots.b.deadline).toBe(deadlineB);
      expect(state.status).toBe('active');
    }
    expect(lastAckA?.finished).toBe(true);

    const snapshotA = buildBattleSnapshot(state, 'a', NOW + 3000);
    expect(snapshotA.ownFinished).toBe(true);
    expect(snapshotA.ownCorrect).toBe(10);
    expect(snapshotA.currentQuestion).toBeNull();
    expect(snapshotA.opponentAnswered).toBe(0);
    const snapshotB = buildBattleSnapshot(state, 'b', NOW + 3000);
    expect(snapshotB.currentQuestion?.questionIndex).toBe(0);
    expect(snapshotB.ownFinished).toBe(false);

    let finalEvents: BattleEngineEvent[] = [];
    for (let index = 0; index < 10; index += 1) {
      const correct = index < 5;
      finalEvents = answer(state, 'b', index, correct ? 'B' : 'A', NOW + 4000 + index * 100);
      const ack = eventsOf(finalEvents, 'answer_ack')[0]!.payload;
      expect(ack.correct).toBe(correct);
      expect(ack.finished).toBe(index === 9);
    }

    expect(state.status).toBe('finished');
    expect(state.winnerSlot).toBe('a');
    expect(state.isDraw).toBe(false);
    expect(state.endReason).toBe('completed');
    expect(state.slots.a.answers).toHaveLength(10);
    expect(state.slots.b.answers).toHaveLength(10);
    const ends = eventsOf(finalEvents, 'battle_end');
    expect(ends).toHaveLength(2);
    const endA = ends.find((event) => event.slot === 'a')!.payload.result;
    const endB = ends.find((event) => event.slot === 'b')!.payload.result;
    expect(endA.scores).toEqual({ a: 10, b: 5 });
    expect(endA.winnerSlot).toBe('a');
    expect(endA.slot).toBe('a');
    expect(endB.opponent.id).toBe('p_a');
    expect(endA.rating.delta).toBeGreaterThan(0);
    expect(endA.opponent.ratingAfter).toBeLessThan(1200);
    expect(endA.review).toHaveLength(10);
    expect(endA.review[0]!.answer.correctOptionId).toBe('B');
    expect(endA.review[0]!.answer.explanation).toBe('Explicação q1.');
    expect(endA.review[0]!.submissions).toEqual({
      a: { answered: true, correct: true, timedOut: false },
      b: { answered: true, correct: true, timedOut: false },
    });
    expect(endA.review[5]!.submissions.b.correct).toBe(false);
    expect(state.finishedRecord?.rated).toBe(true);
    expect(state.finishedRecord?.playerAId).toBe('p_a');
  });

  it('expires each question independently at 30 seconds and advances automatically', () => {
    const state = createState();
    startBoth(state);
    answer(state, 'a', 0, 'B', NOW + 1000);

    const events = tickBattle(state, NOW + BATTLE_QUESTION_TIME_MS);
    const acks = eventsOf(events, 'answer_ack');
    expect(acks).toHaveLength(1);
    expect(acks[0]!.slot).toBe('b');
    expect(acks[0]!.payload).toMatchObject({
      questionIndex: 0,
      correct: false,
      timedOut: true,
      finished: false,
      answeredCount: 1,
    });
    const starts = eventsOf(events, 'question_start');
    expect(starts).toHaveLength(1);
    expect(starts[0]!.slot).toBe('b');
    expect(starts[0]!.payload.questionIndex).toBe(1);
    expect(starts[0]!.payload.deadline).toBe(NOW + 2 * BATTLE_QUESTION_TIME_MS);
    expect(state.slots.a.answers).toHaveLength(1);
    expect(state.slots.b.answers).toHaveLength(1);
    expect(eventsOf(events, 'progress')[0]!.payload).toMatchObject({
      a: { answered: 1, finished: false },
      b: { answered: 1, finished: false },
    });
  });

  it('catches up multiple missed questions in one tick', () => {
    const state = createState();
    startBoth(state);
    const events = tickBattle(state, NOW + 3 * BATTLE_QUESTION_TIME_MS + 100);
    const acksA = eventsOf(events, 'answer_ack').filter((event) => event.slot === 'a');
    expect(acksA.map((event) => event.payload.questionIndex)).toEqual([0, 1, 2]);
    expect(state.slots.a.answers).toHaveLength(3);
    expect(state.slots.a.deadline).toBe(NOW + 4 * BATTLE_QUESTION_TIME_MS);
    const startsA = eventsOf(events, 'question_start').filter((event) => event.slot === 'a');
    expect(startsA.map((event) => event.payload.questionIndex)).toEqual([1, 2, 3]);
    const snapshot = buildBattleSnapshot(state, 'a', NOW + 3 * BATTLE_QUESTION_TIME_MS + 100);
    expect(snapshot.currentQuestion?.questionIndex).toBe(3);
  });

  it('rejects empty, invalid and late submissions with structured errors', () => {
    const state = createState([sa('q1', '5'), ...questions(9)]);
    startBoth(state);
    const empty = submitBattleAnswer(state, 'a', { questionIndex: 0, text: '   ' }, NOW + 10);
    expect(empty[0]).toMatchObject({ type: 'error', payload: { code: 'empty_answer' } });
    const wrongIndex = submitBattleAnswer(state, 'a', { questionIndex: 3, text: '5' }, NOW + 20);
    expect(wrongIndex[0]).toMatchObject({ type: 'error', payload: { code: 'invalid_question' } });

    const correct = submitBattleAnswer(state, 'a', { questionIndex: 0, text: '5,0' }, NOW + 100);
    const ack = eventsOf(correct, 'answer_ack')[0]!.payload;
    expect(ack).toMatchObject({ questionIndex: 0, correct: true, timedOut: false });

    const lateState = createState();
    startBoth(lateState);
    const late = submitBattleAnswer(
      lateState,
      'a',
      { questionIndex: 0, selectedOptionId: 'B' },
      NOW + BATTLE_QUESTION_TIME_MS + 1,
    );
    expect(eventsOf(late, 'error')[0]!.payload.code).toBe('timeout');
    expect(eventsOf(late, 'answer_ack')[0]!.payload).toMatchObject({
      questionIndex: 0,
      timedOut: true,
      correct: false,
    });
    expect(lateState.slots.a.answers).toHaveLength(1);
    expect(eventsOf(late, 'question_start')[0]!.payload.questionIndex).toBe(1);
    expect(lateState.slots.a.answers[0]!.timedOut).toBe(true);
  });

  it('ends a tied match as a completed ranked draw', () => {
    const state = createState();
    startBoth(state);
    for (let index = 0; index < 10; index += 1) {
      const optionA = index % 2 === 0 ? 'B' : 'A';
      const optionB = index % 2 === 0 ? 'A' : 'B';
      answer(state, 'a', index, optionA, NOW + 500 + index * 50);
      const events = answer(state, 'b', index, optionB, NOW + 1000 + index * 50);
      if (index === 9) {
        const ends = eventsOf(events, 'battle_end');
        expect(ends).toHaveLength(2);
        expect(ends[0]!.payload.result.scores).toEqual({ a: 5, b: 5 });
      }
    }
    expect(state.status).toBe('finished');
    expect(state.isDraw).toBe(true);
    expect(state.winnerSlot).toBeUndefined();
    expect(state.finishedRecord?.rated).toBe(true);
    expect(state.finishedRecord?.isDraw).toBe(true);
    expect(state.ratingUpdates!.a!.delta).toBe(0);
    expect(state.ratingUpdates!.b!.delta).toBe(0);
  });

  it('awards a forfeit win with rating changes and records unanswered questions', () => {
    const state = createState();
    startBoth(state);
    answer(state, 'a', 0, 'B', NOW + 500);
    const events = forfeitBattle(state, 'b', NOW + 900);
    expect(state.status).toBe('finished');
    expect(state.winnerSlot).toBe('a');
    expect(state.endReason).toBe('forfeit');
    expect(state.ratingUpdates!.a!.after).toBeGreaterThan(1200);
    expect(state.ratingUpdates!.b!.after).toBeLessThan(1200);
    const result = eventsOf(events, 'battle_end')[0]!.payload.result;
    expect(result.reason).toBe('forfeit');
    expect(result.scores).toEqual({ a: 1, b: 0 });
    expect(result.review).toHaveLength(10);
    expect(result.review[1]!.submissions.b).toEqual({
      answered: false,
      correct: false,
      timedOut: false,
    });
  });

  it('ignores a forfeit from a player who already finished', () => {
    const state = createState();
    startBoth(state);
    for (let index = 0; index < 10; index += 1) {
      answer(state, 'a', index, 'B', NOW + 500 + index * 50);
    }
    expect(forfeitBattle(state, 'a', NOW + 1200)).toHaveLength(0);
    expect(state.status).toBe('active');
  });

  it('abandons a waiting battle without rating changes', () => {
    const state = createState();
    connectPlayerToBattle(state, 'a', NOW);
    expect(tickBattle(state, NOW + BATTLE_WAITING_TIMEOUT_MS - 1)).toHaveLength(0);
    const events = tickBattle(state, NOW + BATTLE_WAITING_TIMEOUT_MS);
    expect(state.status).toBe('finished');
    expect(state.endReason).toBe('abandoned');
    expect(state.ratingUpdates).toBeUndefined();
    const result = eventsOf(events, 'battle_end')[0]!.payload.result;
    expect(result.rated).toBe(false);
    expect(result.rating.delta).toBe(0);
    expect(result.winnerSlot).toBeNull();
  });

  it('handles reconnect grace and forfeits an unfinished disconnected player', () => {
    const state = createState();
    startBoth(state);
    answer(state, 'a', 0, 'B', NOW + 500);
    const offline = disconnectPlayerFromBattle(state, 'b', NOW + 1000);
    expect(eventsOf(offline, 'presence')[0]!.payload).toMatchObject({
      connected: { a: true, b: false },
      graceDeadline: NOW + 1000 + BATTLE_RECONNECT_GRACE_MS,
    });
    const back = connectPlayerToBattle(state, 'b', NOW + 3000);
    expect(eventsOf(back, 'presence')[0]!.payload.graceDeadline).toBeNull();

    disconnectPlayerFromBattle(state, 'b', NOW + 4000);
    expect(
      tickBattle(state, NOW + 4000 + BATTLE_RECONNECT_GRACE_MS - 1),
    ).toHaveLength(0);
    const events = tickBattle(state, NOW + 4000 + BATTLE_RECONNECT_GRACE_MS);
    expect(state.status).toBe('finished');
    expect(state.winnerSlot).toBe('a');
    expect(state.endReason).toBe('forfeit');
    expect(eventsOf(events, 'battle_end')).toHaveLength(2);
  });

  it('does not forfeit a finished player who disconnects while waiting', () => {
    const state = createState();
    startBoth(state);
    for (let index = 0; index < 10; index += 1) {
      answer(state, 'a', index, 'B', NOW + 500 + index * 50);
    }
    disconnectPlayerFromBattle(state, 'a', NOW + 2000);
    const ticked = tickBattle(state, NOW + 2000 + BATTLE_RECONNECT_GRACE_MS + 1000);
    expect(ticked).toHaveLength(0);
    expect(state.status).toBe('active');
    for (let index = 0; index < 10; index += 1) {
      const events = answer(state, 'b', index, 'B', NOW + 3000 + index * 50);
      if (index === 9) {
        expect(state.status).toBe('finished');
        expect(state.isDraw).toBe(true);
        expect(eventsOf(events, 'battle_end')).toHaveLength(2);
      }
    }
  });

  it('abandons without rating when both unfinished players stay disconnected', () => {
    const state = createState();
    startBoth(state);
    disconnectPlayerFromBattle(state, 'a', NOW + 1000);
    disconnectPlayerFromBattle(state, 'b', NOW + 2000);
    const events = tickBattle(state, NOW + 2000 + BATTLE_RECONNECT_GRACE_MS);
    expect(state.status).toBe('finished');
    expect(state.endReason).toBe('abandoned');
    expect(state.ratingUpdates).toBeUndefined();
    expect(eventsOf(events, 'battle_end')[0]!.payload.result.rated).toBe(false);
  });

  it('reports the next timer tick and finished snapshots', () => {
    const state = createState();
    expect(nextBattleTickAt(state)).toBe(NOW + BATTLE_WAITING_TIMEOUT_MS);
    startBoth(state);
    expect(nextBattleTickAt(state)).toBe(NOW + BATTLE_QUESTION_TIME_MS);
    for (let index = 0; index < 10; index += 1) {
      answer(state, 'a', index, 'B', NOW + 100 + index * 10);
      answer(state, 'b', index, 'A', NOW + 200 + index * 10);
    }
    expect(nextBattleTickAt(state)).toBeNull();
    const snapshot = buildBattleSnapshot(state, 'a', NOW + 5000);
    expect(snapshot.status).toBe('finished');
    expect(snapshot.result?.winnerSlot).toBe('a');
    expect(snapshot.result?.scores).toEqual({ a: 10, b: 0 });
    expect(snapshot.ownFinished).toBe(true);
    expect(snapshot.opponentFinished).toBe(true);
    expect(snapshot.review).toHaveLength(10);
    expect(buildBattleSnapshot(state, 'b', NOW + 5000).result?.winnerSlot).toBe('a');
    expect(tickBattle(state, NOW + 60_000)).toHaveLength(0);
  });

  it('selects 10 unique questions for a battle', () => {
    const pool = Array.from({ length: 12 }, (_, index) => mc(`q${index + 1}`));
    const selected = selectBattleQuestions(pool, 10);
    expect(selected).toHaveLength(10);
    expect(new Set(selected.map((item) => item.id)).size).toBe(10);
    expect(selectBattleQuestions(pool.slice(0, 4), 10)).toHaveLength(4);
    expect(createState(pool.slice(0, 4)).totalQuestions).toBe(4);
  });
});
