import type {
  QuestionSearchFilters,
  QuestionSearchOptions,
  QuestionSearchResult,
} from '../../shared/question-search';
import type { ExamPack, ExamSummary, QuickItem } from '../../shared/types';

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const message = await response.text().catch(() => '');
    throw new Error(`Pedido falhou (${response.status})${message ? `: ${message.slice(0, 120)}` : ''}`);
  }
  return (await response.json()) as T;
}

export async function fetchExamSummaries(): Promise<ExamSummary[]> {
  const payload = await getJson<{ exams: ExamSummary[] }>('/api/exams');
  return payload.exams;
}

export async function fetchExamPack(idOrSlug: string): Promise<ExamPack> {
  return getJson<ExamPack>(`/api/exams/${encodeURIComponent(idOrSlug)}/pack`);
}

export async function fetchQuickItems(): Promise<QuickItem[]> {
  const payload = await getJson<{ items: QuickItem[] }>('/api/quick');
  return payload.items;
}

export async function fetchQuestionSearch(
  query: string,
  filters: QuestionSearchFilters,
  options: QuestionSearchOptions,
): Promise<QuestionSearchResult> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.year !== undefined) params.set('year', String(filters.year));
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.examId) params.set('exam', filters.examId);
  if (filters.quickOnly) params.set('quick', '1');
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));
  const suffix = params.toString();
  return getJson<QuestionSearchResult>(`/api/questions${suffix ? `?${suffix}` : ''}`);
}
