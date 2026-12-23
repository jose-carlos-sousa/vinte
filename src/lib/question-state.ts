import {
  gradeObjectiveQuestion,
  rubricStepMax,
  scoreFromRubricSelections,
  type ObjectiveResult,
} from '../../shared/scoring';
import type { ExamQuestion, QuickItem } from '../../shared/types';

export interface ResponseState {
  selectedOptionId?: string;
  selections?: Record<string, string>;
  text?: string;
}

export interface QuestionDraft {
  response: ResponseState;
  rubric: Record<string, string | boolean>;
  revealed: boolean;
  recorded: boolean;
}

export type RubricQuestion = ExamQuestion | QuickItem;

export function createDraft(): QuestionDraft {
  return { response: {}, rubric: {}, revealed: false, recorded: false };
}

export function isObjectiveQuestion(question: Pick<ExamQuestion, 'kind'>): boolean {
  return question.kind !== 'constructed';
}

export function gradeDraft(question: ExamQuestion, draft: QuestionDraft): ObjectiveResult {
  return gradeObjectiveQuestion(question, draft.response);
}

export function draftScore(question: ExamQuestion, draft: QuestionDraft): number {
  if (question.kind === 'constructed') {
    return scoreFromRubricSelections(question, draft.rubric);
  }
  return gradeObjectiveQuestion(question, draft.response).score;
}

export function draftIsAnswered(question: ExamQuestion, draft: QuestionDraft): boolean {
  if (question.kind === 'constructed') return Object.keys(draft.rubric).length > 0;
  return gradeObjectiveQuestion(question, draft.response).answered;
}

export function draftHasProgress(question: ExamQuestion, draft: QuestionDraft): boolean {
  return draft.revealed || draftIsAnswered(question, draft);
}

export function rubricStepMaxPoints(question: ExamQuestion, stepId: string): number {
  const step = question.rubric.find((candidate) => candidate.id === stepId);
  return step ? rubricStepMax(step) : 0;
}

export function kindLabel(question: Pick<ExamQuestion, 'kind'>): string {
  if (question.kind === 'multiple-choice') return 'Escolha múltipla';
  if (question.kind === 'multi-selection') return 'Seleção múltipla';
  if (question.kind === 'short-answer') return 'Resposta curta';
  return 'Resposta aberta';
}

export function shortKindLabel(question: Pick<ExamQuestion, 'kind'>): string {
  if (question.kind === 'multiple-choice') return 'Escolha múltipla';
  if (question.kind === 'multi-selection') return 'Seleção';
  if (question.kind === 'short-answer') return 'Resposta curta';
  return 'Construção';
}

export function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
}

export function officialAnswerSummary(question: ExamQuestion | QuickItem): string[] {
  if (question.kind === 'multiple-choice') {
    return [`Opção ${question.correctOptionId ?? '-'}`];
  }
  if (question.kind === 'short-answer') {
    const accepted = question.correctAnswer?.accepted ?? [];
    const alternatives = accepted.filter((value) => value !== question.correctAnswer?.value);
    return [
      `Resposta: ${question.correctAnswer?.value ?? '-'}`,
      ...(alternatives.length > 0 ? [`Também aceite: ${alternatives.join(', ')}`] : []),
    ];
  }
  if (question.kind === 'multi-selection') {
    return (question.selectionParts ?? []).map(
      (part) => `${part.label ?? part.id} → opção ${part.correctOptionId}`,
    );
  }
  return [];
}

export function questionMetaLabel(question: Pick<ExamQuestion, 'number'>): string {
  return `Item ${question.number}`;
}

export interface QuestionNumberParts {
  main: string;
  curriculum?: string;
  curriculumLabel?: string;
}

export function parseQuestionNumber(number: string): QuestionNumberParts {
  const match = number.match(/^(.+?)\.\(AE(\d{4})\)$/);
  if (!match) return { main: number.replace(/\.$/, '') };
  return {
    main: match[1],
    curriculum: `AE ${match[2]}`,
    curriculumLabel: `Aprendizagens Essenciais homologadas em ${match[2]}`,
  };
}

export function questionNumberLabel(number: string): string {
  const parts = parseQuestionNumber(number);
  return parts.curriculum ? `${parts.main} · ${parts.curriculum}` : parts.main;
}
