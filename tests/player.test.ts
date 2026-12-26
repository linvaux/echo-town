import { describe, expect, it } from 'vitest';
import {
  buildFallbackPlayerDialogue,
  buildPlayerDialoguePrompt,
  parsePlayerDialogueResponse,
} from '../server/player-dialogue';
import { World, type WorldSave } from '../server/world';

describe('EchoTown player slice', () => {
  it('spawns 小满 at the newsroom with a first daily errand', () => {
    const world = new World({ seed: 42 });
    expect(world.player.name).toBe('小满');
    expect(world.player.title).toBe('日报新编辑');
    expect(world.player.homeId).toBe('newsroom');
    expect(world.player.task?.kind).toBe('talk_any');
    expect(world.player.task?.target).toBe(3);
    expect(world.player.coins).toBe(0);
    const snapshot = world.toSnapshot({
      metrics: {
        cpuPercent: 0,
        processCpuPercent: 0,
        ramUsedGB: 0,
        ramTotalGB: 0,
        processRamMB: 0,
        gpuUtil: null,
        vramUsedMB: null,
        vramTotalMB: null,
        gpuTempC: null,
        gpuPowerW: null,
        sampledAt: Date.now(),
      },
      llm: {
        configured: false,
        ready: false,
        state: 'disabled',
        baseUrl: '',
        model: '',
        completed: 0,
        failed: 0,
        queued: 0,
        active: 0,
      },
      outputFps: 60,
      stepsPerSecond: 0,
      uptimeSeconds: 1,
    });
    expect(snapshot.player.x).toBe(58.5);
    expect(snapshot.player).not.toHaveProperty('path');
    expect(world.map.buildings.find((b) => b.id === 'newsroom')?.name).toBe('回声镇日报社');
  });

  it('walks in real time, faces the input direction and stops at buildings', () => {
    const world = new World({ seed: 42 });
    const startY = world.player.y;
    world.setPlayerInput(0, 1);
    for (let i = 0; i < 10; i++) world.updatePlayer(50);
    expect(world.player.facing).toBe('down');
    expect(world.player.moving).toBe(true);
    expect(world.player.y).toBeGreaterThan(startY + 1);

    const bakery = world.map.buildings.find((b) => b.id === 'bakery')!;
    world.player.x = bakery.x + bakery.w / 2;
    world.player.y = bakery.y + bakery.h + 0.6;
    world.setPlayerInput(0, -1);
    for (let i = 0; i < 100; i++) world.updatePlayer(50);
    expect(world.player.facing).toBe('up');
    expect(world.player.y).toBeGreaterThan(bakery.y + bakery.h);
    expect(world.player.y).toBeLessThan(bakery.y + bakery.h + 0.8);
    world.setPlayerInput(0, 0);
    world.updatePlayer(50);
    expect(world.player.moving).toBe(false);
  });

  it('turns a small conversation into relationship, memory, events and a completed errand', () => {
    const world = new World({ seed: 42 });
    const beforeAffinity = world.player.relationships.mara!.affinity;
    const talks = ['mara', 'theo', 'iris'] as const;
    for (let i = 0; i < talks.length; i++) {
      const id = talks[i]!;
      const outcome = world.recordPlayerInteraction(id, {
        text: '今天过得怎么样？',
        reply: '还不错，谢谢你问起。',
        topic: '问候',
        affinity: 2,
        familiarity: 2,
      });
      expect(outcome.ok).toBe(true);
      expect(outcome.familiarityDelta).toBe(2);
      expect(outcome.task?.progress).toBe(i + 1);
      expect(outcome.taskCompleted).toBe(i === talks.length - 1);
      if (i === 0) expect(outcome.affinity).toBe(beforeAffinity + 2);
    }
    expect(world.player.coins).toBe(15);
    expect(world.player.task?.done).toBe(true);
    expect(world.player.talkedToday).toEqual([...talks]);
    expect(world.events.filter((e) => e.type === 'player_chat')).toHaveLength(3);
    expect(world.events.some((e) => e.type === 'milestone' && e.title.includes('委托完成'))).toBe(true);
    const mara = world.residents.find((r) => r.id === 'mara')!;
    expect(mara.memories.some((m) => m.text.includes('小满') && m.text.includes('今天过得怎么样'))).toBe(true);
    // Repeating a conversation can raise familiarity, but only distinct people
    // count toward the "talk to three different residents" errand.
    world.recordPlayerInteraction('mara', {
      text: '再聊一句。',
      reply: '好啊。',
      topic: '问候',
      affinity: 1,
      familiarity: 1,
    });
    expect(world.player.task?.progress).toBe(3);
    expect(world.player.task?.done).toBe(true);
  });

  it('sleeps to the next morning, advances the town and issues a new errand', () => {
    const world = new World({ seed: 7, now: 19 * 60 });
    const beforePapers = world.newspapers.length;
    const result = world.sleepToNextMorning();
    expect(result.day).toBe(2);
    expect(world.now).toBe(1440 + 7 * 60);
    expect(world.speed).toBe(1);
    expect(world.player.sleepCount).toBe(1);
    expect(world.player.talkedToday).toEqual([]);
    expect(world.player.x).toBe(58.5);
    expect(world.player.y).toBe(27.2);
    expect(world.player.task?.kind).toBe('talk_to');
    expect(world.player.task?.progress).toBe(0);
    expect(world.player.task?.targetResidentId).toBeTruthy();
    expect(world.newspapers.length).toBe(beforePapers + 1);
    expect(world.newspapers.at(-1)?.day).toBe(1);
    expect(world.events.at(-1)?.title).toContain('早上好，小满');

    const target = world.player.task!.targetResidentId!;
    const other = world.residents.find((r) => r.id !== target)!;
    expect(
      world.recordPlayerInteraction(other.id, {
        text: '聊聊。',
        reply: '好呀。',
        topic: '问候',
        affinity: 1,
        familiarity: 1,
      }).task?.progress,
    ).toBe(0);
    const done = world.recordPlayerInteraction(target, {
      text: '聊聊。',
      reply: '好呀。',
      topic: '问候',
      affinity: 1,
      familiarity: 1,
    });
    expect(done.task?.done).toBe(true);
    expect(done.taskCompleted).toBe(true);
    expect(world.player.coins).toBe(12);
  });

  it('round-trips the whole world, player, RNG and errand through save.json data', () => {
    const original = new World({ seed: 123, now: 11 * 60 });
    original.recordPlayerInteraction('iris', {
      text: '你觉得今天的报纸怎么样？',
      reply: '标题很好，就是油墨有点太新了。',
      topic: '工作',
      affinity: 2,
      familiarity: 3,
    });
    original.advanceMinutes(143.5);
    original.setSpeed(8);
    original.injectEvent('rain');
    const raw = JSON.stringify(original.toSave());
    const saved = JSON.parse(raw) as WorldSave;
    const restored = new World({ save: saved });

    expect(restored.now).toBe(original.now);
    expect(restored.seed).toBe(original.seed);
    expect(restored.speed).toBe(8);
    expect(restored.weather).toBe('rain');
    expect(restored.player.coins).toBe(original.player.coins);
    expect(restored.player.x).toBe(original.player.x);
    expect(restored.player.relationships.iris).toEqual(original.player.relationships.iris);
    expect(restored.player.task).toEqual(original.player.task);
    expect(restored.residents.map((r) => [r.id, r.x, r.y])).toEqual(original.residents.map((r) => [r.id, r.x, r.y]));

    restored.advanceMinutes(90);
    original.advanceMinutes(90);
    expect(restored.now).toBe(original.now);
    expect(restored.conversations).toBe(original.conversations);
    expect(restored.events.map((e) => [e.id, e.title])).toEqual(original.events.map((e) => [e.id, e.title]));
    expect(restored.residents.map((r) => [r.x, r.y])).toEqual(original.residents.map((r) => [r.x, r.y]));
  });
});

