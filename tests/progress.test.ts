import { describe, expect, it } from 'vitest';
import type { QuickItem } from '../shared/types';
import {
  activityLevel,
  activityStats,
  applyAttempt,
  attemptXp,
  buildActivityCalendar,
  defaultProgress,
  isDue,
  localDateKey,
  prioritizeQuick,
  questionKey,
  setDailyGoal,
  setQuestionSaved,
  topicMastery,
  type QuestionMeta,
} from '../src/lib/progress-model';

const meta: QuestionMeta = {
  key: 'exam:q1',
  examId: 'exam',
  questionId: 'q1',
  examTitle: 'Exame de teste',
  year: 2026,
  phaseLabel: '1.ª Fase',
  number: '1.',
  topics: ['probabilidades'],
  points: 12,
  kind: 'multiple-choice',
};

function day(year: number, month: number, date: number, hour = 10): Date {
  return new Date(year, month - 1, date, hour, 0, 0, 0);
}

function quick(id: string, topics: string[], number = id): QuickItem {
  return {
    id: `exam:${id}`,
    examId: 'exam',
    examTitle: 'Exame de teste',
    subjectSlug: 'matematica-a',
    subjectName: 'Matemática A',
    examCode: '635',
    questionId: id,
    year: 2026,
    phaseLabel: '1.ª Fase',
    version: '1.ª versão',
    number,
    points: 12,
    kind: 'multiple-choice',
    topics,
    context: [],
    statement: [],
    options: [],
    correctOptionId: 'A',
    explanation: '',
    estimatedSeconds: 20,
    source: { examPage: 1, examUrl: 'https://example.invalid/exam.pdf' },
  } as QuickItem;
}

describe('progress attempts and XP', () => {
  it('awards first-attempt XP and reduces repetition rewards', () => {
    const now = day(2026, 12, 19);
    expect(attemptXp(undefined, true, '2026-12-19')).toBe(10);
    expect(attemptXp(undefined, false, '2026-12-19')).toBe(2);

    const first = applyAttempt(defaultProgress(), { meta, correct: true }, now);
    expect(first.xpAwarded).toBe(10);
    expect(first.state.xp).toBe(10);
    expect(first.state.totalAttempts).toBe(1);
    expect(first.state.totalCorrect).toBe(1);

    const repeated = applyAttempt(first.state, { meta, correct: true }, now);
    expect(repeated.xpAwarded).toBe(2);
    expect(repeated.state.xp).toBe(12);

    const nextDay = applyAttempt(repeated.state, { meta, correct: true }, day(2026, 12, 20));
    expect(nextDay.xpAwarded).toBe(6);
    expect(nextDay.state.xp).toBe(18);
  });

  it('treats a saved-only question as an unseen first attempt', () => {
    const saved = setQuestionSaved(defaultProgress(), meta, true);
    expect(saved.questions[meta.key].saved).toBe(true);
    expect(saved.questions[meta.key].attempts).toBe(0);

    const result = applyAttempt(saved, { meta, correct: true }, day(2026, 12, 19));
    expect(result.xpAwarded).toBe(10);
    expect(result.state.questions[meta.key].saved).toBe(true);
    expect(result.state.questions[meta.key].attempts).toBe(1);
  });

  it('preserves saved and topic progress metadata', () => {
    const saved = setQuestionSaved(defaultProgress(), meta, true);
    const attempted = applyAttempt(saved, { meta, correct: false }, day(2026, 12, 19));
    expect(attempted.state.questions[meta.key].saved).toBe(true);
    expect(attempted.state.questions[meta.key].mistake).toBe(true);
    expect(attempted.state.topics.probabilidades.attempts).toBe(1);
    expect(attempted.state.topics.probabilidades.correct).toBe(0);
    expect(attempted.state.meta[meta.key]).toEqual(meta);
  });
});

