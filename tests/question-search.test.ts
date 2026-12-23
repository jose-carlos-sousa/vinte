import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApi } from '../shared/api-app';
import {
  buildQuestionSearchIndex,
  normalizeSearchText,
  searchQuestionIndex,
} from '../shared/question-search';
import type { ContentRepository } from '../shared/repository';
import { parseExamPack } from '../shared/schema';
import type { ExamPack, ExamSummary, QuickItem } from '../shared/types';

function loadPack(file: string): ExamPack {
  return parseExamPack(
    JSON.parse(readFileSync(resolve(process.cwd(), 'content/exams', file), 'utf8')),
  );
}

const pack2026 = loadPack('mat-a-635-2026-f1.json');
const pack2009 = loadPack('mat-a-635-2009-f1.json');
const index = buildQuestionSearchIndex([pack2026, pack2009]);

describe('question search index', () => {
  it('normalizes accents and case', () => {
    expect(normalizeSearchText('  Funções  Ação ')).toBe('funcoes acao');
  });

  it('finds questions by statement, accent insensitive and with all terms', () => {
    const result = searchQuestionIndex(index, 'João livros');
    expect(result.items.some((item) => item.id === 'mat-a-635-2026-f1:q1')).toBe(true);
    expect(result.items.every((item) => item.examYear === 2026)).toBe(true);
  });

  it('filters by topic, year, kind and pages results', () => {
    const filtered = searchQuestionIndex(
      index,
      '',
      { topic: 'complexos', year: 2009, kind: 'constructed' },
      { limit: 1, offset: 0 },
    );
    expect(filtered.total).toBeGreaterThan(1);
    expect(filtered.items).toHaveLength(1);
    expect(
      filtered.items.every(
        (item) => item.examYear === 2009 && item.kind === 'constructed' && item.topics.includes('complexos'),
      ),
    ).toBe(true);

    const nextPage = searchQuestionIndex(
      index,
      '',
      { topic: 'complexos', year: 2009, kind: 'constructed' },
      { limit: 1, offset: 1 },
    );
    expect(nextPage.items).toHaveLength(1);
    expect(nextPage.items[0]?.id).not.toBe(filtered.items[0]?.id);
  });

  it('builds preview blocks without images', () => {
    const result = searchQuestionIndex(index, '', { year: 2009, kind: 'multiple-choice' }, { limit: 50 });
    expect(result.items.length).toBeGreaterThan(0);
    for (const item of result.items) {
      expect(item.preview.length).toBeGreaterThan(0);
      expect(item.preview.some((block) => block.type === 'image')).toBe(false);
    }
  });
});

describe('GET /api/questions', () => {
  function repository(): ContentRepository {
    return {
      async listExams(): Promise<ExamSummary[]> {
        return [];
      },
      async listExamPacks(): Promise<ExamPack[]> {
        return [pack2026, pack2009];
      },
      async getExam(): Promise<ExamPack | null> {
        return null;
      },
      async listQuickItems(): Promise<QuickItem[]> {
        return [];
      },
    };
  }

  it('returns paginated question search results', async () => {
    const app = createApi(repository());
    const response = await app.request('/api/questions?q=joao&limit=1');
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      items: Array<{ id: string; examId: string }>;
      total: number;
      limit: number;
      offset: number;
    };
    expect(payload.limit).toBe(1);
    expect(payload.offset).toBe(0);
    expect(payload.total).toBeGreaterThan(0);
    expect(payload.items).toHaveLength(1);
    expect(payload.items[0]?.examId).toBe('mat-a-635-2026-f1');
  });

  it('supports kind, topic and year filters', async () => {
    const app = createApi(repository());
    const response = await app.request(
      '/api/questions?year=2009&topic=complexos&kind=constructed&limit=50',
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      items: Array<{ examYear: number; kind: string; topics: string[] }>;
      total: number;
    };
    expect(payload.total).toBeGreaterThan(0);
    expect(
      payload.items.every(
        (item) =>
          item.examYear === 2009 && item.kind === 'constructed' && item.topics.includes('complexos'),
      ),
    ).toBe(true);
  });
});
