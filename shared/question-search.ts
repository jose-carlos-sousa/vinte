import { TOPICS } from './subjects';
import {
  isQuickEligible,
  type ExamPack,
  type ExamQuestion,
  type QuestionKind,
  type RichBlock,
} from './types';

export interface QuestionSearchRecord {
  id: string;
  examId: string;
  examTitle: string;
  examYear: number;
  phaseLabel: string;
  subjectName: string;
  subjectSlug: string;
  examCode: string;
  questionId: string;
  number: string;
  kind: QuestionKind;
  points: number;
  topics: string[];
  quick: boolean;
  hasFigure: boolean;
  preview: RichBlock[];
}

export interface QuestionSearchFilters {
  topic?: string;
  year?: number;
  kind?: QuestionKind;
  examId?: string;
  quickOnly?: boolean;
}

export interface QuestionSearchOptions {
  limit?: number;
  offset?: number;
}

export interface QuestionSearchResult {
  items: QuestionSearchRecord[];
  total: number;
  limit: number;
  offset: number;
}

export interface QuestionSearchIndexEntry {
  record: QuestionSearchRecord;
  haystack: string;
}

const KIND_LABELS: Record<QuestionKind, string> = {
  'multiple-choice': 'escolha multipla',
  'multi-selection': 'selecao multipla',
  'short-answer': 'resposta curta',
  constructed: 'resposta aberta construcao',
};

const TOPIC_LABELS: ReadonlyMap<string, string> = new Map(
  TOPICS.map((topic) => [topic.id, topic.label]),
);

const PHASE_ORDER: Record<ExamPack['phase'], number> = {
  first: 0,
  second: 1,
  special: 2,
};

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function blockText(block: RichBlock): string {
  if (block.type === 'paragraph' || block.type === 'quote') return block.text;
  if (block.type === 'math') return block.tex;
  if (block.type === 'list') return block.items.join(' ');
  if (block.type === 'table') {
    return [...block.headers, ...block.rows.flat()].join(' ');
  }
  if (block.type === 'image') return block.alt;
  return '';
}

function blocksText(blocks: RichBlock[]): string {
  return blocks.map(blockText).join(' ');
}

function containsImage(blocks: RichBlock[]): boolean {
  return blocks.some((block) => block.type === 'image');
}

function questionContainsImage(question: ExamQuestion): boolean {
  if (containsImage(question.statement)) return true;
  if (containsImage(question.officialSolution)) return true;
  if ((question.options ?? []).some((option) => containsImage(option.content))) return true;
  return (question.selectionParts ?? []).some((part) =>
    part.options.some((option) => containsImage(option.content)),
  );
}

function previewBlocks(context: RichBlock[], statement: RichBlock[]): RichBlock[] {
  const source = [...context, ...statement].filter((block) => block.type !== 'image');
  return source.slice(0, 5);
}

function buildHaystack(pack: ExamPack, question: ExamQuestion, context: RichBlock[]): string {
  const parts: string[] = [
    pack.title,
    pack.subject.name,
    pack.subject.code,
    pack.examCode ?? '',
    String(pack.year),
    pack.phaseLabel,
    pack.version,
    question.number,
    question.id,
    KIND_LABELS[question.kind],
    ...question.topics,
    ...question.topics.map((topic) => TOPIC_LABELS.get(topic) ?? topic),
    blocksText(context),
    blocksText(question.statement),
    ...question.options?.flatMap((option) => option.content.map(blockText)) ?? [],
    ...question.selectionParts?.flatMap((part) =>
      part.options.flatMap((option) => option.content.map(blockText)),
    ) ?? [],
    blocksText(question.officialSolution),
    ...question.rubric.flatMap((step) => [
      step.label,
      step.detail ?? '',
      ...(step.levels ?? []).flatMap((level) => [level.label ?? '', level.detail ?? '']),
    ]),
  ];
  return normalizeSearchText(parts.join(' '));
}

export function buildQuestionSearchIndex(packs: ExamPack[]): QuestionSearchIndexEntry[] {
  const ordered = [...packs].sort(
    (a, b) =>
      b.year - a.year ||
      PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
  const entries: QuestionSearchIndexEntry[] = [];
  for (const pack of ordered) {
    const contextByQuestion = new Map<string, RichBlock[]>();
    for (const group of pack.groups) {
      for (const questionId of group.questionIds) {
        if (!contextByQuestion.has(questionId)) contextByQuestion.set(questionId, group.context);
      }
    }
    for (const question of pack.questions) {
      const context = contextByQuestion.get(question.id) ?? [];
      const record: QuestionSearchRecord = {
        id: `${pack.id}:${question.id}`,
        examId: pack.id,
        examTitle: pack.title,
        examYear: pack.year,
        phaseLabel: pack.phaseLabel,
        subjectName: pack.subject.name,
        subjectSlug: pack.subject.slug,
        examCode: pack.examCode ?? pack.subject.code,
        questionId: question.id,
        number: question.number,
        kind: question.kind,
        points: question.points,
        topics: question.topics,
        quick: isQuickEligible(question),
        hasFigure: containsImage(context) || questionContainsImage(question),
        preview: previewBlocks(context, question.statement),
      };
      entries.push({
        record,
        haystack: buildHaystack(pack, question, context),
      });
    }
  }
  return entries;
}

export function searchQuestionIndex(
  index: QuestionSearchIndexEntry[],
  query: string,
  filters: QuestionSearchFilters = {},
  options: QuestionSearchOptions = {},
): QuestionSearchResult {
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20)));
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const tokens = normalizeSearchText(query).split(' ').filter(Boolean);

  const matched = index.filter(({ record, haystack }) => {
    if (filters.topic && !record.topics.includes(filters.topic)) return false;
    if (filters.year !== undefined && record.examYear !== filters.year) return false;
    if (filters.kind && record.kind !== filters.kind) return false;
    if (filters.examId && record.examId !== filters.examId) return false;
    if (filters.quickOnly && !record.quick) return false;
    return tokens.every((token) => haystack.includes(token));
  });

  return {
    items: matched.slice(offset, offset + limit).map(({ record }) => record),
    total: matched.length,
    limit,
    offset,
  };
}
