import type { ExamPack, ExamQuestion } from './types';

export interface ObjectiveResult {
  answered: boolean;
  correct: boolean;
  score: number;
  maxPoints: number;
  correctParts?: number;
  totalParts?: number;
}

export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('pt-PT')
    .replace(/\s+/g, ' ')
    .replace(/−/g, '-');
}

function numericValue(value: string): number | null {
  const normalized = value
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.')
    .replace(/^\+/, '');
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
}

function shortAnswerMatches(response: string, question: ObjectiveQuestion): boolean {
  const answer = question.correctAnswer;
  if (!answer) return false;

  const candidates = [answer.value, ...(answer.accepted ?? [])];
  const normalizedResponse = normalizeAnswer(response);

  if (candidates.some((candidate) => normalizeAnswer(candidate) === normalizedResponse)) {
    return true;
  }

  const tolerance = answer.numericTolerance;
  if (tolerance !== undefined) {
    const responseNumber = numericValue(response);
    if (responseNumber === null) return false;
    return candidates.some((candidate) => {
      const candidateNumber = numericValue(candidate);
      return candidateNumber !== null && Math.abs(candidateNumber - responseNumber) <= tolerance + 1e-12;
    });
  }

  return false;
}

export type ObjectiveQuestion = Pick<
  ExamQuestion,
  'kind' | 'points' | 'correctOptionId' | 'correctAnswer' | 'selectionParts' | 'scoreLevels'
>;

export function gradeObjectiveQuestion(
  question: ObjectiveQuestion,
  response: { selectedOptionId?: string; text?: string; selections?: Record<string, string> },
): ObjectiveResult {
  const maxPoints = question.points;

  if (question.kind === 'multi-selection') {
    const parts = question.selectionParts ?? [];
    const selections = response.selections ?? {};
    const totalParts = parts.length;
    const answeredParts = parts.filter((part) => Boolean(selections[part.id])).length;
    if (answeredParts === 0) {
      return { answered: false, correct: false, score: 0, maxPoints, correctParts: 0, totalParts };
    }
    const correctParts = parts.filter(
      (part) => selections[part.id] === part.correctOptionId,
    ).length;
    const score = question.scoreLevels?.find((level) => level.correct === correctParts)?.points ?? 0;
    return {
      answered: true,
      correct: correctParts === totalParts,
      score,
      maxPoints,
      correctParts,
      totalParts,
    };
  }

  if (question.kind === 'multiple-choice') {
    if (!response.selectedOptionId) {
      return { answered: false, correct: false, score: 0, maxPoints };
    }
    const correct = response.selectedOptionId === question.correctOptionId;
    return { answered: true, correct, score: correct ? maxPoints : 0, maxPoints };
  }

  if (question.kind === 'short-answer') {
    const value = response.text?.trim() ?? '';
    if (!value) {
      return { answered: false, correct: false, score: 0, maxPoints };
    }
    const correct = shortAnswerMatches(value, question);
    return { answered: true, correct, score: correct ? maxPoints : 0, maxPoints };
  }

  return { answered: false, correct: false, score: 0, maxPoints };
}

export interface SlotScore {
  id: string;
  label: string;
  raw: number;
  counted: number;
  max: number;
}

export interface SectionScore {
  id: string;
  label: string;
  score: number;
  max: number;
  slots: SlotScore[];
}

export interface ExamScoreResult {
  total: number;
  maxTotal: number;
  sections: SectionScore[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Applies mandatory, best-N-of-M and one-of-alternatives scoring.
 * Each scoring slot belongs to exactly one question or a set of alternatives;
 * only the best score among a slot's alternative questions can contribute.
 */
export function calculateExamScore(
  pack: Pick<ExamPack, 'scoring'>,
  scoresByQuestionId: Readonly<Record<string, number>>,
): ExamScoreResult {
  const sections: SectionScore[] = pack.scoring.sections.map((section) => {
    const slots: SlotScore[] = section.slots.map((slot) => {
      const raw = Math.max(
        0,
        ...slot.questionIds.map((questionId) =>
          clamp(scoresByQuestionId[questionId] ?? 0, 0, slot.points),
        ),
      );
      return { id: slot.id, label: slot.label, raw, counted: 0, max: slot.points };
    });

    if (section.pick === undefined) {
      slots.forEach((slot) => {
        slot.counted = slot.raw;
      });
    } else {
      const ranked = [...slots].sort((a, b) => b.raw - a.raw);
      ranked.slice(0, section.pick).forEach((slot) => {
        slot.counted = slot.raw;
      });
    }

    return {
      id: section.id,
      label: section.label,
      score: slots.reduce((sum, slot) => sum + slot.counted, 0),
      max: section.subtotal,
      slots,
    };
  });

  return {
    total: sections.reduce((sum, section) => sum + section.score, 0),
    maxTotal: pack.scoring.totalPoints,
    sections,
  };
}

export function scoreFromChecks(
  question: ExamQuestion,
  checkedRubricIds: ReadonlySet<string>,
): number {
  return question.rubric.reduce((sum, step) => {
    if (step.levels) return sum;
    return sum + (checkedRubricIds.has(step.id) ? step.points : 0);
  }, 0);
}

export function rubricStepMax(step: ExamQuestion['rubric'][number]): number {
  if (step.levels) return Math.max(...step.levels.map((level) => level.points));
  return step.points;
}

export function scoreFromRubricSelections(
  question: ExamQuestion,
  selections: Readonly<Record<string, string | boolean>>,
): number {
  return question.rubric.reduce((sum, step) => {
    const selection = selections[step.id];
    if (step.levels) {
      const level = step.levels.find((candidate) => candidate.id === selection);
      return sum + (level?.points ?? 0);
    }
    return sum + (selection === true ? step.points : 0);
  }, 0);
}

export function masteryPercent(attempts: number, correct: number, daysSinceLast?: number): number {
  if (attempts <= 0) return 0;
  const accuracy = clamp(correct / attempts, 0, 1);
  const exposure = clamp(attempts / 8, 0, 1);
  const recency =
    daysSinceLast === undefined ? 1 : clamp(1 - Math.max(0, daysSinceLast) / 45, 0.55, 1);
  return Math.round((accuracy * 0.75 + exposure * 0.25) * recency * 100);
}
