import { afterEach, describe, expect, it } from 'vitest';
import { NodeBattleHub } from '../server/battle-hub';
import { MemoryAuthStore } from '../shared/auth';
import type { BattleRoomController } from '../shared/battle-room';
import type { ContentRepository } from '../shared/repository';
import type { ExamPack, ExamSummary, QuickItem } from '../shared/types';

function mc(index: number): QuickItem {
  return {
    id: `q${index}`,
    questionId: `q${index}`,
    examId: 'exam-1',
    examTitle: 'Matemática A — Prova 635',
    subjectSlug: 'matematica-a',
    subjectName: 'Matemática A',
    examCode: '635',
    year: 2026,
    phaseLabel: '1.ª Fase',
    version: '1',
    number: String(index),
    points: 12,
    kind: 'multiple-choice',
    context: [],
    statement: [{ type: 'paragraph', text: `Pergunta ${index}` }],
    options: [
      { id: 'A', content: [{ type: 'paragraph', text: 'A' }] },
      { id: 'B', content: [{ type: 'paragraph', text: 'B' }] },
    ],
    correctOptionId: 'B',
    explanation: `Explicação ${index}.`,
    estimatedSeconds: 20,
    topics: ['funcoes'],
    source: {
      examPage: 1,
      criteriaPage: 2,
      examUrl: 'https://example.com/exam.pdf',
      criteriaUrl: 'https://example.com/criteria.pdf',
    },
  };
}

function fakeRepository(): ContentRepository {
  const items = Array.from({ length: 12 }, (_, index) => mc(index + 1));
  return {
    async listExams(): Promise<ExamSummary[]> {
      return [];
    },
    async listExamPacks(): Promise<ExamPack[]> {
      return [];
    },
    async getExam(): Promise<ExamPack | null> {
      return null;
    },
    async listQuickItems(): Promise<QuickItem[]> {
      return items;
    },
  };
}

class FakeClient {
  messages: Array<{ type: string; payload?: unknown; snapshot?: { status?: string } }> = [];

  send(data: string): void {
    this.messages.push(JSON.parse(data) as { type: string });
  }

  close(): void {
    // no-op
  }
}

const hubs: NodeBattleHub[] = [];

afterEach(() => {
  for (const hub of hubs.splice(0)) hub.dispose();
});

