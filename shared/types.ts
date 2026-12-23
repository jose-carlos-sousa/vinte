export type ExamPhase = 'first' | 'second' | 'special';
export type QuestionKind = 'multiple-choice' | 'multi-selection' | 'short-answer' | 'constructed';
export type DocumentRole = 'exam' | 'criteria' | 'annex' | 'formula' | 'audio';
export type CalculatorPolicy = 'allowed' | 'forbidden' | 'unspecified';

export * from './subjects';

export type RichBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'math'; tex: string }
  | { type: 'image'; assetId: string; alt: string; caption?: string; sourcePage?: number }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'quote'; text: string };

export interface DocumentSource {
  id: string;
  role: DocumentRole;
  title: string;
  url: string;
  archiveUrl?: string;
  fetchedAt?: string;
  sha256?: string;
  pageCount?: number;
  version: 'VD' | 'unknown';
  partId?: string;
}

export interface ExamPart {
  id: string;
  label: string;
  kind?: string;
  description?: string;
  documentIds: string[];
  durationMinutes?: number;
  toleranceMinutes?: number;
  calculator?: CalculatorPolicy;
}

export interface Subject {
  name: string;
  code: string;
  shortName: string;
  slug: string;
}

export interface QuestionOption {
  id: string;
  content: RichBlock[];
}

export interface CorrectShortAnswer {
  value: string;
  accepted?: string[];
  numericTolerance?: number;
}

export interface SelectionPart {
  id: string;
  label?: string;
  options: QuestionOption[];
  correctOptionId: string;
}

export interface ScoreLevel {
  correct: number;
  points: number;
}

export interface RubricLevel {
  id: string;
  label?: string;
  points: number;
  detail?: string;
}

export interface RubricStep {
  id: string;
  label: string;
  points: number;
  detail?: string;
  sourcePage?: number;
  levels?: RubricLevel[];
}

export interface QuickMetadata {
  estimatedSeconds: number;
  explanation: string;
}

export interface QuestionSource {
  examPage: number;
  criteriaPage?: number;
  examDocumentId?: string;
  criteriaDocumentId?: string;
}

export interface ExamQuestion {
  id: string;
  number: string;
  parentNumber?: string;
  parentQuestionId?: string;
  dependsOn?: string[];
  kind: QuestionKind;
  statement: RichBlock[];
  options?: QuestionOption[];
  correctOptionId?: string;
  selectionParts?: SelectionPart[];
  scoreLevels?: ScoreLevel[];
  correctAnswer?: CorrectShortAnswer;
  officialSolution: RichBlock[];
  rubric: RubricStep[];
  points: number;
  topics: string[];
  partId?: string;
  source: QuestionSource;
  quick?: QuickMetadata;
}

export interface QuestionGroup {
  id: string;
  label?: string;
  context: RichBlock[];
  questionIds: string[];
  sourcePages?: number[];
  sourceDocumentIds?: string[];
  rootQuestionId?: string;
  dependsOn?: string[];
  partId?: string;
}

export interface ScoringSlot {
  id: string;
  label: string;
  questionIds: string[];
  points: number;
}

export interface ScoringSection {
  id: string;
  label: string;
  description?: string;
  pick?: number;
  slots: ScoringSlot[];
  subtotal: number;
}

export interface ScoringRules {
  sections: ScoringSection[];
  totalPoints: number;
}

export interface ContentMetadata {
  status: 'validated' | 'draft';
  revision: number;
  updatedAt: string;
  overridesApplied?: string[];
}

export interface ExamPack {
  schemaVersion: 1;
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  subject: Subject;
  examCode?: string;
  year: number;
  phase: ExamPhase;
  phaseLabel: string;
  version: string;
  durationMinutes: number;
  toleranceMinutes?: number;
  totalPoints: number;
  summary?: string;
  topics: string[];
  documents: DocumentSource[];
  parts?: ExamPart[];
  scoring: ScoringRules;
  groups: QuestionGroup[];
  questions: ExamQuestion[];
  content: ContentMetadata;
}

