import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  calculateExamScore,
  gradeObjectiveQuestion,
  masteryPercent,
  scoreFromChecks,
  scoreFromRubricSelections,
} from '../shared/scoring';
import { parseExamPack } from '../shared/schema';
import type { ExamPack } from '../shared/types';

const exam = parseExamPack(
  JSON.parse(readFileSync(resolve(process.cwd(), 'content/exams/mat-a-635-2026-f1.json'), 'utf8')),
) as ExamPack;

const question = (id: string) => exam.questions.find((candidate) => candidate.id === id)!;

describe('deterministic grading', () => {
  it('grades multiple choice', () => {
    expect(gradeObjectiveQuestion(question('q1'), { selectedOptionId: 'D' })).toMatchObject({
      answered: true,
      correct: true,
      score: 12,
    });
    expect(gradeObjectiveQuestion(question('q1'), { selectedOptionId: 'A' }).score).toBe(0);
    expect(gradeObjectiveQuestion(question('q1'), {})).toMatchObject({ answered: false, score: 0 });
  });

  it('normalizes short answers and accepted forms', () => {
    for (const text of ['73', '73%', ' 73 % ', '73,0%', '73 por cento']) {
      expect(gradeObjectiveQuestion(question('q7'), { text })).toMatchObject({
        answered: true,
        correct: true,
        score: 14,
      });
    }
    expect(gradeObjectiveQuestion(question('q7'), { text: '74' }).correct).toBe(false);
    expect(gradeObjectiveQuestion(question('q7'), { text: '' }).answered).toBe(false);
  });

  it('applies the official levels for the multi-selection item 3', () => {
    const q3 = question('q3');
    const responses = [
      { a: '2', b: '1', c: '3', d: '3' },
      { a: '2', b: '1', c: '3', d: '1' },
      { a: '2', b: '1', c: '1', d: '1' },
      { a: '2', b: '2', c: '1', d: '1' },
    ];
    expect(responses.map((selections) => gradeObjectiveQuestion(q3, { selections }))).toMatchObject([
      { correctParts: 4, totalParts: 4, score: 12, correct: true },
      { correctParts: 3, totalParts: 4, score: 8, correct: false },
      { correctParts: 2, totalParts: 4, score: 4, correct: false },
      { correctParts: 1, totalParts: 4, score: 0, correct: false },
    ]);
    expect(gradeObjectiveQuestion(q3, { selections: {} })).toMatchObject({
      answered: false,
      correctParts: 0,
      score: 0,
    });
  });

  it('grades official multiple-choice answers', () => {
    expect(gradeObjectiveQuestion(question('q4-1'), { selectedOptionId: 'B' }).score).toBe(12);
    expect(gradeObjectiveQuestion(question('q10'), { selectedOptionId: 'C' }).score).toBe(12);
    expect(gradeObjectiveQuestion(question('q10'), { selectedOptionId: 'A' }).score).toBe(0);
    expect(gradeObjectiveQuestion(question('q5-ae2018'), { selectedOptionId: 'D' }).score).toBe(12);
    expect(gradeObjectiveQuestion(question('q5-ae2023'), { selectedOptionId: 'D' }).score).toBe(12);
  });
});

describe('official exam scoring rules', () => {
  it('allows the maximum 200 points using the mandatory items and best three optional items', () => {
    const scores: Record<string, number> = {};
    for (const q of exam.questions) scores[q.id] = 0;
    Object.assign(scores, {
      q1: 12,
      'q2-1': 14,
      q3: 12,
      'q4-1': 12,
      'q4-2': 14,
      'q5-ae2018': 12,
      q6: 14,
      'q9-ae2023': 14,
      q10: 12,
      q12: 14,
      q14: 14,
      q15: 14,
      'q2-2': 14,
      'q2-3': 14,
      q7: 14,
      q8: 14,
    });
    const result = calculateExamScore(exam, scores);
    expect(result.sections[0].score).toBe(158);
    expect(result.sections[1].score).toBe(42);
    expect(result.total).toBe(200);
  });

  it('counts only the best three of the six optional slots', () => {
    const result = calculateExamScore(exam, {
      'q2-2': 5,
      'q2-3': 14,
      q7: 10,
      q8: 0,
      q11: 6,
      'q13-ae2023': 14,
    });
    const optional = result.sections.find((section) => section.id === 'opcionais')!;
    expect(optional.score).toBe(38);
    expect(optional.slots.filter((slot) => slot.counted > 0).map((slot) => slot.label).sort()).toEqual(
      ['13.', '2.3.', '7.'].sort(),
    );
  });

  it('takes the best alternative for slots 5, 9 and 13 without double counting', () => {
    const result = calculateExamScore(exam, {
      'q5-ae2018': 0,
      'q5-ae2023': 12,
      'q9-ae2018': 14,
      'q9-ae2023': 4,
      'q13-ae2018': 2,
      'q13-ae2023': 14,
    });
    const slots = result.sections.flatMap((section) => section.slots);
    expect(slots.find((slot) => slot.id === 's-5')?.raw).toBe(12);
    expect(slots.find((slot) => slot.id === 's-9')?.raw).toBe(14);
    expect(slots.find((slot) => slot.id === 's-13')?.raw).toBe(14);
  });

  it('clamps invalid scores to the slot range', () => {
    const result = calculateExamScore(exam, { q1: 999, 'q4-1': -5 });
    expect(result.sections[0].slots.find((slot) => slot.id === 's-1')?.raw).toBe(12);
    expect(result.sections[0].slots.find((slot) => slot.id === 's-4-1')?.raw).toBe(0);
  });
});

describe('rubric self-assessment', () => {
  it('sums additive criterion checks', () => {
    const q = question('q2-3');
    expect(scoreFromChecks(q, new Set(['r1', 'r2', 'r4']))).toBe(6);
  });

  it('uses performance levels for item 14 content and language', () => {
    expect(scoreFromRubricSelections(question('q14'), { 'r-content': '4', 'r-language': '2' })).toBe(14);
    expect(scoreFromRubricSelections(question('q14'), { 'r-content': '2', 'r-language': '1' })).toBe(7);
    expect(scoreFromRubricSelections(question('q14'), {})).toBe(0);
  });
});

describe('mastery', () => {
  it('combines accuracy, exposure and recency', () => {
    expect(masteryPercent(0, 0)).toBe(0);
    expect(masteryPercent(8, 8)).toBe(100);
    expect(masteryPercent(8, 8, 45)).toBeLessThan(100);
    expect(masteryPercent(4, 4)).toBeLessThan(masteryPercent(8, 8));
  });
});
