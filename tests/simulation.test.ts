import { describe, expect, it } from 'vitest';
import { World } from '../server/world';

function assertInvariants(world: World): void {
  for (const r of world.residents) {
    expect(Number.isFinite(r.x)).toBe(true);
    expect(Number.isFinite(r.y)).toBe(true);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x).toBeLessThanOrEqual(world.map.width);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeLessThanOrEqual(world.map.height);
    for (const value of Object.values(r.needs)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
    expect(r.mood).toBeGreaterThanOrEqual(0);
    expect(r.mood).toBeLessThanOrEqual(100);
    expect(r.intent).not.toBeNull();
    expect(world.venues[r.intent!.venueId]).toBeDefined();
    if (r.moving) expect(r.path.length).toBeGreaterThan(0);
    else expect(r.atVenueId).not.toBeNull();
    expect(Number.isFinite(r.needs.hunger)).toBe(true);
  }
}

describe('EchoTown simulation', () => {
  it('generates the same story for the same seed', () => {
    const a = new World({ seed: 1234 });
    const b = new World({ seed: 1234 });
    a.advanceMinutes(300);
    b.advanceMinutes(300);
    expect(a.conversations).toBe(b.conversations);
    expect(a.events.map((e) => [e.at, e.type, e.title, e.text])).toEqual(
      b.events.map((e) => [e.at, e.type, e.title, e.text]),
    );
    expect(a.residents.map((r) => [r.id, Math.round(r.x * 1000), Math.round(r.y * 1000)])).toEqual(
      b.residents.map((r) => [r.id, Math.round(r.x * 1000), Math.round(r.y * 1000)]),
    );
  });

  it('lives through a full day, gossips and publishes a newspaper', () => {
    const world = new World({ seed: 42 });
    world.advanceMinutes(1440);
    expect(world.now).toBe(480 + 1440);
    expect(world.conversations).toBeGreaterThan(5);
    expect(world.newspapers).toHaveLength(1);
    expect(world.newspapers[0]!.day).toBe(1);
    expect(world.newspapers[0]!.headline.length).toBeGreaterThan(4);
    expect(world.newspapers[0]!.summary).toContain('回声镇');
    const convos = world.events.filter((e) => e.type === 'conversation');
    expect(convos.length).toBe(world.conversations);
    for (const event of convos.slice(0, 5)) {
      expect(event.dialogue!.length).toBeGreaterThanOrEqual(2);
      for (const line of event.dialogue!) {
        expect(event.agentIds).toContain(line.speakerId);
        expect(line.text.length).toBeGreaterThan(0);
      }
    }
    expect(world.events.some((e) => e.type === 'newspaper')).toBe(true);
    assertInvariants(world);
  });

  it('lets injected rain, festival and rumor change the world', () => {
    const world = new World({ seed: 7, now: 600 });
    const rain = world.injectEvent('rain');
    expect(rain?.type).toBe('weather');
    expect(world.weather).toBe('rain');
    expect(world.weatherUntil).toBe(world.now + 180);
    world.advanceMinutes(180);
    expect(world.weather).toBe('clear');
    expect(world.events.some((e) => e.type === 'weather' && e.title.includes('雨停'))).toBe(true);

    const festival = world.injectEvent('festival');
    expect(festival?.type).toBe('festival');
    expect(world.festivalUntil).not.toBeNull();
    const eventCountBefore = world.events.length;
    world.advanceMinutes(30);
    expect(world.events.length).toBeGreaterThan(eventCountBefore);
    expect(world.residents.some((r) => r.intent?.venueId === 'plaza' && r.intent?.action === 'social')).toBe(true);
    world.advanceMinutes(200);
    expect(world.festivalUntil).toBeNull();

    const rumor = world.injectEvent('rumor', { targetId: 'mara' });
    expect(rumor?.type).toBe('rumor');
    expect(rumor?.agentIds).toEqual(['mara']);
    expect(world.recentRumors.at(-1)?.targetId).toBe('mara');
    expect(world.getActiveRumor()?.targetName).toBe('玛拉');
    expect(world.injectEvent('rumor', { targetId: 'nobody' })).toBeNull();
  });

  it('can enrich a rule-based conversation with LLM lines', () => {
    const world = new World({ seed: 42 });
    world.advanceMinutes(1440);
    const event = world.events.find((e) => e.type === 'conversation')!;
    expect(event).toBeDefined();
    const [aId, bId] = event.agentIds as [string, string];
    const before = event.dialogue![0]!.text;

    const ok = world.applyLlmDialogue(event.id, [
      { speakerId: aId, text: '今天的风把面包香吹过了整条街。' },
      { speakerId: bId, text: '那我要去晚了，可就没有刚出炉的可颂了。' },
      { speakerId: aId, text: '给我留一个靠窗的位置。' },
    ]);
    expect(ok).toBe(true);
    expect(event.source).toBe('llm');
    expect(event.dialogue).toHaveLength(3);
    expect(event.dialogue![0]!.text).not.toBe(before);
    const a = world.residents.find((r) => r.id === aId)!;
    expect(a.memories.some((m) => m.eventId === event.id && m.text.includes('给我留一个靠窗的位置'))).toBe(true);

    const bad = world.applyLlmDialogue(event.id, [
      { speakerId: 'outsider', text: '我不该出现在这里。' },
      { speakerId: aId, text: '……' },
    ]);
    expect(bad).toBe(false);
    expect(event.source).toBe('llm');
  });

  it('keeps memory and event buffers bounded during long runs', () => {
    const world = new World({ seed: 5 });
    world.advanceMinutes(1440 * 2);
    for (const r of world.residents) {
      expect(r.memories.length).toBeLessThanOrEqual(80);
      expect(r.memories.length).toBeGreaterThan(0);
    }
    expect(world.newspapers.length).toBe(2);
    expect(world.events.length).toBeLessThanOrEqual(2400);
    expect(world.events.filter((e) => e.type === 'newspaper')).toHaveLength(2);
  });
});
