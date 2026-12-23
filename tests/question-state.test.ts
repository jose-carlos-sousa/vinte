import { describe, expect, it } from 'vitest';
import type { ExamQuestion } from '../shared/types';
import {
  createDraft,
  draftHasProgress,
  draftIsAnswered,
  draftScore,
  formatPoints,
  gradeDraft,
  kindLabel,
  officialAnswerSummary,
  parseQuestionNumber,
  questionNumberLabel,
  rubricStepMaxPoints,
  shortKindLabel,
} from '../src/lib/question-state';

const multipleChoice: ExamQuestion = {
  id: 'q1',
  number: '1.',
  kind: 'multiple-choice',
  statement: [],
  options: [
    { id: 'A', content: [] },
    { id: 'B', content: [] },
  ],
  correctOptionId: 'B',
  points: 12,
  topics: [],
  officialSolution: [],
  rubric: [],
  source: { examPage: 1 },
};

const shortAnswer: ExamQuestion = {
  ...multipleChoice,
  id: 'q2',
  number: '2.',
  kind: 'short-answer',
  options: undefined,
  correctOptionId: undefined,
  correctAnswer: { value: '5', accepted: ['5', 'cinco'], numericTolerance: 0 },
  points: 14,
};

const constructed: ExamQuestion = {
  ...multipleChoice,
  id: 'q3',
  number: '3.',
  kind: 'constructed',
  options: undefined,
  correctOptionId: undefined,
  points: 14,
  rubric: [
    { id: 'step1', label: 'Passo 1', points: 6 },
    {
      id: 'step2',
      label: 'Nível final',
      points: 8,
      levels: [
        { id: 'low', points: 4, label: 'Parcial' },
        { id: 'high', points: 8, label: 'Completo' },
      ],
    },
  ],
};

describe('question draft state', () => {
  it('tracks objective answers and scores safely', () => {
    const empty = createDraft();
    expect(draftIsAnswered(multipleChoice, empty)).toBe(false);
    expect(draftHasProgress(multipleChoice, empty)).toBe(false);
    expect(draftScore(multipleChoice, empty)).toBe(0);

    const chosen = { ...empty, response: { selectedOptionId: 'B' } };
    expect(draftIsAnswered(multipleChoice, chosen)).toBe(true);
    expect(draftHasProgress(multipleChoice, chosen)).toBe(true);
    expect(gradeDraft(multipleChoice, chosen).correct).toBe(true);
    expect(draftScore(multipleChoice, chosen)).toBe(12);
  });

  it('grade drafts using the official short-answer alternatives', () => {
    const draft = { ...createDraft(), response: { text: 'cinco' } };
    const result = gradeDraft(shortAnswer, draft);
    expect(result.answered).toBe(true);
    expect(result.correct).toBe(true);
    expect(result.score).toBe(14);
    expect(draftScore(shortAnswer, draft)).toBe(14);
  });

  it('tracks constructed answers only through rubric selection or reveal', () => {
    const draft = createDraft();
    expect(draftIsAnswered(constructed, draft)).toBe(false);
    expect(draftHasProgress(constructed, draft)).toBe(false);
    expect(draftScore(constructed, draft)).toBe(0);

    const revealed = { ...draft, revealed: true };
    expect(draftHasProgress(constructed, revealed)).toBe(true);
    expect(draftIsAnswered(constructed, revealed)).toBe(false);

    const assessed = {
      ...draft,
      rubric: { step1: true, step2: 'high' },
    };
    expect(draftIsAnswered(constructed, assessed)).toBe(true);
    expect(draftScore(constructed, assessed)).toBe(14);
    expect(rubricStepMaxPoints(constructed, 'step1')).toBe(6);
    expect(rubricStepMaxPoints(constructed, 'step2')).toBe(8);
    expect(rubricStepMaxPoints(constructed, 'unknown')).toBe(0);
  });
});

describe('display labels and official summaries', () => {
  it('formats labels and points', () => {
    expect(kindLabel(multipleChoice)).toBe('Escolha múltipla');
    expect(kindLabel(shortAnswer)).toBe('Resposta curta');
    expect(kindLabel(constructed)).toBe('Resposta aberta');
    expect(shortKindLabel(constructed)).toBe('Construção');
    expect(formatPoints(12)).toBe('12');
    expect(formatPoints(12.5)).toBe('12,5');
  });

  it('separates curriculum alternatives from the official item number', () => {
    expect(parseQuestionNumber('13.(AE2023)')).toEqual({
      main: '13',
      curriculum: 'AE 2023',
      curriculumLabel: 'Aprendizagens Essenciais homologadas em 2023',
    });
    expect(parseQuestionNumber('2.1.')).toEqual({ main: '2.1' });
    expect(questionNumberLabel('13.(AE2018)')).toBe('13 · AE 2018');
    expect(questionNumberLabel('7.')).toBe('7');
  });

  it('summarizes official answers for each objective kind', () => {
    expect(officialAnswerSummary(multipleChoice)).toEqual(['Opção B']);
    expect(officialAnswerSummary(shortAnswer)).toEqual([
      'Resposta: 5',
      'Também aceite: cinco',
    ]);
    expect(officialAnswerSummary(constructed)).toEqual([]);
  });
});
