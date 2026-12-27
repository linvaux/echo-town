import { describe, expect, it } from 'vitest';
import { World } from '../server/world';
import {
  buildPlayerReplyPrompt,
  parsePlayerReplyResponse,
  buildFallbackPlayerReply,
} from '../server/player-dialogue';
import {
  buildFallbackMorningLetter,
  buildMorningLetterPrompt,
  morningLetterSender,
  parseMorningLetterReply,
} from '../server/morning-letter';

describe('AI presence — free-form dialogue', () => {
  it('builds a grounded multi-turn prompt with the latest player line and resident context', () => {
    const world = new World({ seed: 42, now: 600 });
    const resident = world.residents.find((r) => r.id === 'mara')!;
    const history = [
      { speaker: 'npc' as const, text: '刚出炉的可颂要尝尝吗？' },
      { speaker: 'player' as const, text: '今天的工作顺利吗？' },
      { speaker: 'npc' as const, text: '发酵得正好，就是波比又打翻了一罐糖。' },
      { speaker: 'player' as const, text: '那明天我再来找你，尝尝你的新配方。' },
    ];
    const prompt = buildPlayerReplyPrompt(world, resident, history);
    expect(prompt[0]?.role).toBe('system');
    expect(prompt[0]?.content).toContain('自由聊天');
    expect(prompt[0]?.content).toContain('{"reply"');
    expect(prompt[1]?.content).toContain('那明天我再来找你，尝尝你的新配方。');
    expect(prompt[1]?.content).toContain('玛拉');
    expect(prompt[1]?.content).toContain('面包师');
  });

  it('parses and clamps a model reply, and rejects malformed JSON', () => {
    const good = parsePlayerReplyResponse(
      '```json\n{"reply":"说定了，我明天给你留窗边的位置。","affinity":9,"familiarity":9}\n```',
    );
    expect(good).toEqual({
      reply: '说定了，我明天给你留窗边的位置。',
      affinity: 3,
      familiarity: 2,
    });
    const negative = parsePlayerReplyResponse('{"reply":"哼，才不是呢。","affinity":-5,"familiarity":-2}');
    expect(negative?.affinity).toBe(-1);
    expect(negative?.familiarity).toBe(0);
    expect(parsePlayerReplyResponse('not json at all')).toBeNull();
    expect(parsePlayerReplyResponse('{"reply":"","affinity":1}')).toBeNull();
    expect(parsePlayerReplyResponse('{"reply":"好的","affinity":1}')?.affinity).toBe(1);
  });

  it('always has an in-character fallback reply if the local model is unavailable', () => {
    const world = new World({ seed: 42, now: 600 });
    const resident = world.residents[0]!;
    const fallback = buildFallbackPlayerReply(world, resident);
    expect(fallback.reply.length).toBeGreaterThan(8);
    expect(fallback.affinity).toBe(1);
    expect(fallback.familiarity).toBe(1);
  });
});

describe('AI presence — morning letters', () => {
  it('chooses the order sender, mentions today’s order in the fallback and round-trips the prompt', () => {
    const world = new World({ seed: 42, now: 600 });
    world.sleepToNextMorning();
    const sender = morningLetterSender(world);
    expect(sender.id).toBe(world.player.garden.order?.residentId);
    const letter = buildFallbackMorningLetter(world);
    expect(letter.source).toBe('rules');
    expect(letter.day).toBe(2);
    expect(letter.senderName).toBe(sender.name);
    expect(letter.senderId).toBe(sender.id);
    expect(letter.text).toContain('小满');
    expect(letter.text).toContain('晨露萝卜');
    expect(letter.text).toContain('2 份');
    const prompt = buildMorningLetterPrompt(world, sender);
    expect(prompt[0]?.content).toContain('晨间便笺');
    expect(prompt[0]?.content).toContain('{"text"');
    expect(prompt[1]?.content).toContain('玛拉');
    expect(prompt[1]?.content).toContain('晨露萝卜');
    expect(prompt[1]?.content).toContain('小满');
  });

  it('parses a model letter and rejects empty or malformed letters', () => {
    expect(parseMorningLetterReply('{"text":"早上好，小满。今天的小院一定有新故事。"}')).toBe(
      '早上好，小满。今天的小院一定有新故事。',
    );
    expect(parseMorningLetterReply('```json\n{"text":"给你留了窗边的位子。"}\n```')).toContain('窗边');
    expect(parseMorningLetterReply('{"text":"..."}')).toBeNull();
    expect(parseMorningLetterReply('早上好')).toBeNull();
  });

  it('defaults to no letter in a fresh world and persists a letter through save + restore', () => {
    const world = new World({ seed: 42 });
    expect(world.player.morningLetter).toBeNull();
    world.sleepToNextMorning();
    const letter = buildFallbackMorningLetter(world);
    world.player.morningLetter = letter;
    const restored = new World({ save: JSON.parse(JSON.stringify(world.toSave())) });
    expect(restored.player.morningLetter).toEqual(letter);
    expect(restored.player.morningLetter?.senderName).toBe('玛拉');
  });
});