describe('local Node battle hub with accounts', () => {
  it('matches two users, runs 10 questions at own rhythm and stores Glicko-2 results', async () => {
    const hub = new NodeBattleHub(fakeRepository(), new MemoryAuthStore(), {
      matchIntervalMs: 60_000,
    });
    hubs.push(hub);

    const queueA = await hub.joinQueue('user-a');
    expect(queueA.status).toBe('queued');
    const queueB = await hub.joinQueue('user-b');
    expect(queueB.status).toBe('matched');
    expect(queueB.battleId).toBeTruthy();
    const battleId = queueB.battleId!;

    expect(await hub.getQueue('user-a')).toMatchObject({ status: 'matched', battleId });
    expect(await hub.joinQueue('user-a')).toMatchObject({ status: 'matched', battleId });

    const rooms = (hub as unknown as { rooms: Map<string, { controller: BattleRoomController }> })
      .rooms;
    const controller = rooms.get(battleId)!.controller;
    const clientA = new FakeClient();
    const clientB = new FakeClient();
    const base = Date.now();
    controller.addClient('a', clientA, base);
    controller.addClient('b', clientB, base);

    for (let questionIndex = 0; questionIndex < 10; questionIndex += 1) {
      controller.receive(
        'a',
        JSON.stringify({ type: 'submit', questionIndex, selectedOptionId: 'B' }),
        base + 500 + questionIndex * 100,
      );
      controller.receive(
        'b',
        JSON.stringify({
          type: 'submit',
          questionIndex,
          selectedOptionId: questionIndex < 5 ? 'B' : 'A',
        }),
        base + 2000 + questionIndex * 100,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(controller.state.status).toBe('finished');
    expect(controller.state.winnerSlot).toBe('a');

    const meA = await hub.getMe('user-a');
    expect(meA.player.rating).toBeGreaterThan(1200);
    expect(meA.player.wins).toBe(1);
    expect(meA.player.ratedGames).toBe(1);
    expect(meA.battles).toHaveLength(1);
    expect(meA.battles[0]!.outcome).toBe('win');
    expect(meA.battles[0]!.ownScore).toBe(10);
    expect(meA.battles[0]!.opponentScore).toBe(5);
    expect(meA.battles[0]!.opponent.rating).toBeLessThan(1200);

    const meB = await hub.getMe('user-b');
    expect(meB.player.losses).toBe(1);
    expect(meB.battles[0]!.outcome).toBe('loss');

    const resultA = await hub.getBattle('user-a', battleId);
    expect(resultA?.winnerSlot).toBe('a');
    expect(resultA?.slot).toBe('a');
    expect(resultA?.review).toHaveLength(10);
    expect(await hub.getBattle('user-b', battleId)).toMatchObject({ slot: 'b' });
    expect(await hub.getBattle('user-c', battleId)).toBeNull();
  });

  it('creates a private invite and starts a battle when a guest joins by code', async () => {
    const hub = new NodeBattleHub(fakeRepository(), new MemoryAuthStore(), {
      matchIntervalMs: 60_000,
    });
    hubs.push(hub);

    const created = await hub.createPrivateInvite('user-host');
    expect(created.status).toBe('waiting');
    expect(created.code).toMatch(/^[A-F0-9]{8}$/);
    expect(await hub.getPrivateInvite('user-host', created.code)).toMatchObject({
      status: 'waiting',
      code: created.code,
    });
    await expect(hub.joinPrivateInvite('user-host', created.code)).rejects.toMatchObject({
      status: 409,
      code: 'cannot_join_own',
    });
    await expect(hub.getPrivateInvite('user-outsider', created.code)).rejects.toMatchObject({
      status: 404,
    });

    const joined = await hub.joinPrivateInvite('user-guest', created.code.toLowerCase());
    expect(joined.status).toBe('matched');
    expect(joined.battleId).toBeTruthy();
    const hostStatus = await hub.getPrivateInvite('user-host', created.code);
    expect(hostStatus).toMatchObject({ status: 'matched', battleId: joined.battleId });
    expect(await hub.joinPrivateInvite('user-guest', created.code)).toMatchObject({
      status: 'matched',
      battleId: joined.battleId,
    });
    await expect(hub.joinPrivateInvite('user-other', created.code)).rejects.toMatchObject({
      status: 409,
      code: 'invite_used',
    });

    const second = await hub.createPrivateInvite('user-host');
    expect(await hub.cancelPrivateInvite('user-host', second.code)).toEqual({ ok: true });
    await expect(hub.getPrivateInvite('user-host', second.code)).rejects.toMatchObject({
      status: 404,
    });
    await expect(hub.cancelPrivateInvite('user-other', created.code)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('lets a user leave the queue and returns idle when nobody is waiting', async () => {
    const hub = new NodeBattleHub(fakeRepository(), new MemoryAuthStore(), {
      matchIntervalMs: 60_000,
    });
    hubs.push(hub);
    expect(await hub.getQueue('user-c')).toMatchObject({ status: 'idle' });
    expect(await hub.joinQueue('user-c')).toMatchObject({ status: 'queued' });
    expect(await hub.leaveQueue('user-c')).toMatchObject({ status: 'idle' });
    expect(await hub.getQueue('user-c')).toMatchObject({ status: 'idle' });
    expect((await hub.getMe('user-c')).player.rating).toBe(1200);
    expect((await hub.getMe('user-c')).player.provisional).toBe(true);
  });
});
