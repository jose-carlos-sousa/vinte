import { serve } from '@hono/node-server';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from '../shared/api-app';
import { MemoryAuthStore } from '../shared/auth';
import { applyExamOverride, type ExamOverride } from '../shared/overrides';
import type { ContentRepository } from '../shared/repository';
import { parseExamPack } from '../shared/schema';
import {
  buildQuickItems,
  examSummary,
  type ExamPack,
  type ExamSummary,
  type QuickItem,
} from '../shared/types';
import { NodeBattleHub } from './battle-hub';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const examsDir = path.join(root, 'content', 'exams');
const overridesDir = path.join(root, 'content', 'overrides');

async function loadValidatedPacks(): Promise<ExamPack[]> {
  const files = (await readdir(examsDir)).filter((file) => file.endsWith('.json')).sort();
  const packs: ExamPack[] = [];
  for (const file of files) {
    let pack = parseExamPack(JSON.parse(await readFile(path.join(examsDir, file), 'utf8')));
    try {
      const overrideFile = path.join(overridesDir, `${pack.id}.json`);
      const parsed = JSON.parse(await readFile(overrideFile, 'utf8')) as ExamOverride | ExamOverride[];
      const overrides = Array.isArray(parsed) ? parsed : [parsed];
      for (const override of overrides) pack = applyExamOverride(pack, override);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (pack.content.status === 'validated') packs.push(pack);
  }
  return packs.sort(
    (a, b) => b.year - a.year || a.phase.localeCompare(b.phase) || a.title.localeCompare(b.title),
  );
}

class FileRepository implements ContentRepository {
  async listExams(): Promise<ExamSummary[]> {
    return (await loadValidatedPacks()).map(examSummary);
  }

  async listExamPacks(): Promise<ExamPack[]> {
    return loadValidatedPacks();
  }

  async getExam(idOrSlug: string): Promise<ExamPack | null> {
    return (
      (await loadValidatedPacks()).find((pack) => pack.id === idOrSlug || pack.slug === idOrSlug) ??
      null
    );
  }

  async listQuickItems(): Promise<QuickItem[]> {
    return (await loadValidatedPacks())
      .flatMap(buildQuickItems)
      .sort((a, b) => b.year - a.year || a.id.localeCompare(b.id));
  }
}

const repository = new FileRepository();
const authStore = new MemoryAuthStore();
const battleHub = new NodeBattleHub(repository, authStore);
const app = createApi(
  repository,
  battleHub,
  {
    store: authStore,
    config: {
      googleClientId: process.env.GOOGLE_CLIENT_ID,
      googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
      appOrigin: process.env.APP_ORIGIN ?? 'http://localhost:5173',
    },
  },
);

const port = Number(process.env.PORT ?? 8787);
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
battleHub.attach(server as unknown as import('node:http').Server);
