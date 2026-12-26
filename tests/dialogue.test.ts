import { describe, expect, it } from 'vitest';
import { Rng } from '../server/rng';
import { generateFallbackConversation, pickRumorLine, type DialogueContext } from '../server/dialogue';
import { World } from '../server/world';

describe('fallback dialogue engine', () => {
  const world = new World({ seed: 42 });
  const mara = world.residents.find((r) => r.id === 'mara')!;
  const theo = world.residents.find((r) => r.id === 'theo')!;
  const base: DialogueContext = { now: 480, weather: 'clear', festival: false };

  it('always returns valid, alternating two-speaker lines', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const rng = new Rng(seed);
      const result = generateFallbackConversation(mara, theo, base, rng);
      expect(result.lines.length).toBeGreaterThanOrEqual(2);
      expect(result.title).toContain(mara.name);
      expect(result.title).toContain(theo.name);
      expect(result.topicLabel.length).toBeGreaterThan(0);
      for (const line of result.lines) {
        expect([mara.id, theo.id]).toContain(line.speakerId);
        expect(line.text.trim().length).toBeGreaterThan(0);
      }
      expect(Number.isFinite(result.affinityDelta)).toBe(true);
      expect(result.familiarityDelta).toBeGreaterThan(0);
    }
  });

  it('reacts to festival, rain and rumor context', () => {
    const topics = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const rng = new Rng(seed);
      const result = generateFallbackConversation(mara, theo, { ...base, festival: true }, rng);
      topics.add(result.topic);
    }
    expect(topics.has('festival')).toBe(true);

    topics.clear();
    for (let seed = 1; seed <= 300; seed++) {
      const rng = new Rng(seed);
      const result = generateFallbackConversation(mara, theo, { ...base, weather: 'rain' }, rng);
      topics.add(result.topic);
    }
    expect(topics.has('rain')).toBe(true);

    topics.clear();
    const rumor = { targetId: 'iris', targetName: '林晚', text: '听说林晚最近在写一本神秘的书。', at: 470 };
    for (let seed = 1; seed <= 300; seed++) {
      const rng = new Rng(seed);
      const result = generateFallbackConversation(mara, theo, { ...base, rumor }, rng);
      topics.add(result.topic);
      if (result.topic === 'rumor') expect(result.lines[0]!.text).toContain('林晚');
    }
    expect(topics.has('rumor')).toBe(true);
  });

  it('is deterministic for an identical seed', () => {
    const a = generateFallbackConversation(mara, theo, base, new Rng(1234));
    const b = generateFallbackConversation(mara, theo, base, new Rng(1234));
    expect(a).toEqual(b);
  });

  it('builds rumors that mention the target', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(pickRumorLine('玛拉', new Rng(seed))).toContain('玛拉');
    }
  });
});
