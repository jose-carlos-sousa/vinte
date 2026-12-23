import type { ExamPack, ExamSummary, QuickItem } from '../shared/types';

export interface ContentRepository {
  listExams(): Promise<ExamSummary[]>;
  listExamPacks(): Promise<ExamPack[]>;
  getExam(idOrSlug: string): Promise<ExamPack | null>;
  listQuickItems(): Promise<QuickItem[]>;
}