describe('streak and daily goal', () => {
  it('awards a streak the first day the daily goal is reached', () => {
    const now = day(2026, 12, 19);
    const atGoal = setDailyGoal(defaultProgress(), 10);
    const first = applyAttempt(atGoal, { meta, correct: true }, now);
    expect(first.state.streak.count).toBe(1);
    expect(first.state.streak.lastCompletedDate).toBe('2026-12-19');
    expect(first.state.days['2026-12-19']).toEqual({ xp: 10, questions: 1 });

    const again = applyAttempt(first.state, { meta, correct: true }, now);
    expect(again.state.streak.count).toBe(1);
  });

  it('continues on consecutive days and resets after a gap', () => {
    const atGoal = setDailyGoal(defaultProgress(), 10);
    const first = applyAttempt(atGoal, { meta, correct: true }, day(2026, 12, 19));
    const second = applyAttempt(
      first.state,
      { meta: { ...meta, key: questionKey('exam', 'q2'), questionId: 'q2' }, correct: true },
      day(2026, 12, 20),
    );
    expect(second.state.streak.count).toBe(2);

    const afterGap = applyAttempt(
      second.state,
      { meta: { ...meta, key: questionKey('exam', 'q3'), questionId: 'q3' }, correct: true },
      day(2026, 12, 23),
    );
    expect(afterGap.state.streak.count).toBe(1);
    expect(afterGap.state.streak.lastCompletedDate).toBe('2026-12-23');
  });

  it('uses local date keys', () => {
    expect(localDateKey(day(2026, 1, 5))).toBe('2026-01-05');
  });
});

describe('spaced review and mastery', () => {
  it('schedules retries after approximately 1, 3 and 7 days and clears on the fourth success', () => {
    let state = applyAttempt(defaultProgress(), { meta, correct: false }, day(2026, 12, 19)).state;
    expect(state.questions[meta.key].mistake).toBe(true);
    expect(isDue(state, meta.key, day(2026, 12, 19))).toBe(true);
    expect(state.questions[meta.key].reviewStage).toBe(0);

    const day1 = day(2026, 12, 20);
    state = applyAttempt(state, { meta, correct: true }, day1).state;
    expect(state.questions[meta.key].reviewStage).toBe(1);
    expect(new Date(state.questions[meta.key].dueAt ?? 0).getTime()).toBe(day(2026, 12, 21).getTime());
    expect(isDue(state, meta.key, day1)).toBe(false);

    state = applyAttempt(state, { meta, correct: true }, day(2026, 12, 21)).state;
    expect(state.questions[meta.key].reviewStage).toBe(2);
    expect(new Date(state.questions[meta.key].dueAt ?? 0).getTime()).toBe(day(2026, 12, 24).getTime());

    state = applyAttempt(state, { meta, correct: true }, day(2026, 12, 24)).state;
    expect(state.questions[meta.key].reviewStage).toBe(3);
    expect(new Date(state.questions[meta.key].dueAt ?? 0).getTime()).toBe(day(2026, 12, 31).getTime());

    state = applyAttempt(state, { meta, correct: true }, day(2026, 12, 31)).state;
    expect(state.questions[meta.key].mistake).toBe(false);
    expect(state.questions[meta.key].dueAt).toBeUndefined();
    expect(isDue(state, meta.key, day(2026, 12, 31))).toBe(false);
  });

  it('resets the review schedule when a review fails again', () => {
    let state = applyAttempt(defaultProgress(), { meta, correct: false }, day(2026, 12, 19)).state;
    state = applyAttempt(state, { meta, correct: true }, day(2026, 12, 20)).state;
    expect(state.questions[meta.key].reviewStage).toBe(1);

    state = applyAttempt(state, { meta, correct: false }, day(2026, 12, 21)).state;
    expect(state.questions[meta.key].reviewStage).toBe(0);
    expect(state.questions[meta.key].mistake).toBe(true);
    expect(isDue(state, meta.key, day(2026, 12, 21))).toBe(true);
  });

  it('computes topic mastery from accuracy, attempts and recency', () => {
    let state = defaultProgress();
    state = applyAttempt(state, { meta, correct: true }, day(2026, 12, 19)).state;
    const recent = topicMastery(state, 'probabilidades', day(2026, 12, 19));
    const stale = topicMastery(state, 'probabilidades', day(2027, 2, 20));
    expect(recent).toBeGreaterThan(50);
    expect(stale).toBeLessThan(recent);
    expect(topicMastery(state, 'inexistente', day(2026, 12, 19))).toBe(0);
  });
});

