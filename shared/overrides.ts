import type { ExamPack, ExamQuestion } from './types';

export interface ExamOverride {
  examId: string;
  author: string;
  date: string;
  reason: string;
  exam?: Partial<Pick<ExamPack, 'title' | 'subtitle' | 'summary' | 'topics' | 'durationMinutes'>>;
  questions?: Record<string, Partial<ExamQuestion>>;
}

export function applyExamOverride(pack: ExamPack, override: ExamOverride | undefined): ExamPack {
  if (!override) return pack;
  if (override.examId !== pack.id) {
    throw new Error(`Override ${override.examId} does not match exam ${pack.id}.`);
  }

  return {
    ...pack,
    ...(override.exam ?? {}),
    questions: pack.questions.map((question) => {
      const patch = override.questions?.[question.id];
      if (!patch) return question;
      return {
        ...question,
        ...patch,
        source: patch.source ? { ...question.source, ...patch.source } : question.source,
      };
    }),
    content: {
      ...pack.content,
      revision: pack.content.revision + 1,
      updatedAt: override.date,
      overridesApplied: [...(pack.content.overridesApplied ?? []), override.reason],
    },
  };
}
