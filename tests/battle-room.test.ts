import { describe, expect, it } from 'vitest';
import { battlePlayerFromGlicko, createBattleState } from '../shared/battle-engine';
import { BattleRoomController, type BattleClient } from '../shared/battle-room';
import { MemoryBattleStore, buildBattleMe } from '../shared/battle-store';
import {
  BATTLE_QUESTION_TIME_MS,
  BATTLE_RECONNECT_GRACE_MS,
  battleResultForSlot,
  type BattleServerMessage,
} from '../shared/battle-types';
import type { QuickItem } from '../shared/types';

const NOW = 1_700_000_000_000;

function mc(id: string): QuickItem {
  return {
    id,
    questionId: id,
    examId: 'exam-1',
    examTitle: 'Matemática A — Prova 635',
    subjectSlug: 'matematica-a',
    subjectName: 'Matemática A',
    examCode: '635',
    year: 2026,
    phaseLabel: '1.ª Fase',
    version: '1',
    number: id,
    points: 12,
    kind: 'multiple-choice',
    context: [],
    statement: [{ type: 'paragraph', text: `Pergunta ${id}` }],
    options: [
      { id: 'A', content: [{ type: 'paragraph', text: 'A' }] },
      { id: 'B', content: [{ type: 'paragraph', text: 'B' }] },
    ],
    correctOptionId: 'B',
    explanation: `Explicação ${id}.`,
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

class FakeClient implements BattleClient {
  messages: BattleServerMessage[] = [];
  closed = false;

  send(data: string): void {
    this.messages.push(JSON.parse(data) as BattleServerMessage);
  }

  close(): void {
    this.closed = true;
  }

  ofType<T extends BattleServerMessage['type']>(
    type: T,
  ): Array<Extract<BattleServerMessage, { type: T }>> {
    return this.messages.filter(
      (message): message is Extract<BattleServerMessage, { type: T }> => message.type === type,
    );
  }
}

async function createRoom(questionCount = 10) {
  const store = new MemoryBattleStore();
  const playerA = await store.findOrCreatePlayer('user-a', NOW);
  const playerB = await store.findOrCreatePlayer('user-b', NOW);
  const state = createBattleState({
    id: 'b_1',
    playerA: battlePlayerFromGlicko(playerA.id, playerA),
    playerB: battlePlayerFromGlicko(playerB.id, playerB),
    questions: Array.from({ length: questionCount }, (_, index) => mc(`q${index + 1}`)),
    createdAt: NOW,
  });
  const controller = new BattleRoomController({
    state,
    store,
    players: { a: playerA, b: playerB },
  });
  return { store, controller, playerA, playerB, state };
}

function submit(
  controller: BattleRoomController,
  slot: 'a' | 'b',
  questionIndex: number,
  optionId: string,
  now: number,
): void {
  controller.receive(
    slot,
    JSON.stringify({ type: 'submit', questionIndex, selectedOptionId: optionId }),
    now,
  );
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('battle room controller and store', () => {
  it('runs an own-rhythm battle, persists Glicko-2 results and supports result reconnect', async () => {
    const { store, controller, playerA, playerB } = await createRoom(10);
    const clientA = new FakeClient();
    const clientB = new FakeClient();

    expect(controller.slotForUserId('user-a')).toBe('a');
    expect(controller.slotForUserId('user-b')).toBe('b');
    expect(controller.slotForUserId('user-c')).toBeNull();

    controller.addClient('a', clientA, NOW);
    expect(clientA.ofType('state')[0]!.snapshot.status).toBe('waiting');
    expect(clientA.ofType('question_start')).toHaveLength(0);

    controller.addClient('b', clientB, NOW);
    expect(clientB.ofType('state')[0]!.snapshot.status).toBe('active');
    expect(clientA.ofType('question_start')).toHaveLength(1);
    expect(clientB.ofType('question_start')).toHaveLength(1);
    expect(clientB.ofType('state')[0]!.snapshot.currentQuestion?.questionIndex).toBe(0);

    for (let index = 0; index < 10; index += 1) {
      submit(controller, 'a', index, 'B', NOW + 500 + index * 100);
    }
    expect(clientA.ofType('answer_ack')).toHaveLength(10);
    expect(clientA.ofType('answer_ack').at(-1)!.payload.finished).toBe(true);
    expect(clientA.ofType('question_start')).toHaveLength(10);

    for (let index = 0; index < 10; index += 1) {
      submit(controller, 'b', index, index < 4 ? 'B' : 'A', NOW + 2000 + index * 100);
    }
    expect(clientB.ofType('answer_ack').at(-1)!.payload.finished).toBe(true);
    expect(clientA.ofType('battle_end')).toHaveLength(1);
    expect(clientB.ofType('battle_end')).toHaveLength(1);
    expect(clientA.ofType('battle_end')[0]!.payload.result.winnerSlot).toBe('a');
    expect(clientA.ofType('battle_end')[0]!.payload.result.scores).toEqual({ a: 10, b: 4 });

    await flush();
    const lookupA = await store.getFinishedBattleForPlayer('user-a', 'b_1');
    expect(lookupA?.slot).toBe('a');
    expect(lookupA?.record.winnerSlot).toBe('a');
    expect(lookupA?.record.rated).toBe(true);
    const updatedA = await store.getPlayerById(playerA.id);
    const updatedB = await store.getPlayerById(playerB.id);
    expect(updatedA?.wins).toBe(1);
    expect(updatedA?.ratedGames).toBe(1);
    expect(updatedA?.rating).toBeGreaterThan(1200);
    expect(updatedB?.losses).toBe(1);
    expect(updatedB?.rating).toBeLessThan(1200);

    const result = battleResultForSlot(lookupA!.record, 'a');
    expect(result.slot).toBe('a');
    expect(result.review).toHaveLength(10);
    expect(result.opponent.id).toBe(playerB.id);

    const me = buildBattleMe(updatedA!, await store.listPlayerBattles(playerA.id, 10));
    expect(me.battles).toHaveLength(1);
    expect(me.battles[0]!.outcome).toBe('win');
    expect(me.battles[0]!.ownScore).toBe(10);
    expect(me.battles[0]!.opponentScore).toBe(4);

    const lateClient = new FakeClient();
    controller.addClient('a', lateClient, NOW + 60_000);
    expect(lateClient.ofType('state')[0]!.snapshot.status).toBe('finished');
    expect(lateClient.ofType('state')[0]!.snapshot.result?.winnerSlot).toBe('a');
  });

  it('handles invalid messages, validation errors, pings and forfeits', async () => {
    const { controller, store } = await createRoom(10);
    const clientA = new FakeClient();
    const clientB = new FakeClient();
    controller.addClient('a', clientA, NOW);
    controller.addClient('b', clientB, NOW);

    controller.receive('a', 'not json', NOW + 10);
    expect(clientA.ofType('error')[0]!.payload.code).toBe('invalid_message');

    controller.receive('a', JSON.stringify({ type: 'nope' }), NOW + 20);
    expect(clientA.ofType('error').at(-1)!.payload.code).toBe('unknown_message');

    submit(controller, 'a', 0, 'Z', NOW + 50);
    expect(clientA.ofType('error').at(-1)!.payload.code).toBe('invalid_option');

    controller.receive('a', JSON.stringify({ type: 'submit', questionIndex: 0 }), NOW + 60);
    expect(clientA.ofType('error').at(-1)!.payload.code).toBe('empty_answer');

    controller.receive('a', JSON.stringify({ type: 'submit', questionIndex: 5, selectedOptionId: 'B' }), NOW + 70);
    expect(clientA.ofType('error').at(-1)!.payload.code).toBe('invalid_question');

    controller.receive('b', JSON.stringify({ type: 'ping' }), NOW + 80);
    controller.receive('b', JSON.stringify({ type: 'forfeit' }), NOW + 90);
    expect(controller.state.status).toBe('finished');
    expect(controller.state.winnerSlot).toBe('a');
    expect(clientA.ofType('battle_end')[0]!.payload.result.winnerSlot).toBe('a');
    expect(clientB.ofType('battle_end')[0]!.payload.result.reason).toBe('forfeit');

    await flush();
    const lookup = await store.getFinishedBattleForPlayer('user-a', 'b_1');
    expect(lookup?.record.reason).toBe('forfeit');
    expect(await store.getFinishedBattleForPlayer('user-c', 'b_1')).toBeNull();
  });

  it('forfeits a disconnected player after the grace period and expires timers on tick', async () => {
    const { controller, store } = await createRoom(10);
    const clientA = new FakeClient();
    const clientB = new FakeClient();
    controller.addClient('a', clientA, NOW);
    controller.addClient('b', clientB, NOW);

    controller.tick(NOW + BATTLE_QUESTION_TIME_MS);
    expect(clientA.ofType('answer_ack')).toHaveLength(1);
    expect(clientA.ofType('answer_ack')[0]!.payload).toMatchObject({
      questionIndex: 0,
      timedOut: true,
    });
    expect(clientA.ofType('question_start')).toHaveLength(2);

    controller.removeClient('b', clientB, NOW + BATTLE_QUESTION_TIME_MS + 1000);
    expect(clientA.ofType('presence').at(-1)!.payload.graceDeadline).toBe(
      NOW + BATTLE_QUESTION_TIME_MS + 1000 + BATTLE_RECONNECT_GRACE_MS,
    );
    controller.tick(NOW + BATTLE_QUESTION_TIME_MS + 1000 + BATTLE_RECONNECT_GRACE_MS);
    expect(controller.state.status).toBe('finished');
    expect(controller.state.winnerSlot).toBe('a');
    expect(clientA.ofType('battle_end')[0]!.payload.result.reason).toBe('forfeit');

    await flush();
    const lookup = await store.getFinishedBattleForPlayer('user-a', 'b_1');
    expect(lookup?.record.winnerSlot).toBe('a');
  });

  it('keeps a player connected when the socket closes for a replaced session', async () => {
    const { controller } = await createRoom(10);
    const first = new FakeClient();
    const second = new FakeClient();
    const opponent = new FakeClient();
    controller.addClient('a', first, NOW);
    controller.addClient('b', opponent, NOW);
    controller.addClient('a', second, NOW + 50);
    expect(first.closed).toBe(true);
    controller.removeClient('a', first, NOW + 60);
    expect(controller.state.connected.a).toBe(true);
    expect(second.ofType('state')[0]!.snapshot.currentQuestion).not.toBeNull();
  });
});
