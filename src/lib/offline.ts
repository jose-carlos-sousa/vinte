import {
  buildQuestionSearchIndex,
  searchQuestionIndex,
  type QuestionSearchFilters,
  type QuestionSearchOptions,
  type QuestionSearchResult,
} from '../../shared/question-search';
import type { ExamPack, ExamSummary, QuickItem, RichBlock } from '../../shared/types';
import { examSummary } from '../../shared/types';
import { fetchExamPack, fetchExamSummaries, fetchQuestionSearch, fetchQuickItems } from './api';
import {
  deleteSavedPack,
  getQuickPack,
  getSavedPack,
  getSavedPacks,
  hasQuickPack,
  savePack,
  saveQuickPack,
} from './db';

export const CONTENT_CACHE = 'vinte-content-v1';

export function assetUrl(assetId: string): string {
  return `/assets/content/${encodeURIComponent(assetId)}`;
}

export function collectBlockAssets(blocks: RichBlock[], output: Set<string>): void {
  for (const block of blocks) {
    if (block.type === 'image') output.add(block.assetId);
  }
}

export function collectExamAssets(pack: ExamPack): string[] {
  const assets = new Set<string>();
  for (const group of pack.groups) collectBlockAssets(group.context, assets);
  for (const question of pack.questions) {
    collectBlockAssets(question.statement, assets);
    collectBlockAssets(question.officialSolution, assets);
    for (const option of question.options ?? []) collectBlockAssets(option.content, assets);
    for (const part of question.selectionParts ?? []) {
      for (const option of part.options) collectBlockAssets(option.content, assets);
    }
  }
  return [...assets];
}

export function collectQuickAssets(items: QuickItem[]): string[] {
  const assets = new Set<string>();
  for (const item of items) {
    collectBlockAssets(item.context, assets);
    collectBlockAssets(item.statement, assets);
    for (const option of item.options ?? []) collectBlockAssets(option.content, assets);
  }
  return [...assets];
}

async function cacheAssets(assetIds: string[]): Promise<{ cached: number; failed: string[] }> {
  if (assetIds.length === 0) return { cached: 0, failed: [] };
  if (!('caches' in window)) return { cached: 0, failed: assetIds };
  const cache = await caches.open(CONTENT_CACHE);
  let cached = 0;
  const failed: string[] = [];
  await Promise.all(
    assetIds.map(async (assetId) => {
      const url = assetUrl(assetId);
      try {
        const existing = await cache.match(url);
        if (existing) {
          cached += 1;
          return;
        }
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await cache.put(url, response.clone());
        cached += 1;
      } catch {
        failed.push(assetId);
      }
    }),
  );
  return { cached, failed };
}

export async function downloadExamPack(pack: ExamPack): Promise<{ failedAssets: string[] }> {
  const cached = await cacheAssets(collectExamAssets(pack));
  await savePack(pack);
  return { failedAssets: cached.failed };
}

export async function removeExamDownload(id: string): Promise<void> {
  await deleteSavedPack(id);
}

export async function isExamSaved(id: string): Promise<boolean> {
  return (await getSavedPack(id)) !== null;
}

export async function loadExamPack(idOrSlug: string, online = navigator.onLine): Promise<ExamPack | null> {
  if (online) {
    try {
      return await fetchExamPack(idOrSlug);
    } catch {
      // Fall through to the local download.
    }
  }
  return getSavedPack(idOrSlug);
}

export async function loadExamSummaries(online = navigator.onLine): Promise<ExamSummary[]> {
  if (online) {
    try {
      return await fetchExamSummaries();
    } catch {
      // Offline fallback.
    }
  }
  return (await getSavedPacks()).map(examSummary);
}

export async function downloadQuickPack(items: QuickItem[]): Promise<{ failedAssets: string[] }> {
  const cached = await cacheAssets(collectQuickAssets(items));
  await saveQuickPack(items);
  return { failedAssets: cached.failed };
}

export async function loadQuickItems(online = navigator.onLine): Promise<QuickItem[]> {
  if (online) {
    try {
      return await fetchQuickItems();
    } catch {
      // Offline fallback.
    }
  }
  return getQuickPack();
}

export async function isQuickSaved(): Promise<boolean> {
  return hasQuickPack();
}

export async function loadQuestionSearch(
  online: boolean,
  query: string,
  filters: QuestionSearchFilters,
  options: QuestionSearchOptions,
): Promise<QuestionSearchResult> {
  if (online) {
    try {
      return await fetchQuestionSearch(query, filters, options);
    } catch {
      // Fall back to the packs saved on this device.
    }
  }
  const packs = await getSavedPacks();
  const index = buildQuestionSearchIndex(packs);
  return searchQuestionIndex(index, query, filters, options);
}
