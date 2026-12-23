import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { examPackSchema } from '../shared/schema';

type MutableExam = Record<string, any>;
const valid = (): MutableExam =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'content/exams/mat-a-635-2026-f1.json'), 'utf8')) as MutableExam;

describe('exam pack schema', () => {
  it('accepts the complete validated golden exam', () => {
    expect(examPackSchema.safeParse(valid()).success).toBe(true);
  });

  it('rejects an exam missing a criteria document', () => {
    const exam = valid();
    exam.documents = exam.documents.filter((doc: { role: string }) => doc.role === 'exam');
    const result = examPackSchema.safeParse(exam);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => /criteria/.test(issue.message))).toBe(true);
  });

  it('rejects a scoring maximum that does not match the exam total', () => {
    const exam = valid();
    exam.scoring.totalPoints = 201;
    exam.totalPoints = 201;
    const result = examPackSchema.safeParse(exam);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => /Exam total is 201, scoring maximum is 200/.test(issue.message)),
      ).toBe(true);
    }
  });

  it('rejects a question assigned to two scoring slots', () => {
    const exam = valid();
    exam.scoring.sections[0].slots[1].questionIds.push('q1');
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });

  it('rejects a constructed rubric that does not total the item points', () => {
    const exam = valid();
    exam.questions.find((q: { id: string }) => q.id === 'q15').rubric.pop();
    const result = examPackSchema.safeParse(exam);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => /Rubric must total/.test(issue.message))).toBe(true);
    }
  });

  it('rejects an invalid multi-selection score table', () => {
    const exam = valid();
    const q3 = exam.questions.find((q: { id: string }) => q.id === 'q3');
    q3.scoreLevels[0].points = 10;
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });

  it('rejects duplicate question IDs', () => {
    const exam = valid();
    exam.questions.push(structuredClone(exam.questions[0]));
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });

  it('rejects a question missing from groups', () => {
    const exam = valid();
    exam.groups[0].questionIds = ['q2-1'];
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });

  it('rejects a multiple-choice question whose correct option does not exist', () => {
    const exam = valid();
    exam.questions.find((q: { id: string }) => q.id === 'q1').correctOptionId = 'E';
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });

  it('rejects constructs when an objective answer is missing', () => {
    const exam = valid();
    delete exam.questions.find((q: { id: string }) => q.id === 'q7').correctAnswer;
    expect(examPackSchema.safeParse(exam).success).toBe(false);
  });
});
