import { describe, expect, it } from 'vitest';
import { World } from '../server/world';
import { SEED_BY_ID } from '../server/residents';
import {
  dayIndexOf,
  inSleepWindow,
  isWorkingTime,
  minuteOfDay,
  nextWakeAt,
  planNextIntent,
  isPreWorkWindow,
} from '../server/planner';

describe('daily rhythm helpers', () => {
  it('wraps overnight sleep windows correctly', () => {
    const mara = SEED_BY_ID.mara!;
    expect(inSleepWindow(mara, 21 * 60 + 29)).toBe(false);
    expect(inSleepWindow(mara, 21 * 60 + 31)).toBe(true);
    expect(inSleepWindow(mara, 2 * 60)).toBe(true);
    expect(inSleepWindow(mara, 4 * 60 + 44)).toBe(true);
    expect(inSleepWindow(mara, 4 * 60 + 46)).toBe(false);
    // Going to bed at 21:30 means waking at 04:45 the next morning.
    expect(nextWakeAt(mara, 21 * 60 + 30)).toBe(1440 + 4 * 60 + 45);
    expect(nextWakeAt(mara, 4 * 60 + 44)).toBe(4 * 60 + 45);
  });

  it('handles day shifts, rest days and shift wrap correctly', () => {
    const wren = SEED_BY_ID.wren!;
    expect(isWorkingTime(wren, 8 * 60 + 20)).toBe(false);
    expect(isWorkingTime(wren, 8 * 60 + 30)).toBe(true);
    expect(isWorkingTime(wren, 17 * 60)).toBe(false);
    // Day 7 (zero-based index 6) is Wren's day off.
    expect(isWorkingTime(wren, 6 * 1440 + 9 * 60)).toBe(false);
    expect(isWorkingTime(wren, 7 * 1440 + 9 * 60)).toBe(true);
    expect(dayIndexOf(3000)).toBe(2);
    expect(minuteOfDay(3000)).toBe(120);
  });

  it('lets residents leave early enough for their commute', () => {
    const world = new World({ seed: 42 });
    const iris = world.residents.find((r) => r.id === 'iris')!;
    const seed = SEED_BY_ID.iris!;
    // Iris starts at 09:00. From 08:25 she should already be heading to the library.
    expect(isWorkingTime(seed, 8 * 60)).toBe(false);
    expect(isPreWorkWindow(seed, 8 * 60)).toBe(true);
    world.now = 8 * 60 + 25;
    const intent = planNextIntent(world, iris, seed);
    expect(intent.action).toBe('work');
    expect(intent.venueId).toBe('library');
    expect(intent.until).toBeGreaterThanOrEqual(17 * 60 + 30);
  });

  it('puts confirmed night owls to bed at home and early bakers to work', () => {
    const world = new World({ seed: 42, now: 480 });
    const sable = world.residents.find((r) => r.id === 'sable')!;
    const mara = world.residents.find((r) => r.id === 'mara')!;
    expect(planNextIntent(world, sable, SEED_BY_ID.sable!).action).toBe('sleep');
    expect(planNextIntent(world, mara, SEED_BY_ID.mara!).action).toBe('work');
  });

  it('plans valid, time-bounded free-time actions', () => {
    const world = new World({ seed: 42, now: 16 * 60 });
    for (const resident of world.residents) {
      const seed = SEED_BY_ID[resident.id]!;
      if (inSleepWindow(seed, minuteOfDay(world.now))) continue;
      const intent = planNextIntent(world, resident, seed);
      expect(['work', 'eat', 'social', 'leisure', 'rest', 'wander', 'sleep']).toContain(intent.action);
      expect(world.venues[intent.venueId]).toBeDefined();
      expect(intent.until).toBeGreaterThan(world.now);
      expect(intent.reason.length).toBeGreaterThan(2);
    }
  });
});