export interface ExamSummary {
  id: string;
  slug: string;
  title: string;
  subject: Subject;
  examCode: string;
  year: number;
  phase: ExamPhase;
  phaseLabel: string;
  version: string;
  durationMinutes: number;
  totalPoints: number;
  questionCount: number;
  quickCount: number;
  topics: string[];
  summary?: string;
  documents: DocumentSource[];
  contentStatus: ContentMetadata['status'];
}

export interface QuickItem {
  id: string;
  questionId: string;
  examId: string;
  examTitle: string;
  subjectSlug: string;
  subjectName: string;
  examCode: string;
  year: number;
  phaseLabel: string;
  version: string;
  number: string;
  points: number;
  kind: 'multiple-choice' | 'short-answer';
  context: RichBlock[];
  statement: RichBlock[];
  options?: QuestionOption[];
  correctOptionId?: string;
  correctAnswer?: CorrectShortAnswer;
  explanation: string;
  estimatedSeconds: number;
  topics: string[];
  source: {
    examPage: number;
    criteriaPage?: number;
    examUrl: string;
    criteriaUrl?: string;
    examDocumentId?: string;
    criteriaDocumentId?: string;
  };
}

export function isQuickEligible(question: ExamQuestion): boolean {
  return (
    Boolean(question.quick) &&
    (question.kind === 'multiple-choice' || question.kind === 'short-answer') &&
    !(question.dependsOn && question.dependsOn.length > 0)
  );
}

export function buildQuickItem(exam: ExamPack, question: ExamQuestion): QuickItem | null {
  if (!isQuickEligible(question) || !question.quick) return null;
  if (question.kind === 'multiple-choice') {
    if (!question.options || !question.correctOptionId) return null;
  } else if (question.kind === 'short-answer') {
    if (!question.correctAnswer) return null;
  } else {
    return null;
  }

  const examDoc =
    exam.documents.find((doc) => doc.id === question.source.examDocumentId) ??
    exam.documents.find((doc) => doc.role === 'exam');
  const criteriaDoc =
    exam.documents.find((doc) => doc.id === question.source.criteriaDocumentId) ??
    exam.documents.find((doc) => doc.role === 'criteria');
  const group = exam.groups.find((candidate) => candidate.questionIds.includes(question.id));

  return {
    id: `${exam.id}:${question.id}`,
    questionId: question.id,
    examId: exam.id,
    examTitle: exam.title,
    subjectSlug: exam.subject.slug,
    subjectName: exam.subject.name,
    examCode: exam.examCode ?? exam.subject.code,
    year: exam.year,
    phaseLabel: exam.phaseLabel,
    version: exam.version,
    number: question.number,
    points: question.points,
    kind: question.kind,
    context: group?.context ?? [],
    statement: question.statement,
    options: question.options,
    correctOptionId: question.correctOptionId,
    correctAnswer: question.correctAnswer,
    explanation: question.quick.explanation,
    estimatedSeconds: question.quick.estimatedSeconds,
    topics: question.topics,
    source: {
      examPage: question.source.examPage,
      criteriaPage: question.source.criteriaPage,
      examUrl: examDoc?.url ?? '',
      criteriaUrl: criteriaDoc?.url,
      examDocumentId: examDoc?.id,
      criteriaDocumentId: criteriaDoc?.id,
    },
  };
}

export function buildQuickItems(exam: ExamPack): QuickItem[] {
  return exam.questions
    .map((question) => buildQuickItem(exam, question))
    .filter((item): item is QuickItem => item !== null);
}

export function examSummary(exam: ExamPack): ExamSummary {
  return {
    id: exam.id,
    slug: exam.slug,
    title: exam.title,
    subject: exam.subject,
    examCode: exam.examCode ?? exam.subject.code,
    year: exam.year,
    phase: exam.phase,
    phaseLabel: exam.phaseLabel,
    version: exam.version,
    durationMinutes: exam.durationMinutes,
    totalPoints: exam.totalPoints,
    questionCount: exam.questions.length,
    quickCount: exam.questions.filter(isQuickEligible).length,
    topics: exam.topics,
    summary: exam.summary,
    documents: exam.documents,
    contentStatus: exam.content.status,
  };
}