describe('Quick prioritization', () => {
  it('orders due mistakes, weak topics, unseen items and general review', () => {
    const now = day(2026, 12, 19);
    const items = [quick('seen', ['algebra']), quick('unseen', ['probabilidades']), quick('weak', ['funcoes']), quick('due', ['estatistica'])];
    let state = defaultProgress();
    state = applyAttempt(state, { meta: { ...meta, key: questionKey('exam', 'seen'), questionId: 'seen', topics: ['algebra'] }, correct: true }, now).state;
    state = applyAttempt(
      state,
      { meta: { ...meta, key: questionKey('exam', 'weak-seed'), questionId: 'weak-seed', topics: ['funcoes'] }, correct: false },
      day(2026, 12, 18),
    ).state;
    state = applyAttempt(state, { meta: { ...meta, key: questionKey('exam', 'due'), questionId: 'due', topics: ['estatistica'] }, correct: false }, now).state;

    const ordered = prioritizeQuick(items, state, now).map((item) => item.questionId);
    expect(ordered[0]).toBe('due');
    expect(ordered[1]).toBe('weak');
    expect(ordered[2]).toBe('unseen');
    expect(ordered[3]).toBe('seen');
  });

  it('suppresses recently shown items within a priority class', () => {
    const now = day(2026, 12, 19);
    const items = [quick('a', ['t']), quick('b', ['t'])];
    const state = { ...defaultProgress(), recentQuick: [questionKey('exam', 'a')] };
    expect(prioritizeQuick(items, state, now).map((item) => item.questionId)).toEqual(['b', 'a']);
  });
});


describe('activity heatmap data', () => {
  it('counts active days and current and best streaks from daily practice', () => {
    const days = {
      '2026-12-15': { xp: 4, questions: 1 },
      '2026-12-16': { xp: 6, questions: 2 },
      '2026-12-17': { xp: 8, questions: 3 },
      '2026-12-19': { xp: 2, questions: 1 },
      '2026-12-20': { xp: 0, questions: 0 },
    };
    const stats = activityStats(days, day(2026, 12, 19));
    expect(stats.activeDays).toBe(4);
    expect(stats.currentStreak).toBe(1);
    expect(stats.bestStreak).toBe(3);

    const nextDay = activityStats(days, day(2026, 12, 20));
    expect(nextDay.currentStreak).toBe(1);
    expect(activityStats({ ...days, '2026-12-20': { xp: 3, questions: 1 } }, day(2026, 12, 20)).currentStreak).toBe(2);
    expect(activityStats(days, day(2026, 12, 21)).currentStreak).toBe(0);
  });

  it('builds an aligned week grid with future days left blank', () => {
    const calendar = buildActivityCalendar(
      { '2026-12-22': { xp: 10, questions: 2 } },
      day(2026, 12, 22),
      2,
    );
    expect(calendar.weeks).toHaveLength(2);
    expect(calendar.weeks[0].days[0]?.date).toBe('2026-12-14');
    expect(calendar.weeks[1].days[0]?.date).toBe('2026-12-21');
    expect(calendar.weeks[1].days[1]?.questions).toBe(2);
    expect(calendar.weeks[1].days[2]).toBeNull();
    expect(calendar.totalQuestions).toBe(2);
  });

  it('maps question counts to heat levels', () => {
    expect(activityLevel(0)).toBe(0);
    expect(activityLevel(1)).toBe(1);
    expect(activityLevel(3)).toBe(2);
    expect(activityLevel(7)).toBe(3);
    expect(activityLevel(12)).toBe(4);
  });
});
