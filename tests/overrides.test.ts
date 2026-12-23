import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { applyExamOverride } from '../shared/overrides';
import { parseExamPack } from '../shared/schema';
import { buildQuickItems } from '../shared/types';

const base = () =>
  parseExamPack(JSON.parse(readFileSync(resolve(process.cwd(), 'content/exams/mat-a-635-2026-f1.json'), 'utf8')));

describe('reviewed overrides', () => {
  it('applies a question correction without losing other fields and records provenance', () => {
    const original = base();
    const updated = applyExamOverride(original, {
      examId: original.id,
      author: 'reviewer',
      date: '2026-12-20',
      reason: 'Clarify source note',
      questions: { q1: { quick: { estimatedSeconds: 30, explanation: 'Explicação revista e validada.' } } },
    });
    expect(updated.questions.find((q) => q.id === 'q1')?.quick?.estimatedSeconds).toBe(30);
    expect(updated.questions.find((q) => q.id === 'q1')?.correctOptionId).toBe('D');
    expect(updated.content.revision).toBe(original.content.revision + 1);
    expect(updated.content.overridesApplied).toContain('Clarify source note');
  });

  it('rejects an override for a different exam', () => {
    expect(() =>
      applyExamOverride(base(), {
        examId: 'another-exam',
        author: 'reviewer',
        date: '2026-12-20',
        reason: 'Wrong file',
      }),
    ).toThrow(/does not match/);
  });

  it('builds only eligible official questions into Quick items', () => {
    const exam = base();
    const quick = buildQuickItems(exam);
    expect(quick.map((item) => item.questionId).sort()).toEqual(
      ['q1', 'q10', 'q4-1', 'q5-ae2018', 'q5-ae2023', 'q7'].sort(),
    );
    expect(quick.find((item) => item.questionId === 'q4-1')?.context.length).toBeGreaterThan(0);
    expect(quick.find((item) => item.questionId === 'q7')).toMatchObject({ kind: 'short-answer' });
  });
});
