import { createApi } from '../shared/api-app';
import type { ContentRepository } from '../shared/repository';
import { examSummary, type ExamPack, type ExamSummary, type QuickItem } from '../shared/types';
import { WorkerBattleApi } from './battle-service';
import { D1AuthStore } from './d1-auth-store';
import type { Env } from './env';

export { BattleRoom } from './battle-room';
export { Matchmaker } from './matchmaker';

function parseJson<T>(value: string, label: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`Invalid JSON stored for ${label}.`);
  }
}

class D1Repository implements ContentRepository {
  constructor(private readonly db: D1Database) {}

  async listExams(): Promise<ExamSummary[]> {
    const result = await this.db
      .prepare('SELECT payload FROM exams WHERE content_status = ? ORDER BY year DESC, phase ASC, title ASC')
      .bind('validated')
      .all<{ payload: string }>();
    return result.results.map((row) => examSummary(parseJson<ExamPack>(row.payload, 'exam summary')));
  }

  async listExamPacks(): Promise<ExamPack[]> {
    const result = await this.db
      .prepare('SELECT payload FROM exams WHERE content_status = ? ORDER BY year DESC, phase ASC, title ASC')
      .bind('validated')
      .all<{ payload: string }>();
    return result.results.map((row) => parseJson<ExamPack>(row.payload, 'exam pack'));
  }

  async getExam(idOrSlug: string): Promise<ExamPack | null> {
    const row = await this.db
      .prepare('SELECT payload FROM exams WHERE (id = ? OR slug = ?) AND content_status = ? LIMIT 1')
      .bind(idOrSlug, idOrSlug, 'validated')
      .first<{ payload: string }>();
    return row ? parseJson<ExamPack>(row.payload, 'exam pack') : null;
  }

  async listQuickItems(): Promise<QuickItem[]> {
    const result = await this.db
      .prepare(
        'SELECT qi.payload FROM quick_items qi JOIN exams e ON e.id = qi.exam_id WHERE e.content_status = ? ORDER BY qi.year DESC, qi.id ASC',
      )
      .bind('validated')
      .all<{ payload: string }>();
    return result.results.map((row) => parseJson<QuickItem>(row.payload, 'quick item'));
  }
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const wsMatch = /^\/api\/battles\/([A-Za-z0-9_-]+)\/ws$/.exec(url.pathname);
    if (wsMatch) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return jsonResponse(
          { error: 'upgrade_required', message: 'É necessário um upgrade de WebSocket.' },
          426,
        );
      }
      const battleId = wsMatch[1] ?? '';
      const stub = env.BATTLE_ROOM.get(env.BATTLE_ROOM.idFromName(battleId));
      return stub.fetch(request);
    }

    const repository = new D1Repository(env.DB);
    const authStore = new D1AuthStore(env.DB);
    const battleApi = new WorkerBattleApi(env);
    const app = createApi(
      repository,
      battleApi,
      {
        store: authStore,
        config: {
          googleClientId: env.GOOGLE_CLIENT_ID,
          googleClientSecret: env.GOOGLE_CLIENT_SECRET,
          appOrigin: env.APP_ORIGIN,
        },
      },
    );
    return app.fetch(request, env, ctx);
  },
};