describe('player dialogue fallback and LLM parsing', () => {
  it('always has a greeting and three grounded, distinct choices', () => {
    const world = new World({ seed: 42, now: 10 * 60 });
    for (const resident of world.residents) {
      const pack = buildFallbackPlayerDialogue(world, resident);
      expect(pack.greeting.length).toBeGreaterThan(5);
      expect(pack.choices).toHaveLength(3);
      expect(new Set(pack.choices.map((c) => c.text)).size).toBe(3);
      for (const choice of pack.choices) {
        expect(choice.text.length).toBeGreaterThan(2);
        expect(choice.reply.length).toBeGreaterThan(2);
        expect(choice.familiarity).toBeGreaterThanOrEqual(1);
      }
    }
    const prompt = buildPlayerDialoguePrompt(world, world.residents[0]!);
    expect(prompt[0]?.role).toBe('system');
    expect(prompt[0]?.content).toContain('JSON');
    expect(prompt[1]?.content).toContain('小满');
  });

  it('accepts fenced JSON and rejects malformed or incomplete model output', () => {
    const good = parsePlayerDialogueResponse(
      '```json\n' +
        JSON.stringify({
          greeting: '刚出炉的面包香把你引来了？',
          choices: [
            { text: '今天的可颂怎么样？', reply: '外皮正好，我给你留了一个。', topic: '面包', affinity: 2, familiarity: 3 },
            { text: '最近镇上怎么样？', reply: '星光节快到了，大家都在准备。', topic: '小镇', affinity: 1, familiarity: 2 },
            { text: '谢谢你一直这么用心。', reply: '被你这么一说，早起也值了。', topic: '善意', affinity: 3, familiarity: 2 },
          ],
        }) +
        '\n```',
    );
    expect(good?.choices).toHaveLength(3);
    expect(good?.choices[0]?.affinity).toBe(2);
    expect(parsePlayerDialogueResponse('I cannot answer that.')).toBeNull();
    expect(parsePlayerDialogueResponse('{"greeting":"你好","choices":[]}')).toBeNull();
    expect(
      parsePlayerDialogueResponse(
        JSON.stringify({
          greeting: '你好',
          choices: [{ text: '嗨', reply: '嗨呀' }, { text: '在吗', reply: '在的' }],
        }),
      ),
    ).toBeNull();
    const clamped = parsePlayerDialogueResponse(
      JSON.stringify({
        greeting: '你好呀',
        choices: [1, 2, 3].map((i) => ({
          text: `选项${i}`,
          reply: `回应${i}`,
          topic: '闲聊',
          affinity: 999,
          familiarity: -10,
        })),
      }),
    );
    expect(clamped?.choices[0]?.affinity).toBe(4);
    expect(clamped?.choices[0]?.familiarity).toBe(1);
  });
});
