import type { ActionType, Intent, Needs, Resident, VenueInfo, Weather } from '../shared/types';
import type { ResidentSeed } from './residents';
import type { Rng } from './rng';
import type { TownGrid } from './pathfinding';

export const WALK_TILES_PER_GAME_MINUTE = 1.1;
/** How early a resident may leave for a shift before it becomes "work". */
export const PREWORK_MAX_MINUTES = 120;

/** The slice of World that the planner needs. World implements this structurally. */
export interface PlannerWorld {
  now: number;
  weather: Weather;
  festivalUntil: number | null;
  venues: Record<string, VenueInfo>;
  grid: TownGrid;
  venueSlots: Record<string, { x: number; y: number }[]>;
  rng: Rng;
  residents: Resident[];
}

/** Need changes per game minute. Values are intentionally readable at 1x speed. */
export const ACTIVITY_EFFECTS: Record<ActionType | 'travel', Needs> = {
  sleep: { hunger: -0.032, energy: 0.42, social: -0.008, fun: -0.006 },
  work: { hunger: -0.092, energy: -0.082, social: -0.024, fun: -0.034 },
  eat: { hunger: 0.78, energy: 0.018, social: 0.025, fun: 0.04 },
  social: { hunger: -0.05, energy: -0.018, social: 0.5, fun: 0.13 },
  leisure: { hunger: -0.06, energy: -0.025, social: 0.05, fun: 0.46 },
  rest: { hunger: -0.04, energy: 0.24, social: -0.014, fun: 0.035 },
  wander: { hunger: -0.055, energy: -0.028, social: 0.12, fun: 0.16 },
  travel: { hunger: -0.066, energy: -0.045, social: -0.018, fun: -0.02 },
};

export function minuteOfDay(now: number): number {
  return ((now % 1440) + 1440) % 1440;
}

export function dayIndexOf(now: number): number {
  return Math.floor(now / 1440);
}

export function dayStartOf(now: number): number {
  return Math.floor(now / 1440) * 1440;
}

export function isRestDay(dayIndex: number, seed: ResidentSeed): boolean {
  return ((dayIndex % 7) + 7) % 7 === seed.dayOff;
}

export function inSleepWindow(seed: ResidentSeed, dayMinute: number): boolean {
  const { sleepStart, sleepEnd } = seed;
  if (sleepStart > sleepEnd) return dayMinute >= sleepStart || dayMinute < sleepEnd;
  return dayMinute >= sleepStart && dayMinute < sleepEnd;
}

export function nextWakeAt(seed: ResidentSeed, now: number): number {
  const dayStart = dayStartOf(now);
  const dayMin = minuteOfDay(now);
  const { sleepStart, sleepEnd } = seed;
  if (sleepStart > sleepEnd) {
    if (dayMin >= sleepStart) return dayStart + 1440 + sleepEnd;
    if (dayMin < sleepEnd) return dayStart + sleepEnd;
  } else if (dayMin >= sleepStart && dayMin < sleepEnd) {
    return dayStart + sleepEnd;
  }
  return now + 1;
}

export function isWorkingTime(seed: ResidentSeed, now: number): boolean {
  if (!seed.workVenueId) return false;
  const dayIdx = dayIndexOf(now);
  if (isRestDay(dayIdx, seed)) return false;
  const m = minuteOfDay(now);
  return m >= seed.workStart && m < seed.workEnd;
}

export function minutesUntilNextWorkStart(seed: ResidentSeed, now: number): number | null {
  if (!seed.workVenueId) return null;
  if (isRestDay(dayIndexOf(now), seed)) return null;
  const m = minuteOfDay(now);
  if (m < seed.workStart) return seed.workStart - m;
  return null;
}

export function isPreWorkWindow(seed: ResidentSeed, now: number): boolean {
  const until = minutesUntilNextWorkStart(seed, now);
  return until != null && until <= PREWORK_MAX_MINUTES;
}

export function workEndsAt(seed: ResidentSeed, now: number): number {
  return dayStartOf(now) + seed.workEnd;
}

/** Actual walking time (in game minutes) along the current road network. */
export function travelMinutesToVenue(world: PlannerWorld, agent: Resident, venueId: string): number {
  const slots = world.venueSlots[venueId];
  const venue = world.venues[venueId];
  if (!venue) return 30;
  const target = slots?.[0] ?? { x: Math.floor(venue.center.x), y: Math.floor(venue.center.y) };
  const path = world.grid.findPath({ x: agent.x, y: agent.y }, target);
  if (!path) return 90;
  return path.length / WALK_TILES_PER_GAME_MINUTE + 1;
}

export function isSleepWindowForAgent(agent: Resident, seed: ResidentSeed, now: number): boolean {
  return inSleepWindow(seed, minuteOfDay(now));
}

export function isWorkingForAgent(agent: Resident, seed: ResidentSeed, now: number): boolean {
  return isWorkingTime(seed, now);
}

function clampNeed(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function venueLoad(world: PlannerWorld, agent: Resident, venueId: string): number {
  let n = 0;
  for (const other of world.residents) {
    if (other.id === agent.id) continue;
    if (!other.moving && other.atVenueId === venueId) n++;
    else if (other.moving && other.intent?.venueId === venueId) n++;
  }
  return n;
}

function chooseVenue(
  world: PlannerWorld,
  seed: ResidentSeed,
  agent: Resident,
  category: 'eat' | 'social' | 'fun' | 'rest' | 'wander',
): string {
  const rng = world.rng;
  const venueMap = world.venues;
  const eatDefaults = ['bakery', 'cafe', agent.homeId, 'tavern'];
  const socialDefaults = ['plaza', 'cafe', 'tavern', 'park', 'library'];
  const funDefaults = ['plaza', 'park', 'library', 'cafe', 'tavern'];
  const restDefaults = [agent.homeId, 'park', 'cafe', 'library'];
  const wanderDefaults = ['plaza', 'park'];
  const defaults =
    category === 'eat'
      ? eatDefaults
      : category === 'social'
        ? socialDefaults
        : category === 'fun'
          ? funDefaults
          : category === 'rest'
            ? restDefaults
            : wanderDefaults;
  const favorite = category === 'wander' ? undefined : seed.favorites[category];
  let chosen: string;
  if (favorite && venueMap[favorite] && rng.chance(0.58)) chosen = favorite;
  else chosen = rng.pick(defaults.filter((id) => venueMap[id]));

  // Rain drives people under a roof. Outdoorsy types still prefer the park
  // whenever the sun is out.
  if (world.weather === 'rain' && !venueMap[chosen]?.indoor) {
    const indoor = defaults.filter((id) => venueMap[id]?.indoor);
    if (favorite && venueMap[favorite]?.indoor) chosen = favorite;
    else if (indoor.length > 0) chosen = rng.pick(indoor);
  }
  return chosen;
}

function breakFoodVenue(world: PlannerWorld, seed: ResidentSeed, agent: Resident): string {
  const foodVenues = ['bakery', 'cafe', 'tavern'];
  const options: string[] = [];
  if (seed.workVenueId && foodVenues.includes(seed.workVenueId)) options.push(seed.workVenueId);
  if (foodVenues.includes(seed.favorites.eat)) options.push(seed.favorites.eat);
  options.push('bakery', 'cafe');
  if (minuteOfDay(world.now) >= 17 * 60) options.push('tavern');
  return world.rng.pick(options.filter((id) => world.venues[id]));
}

function repeatPenalty(agent: Resident, action: ActionType, venueId: string): number {
  const prev = agent.intent;
  if (!prev) return 0;
  let penalty = 0;
  if (prev.action === action) penalty += 6;
  if (prev.action === action && prev.venueId === venueId) penalty += 9;
  else if (prev.venueId === venueId) penalty += 3;
  return penalty;
}

function baseIntent(
  world: PlannerWorld,
  action: ActionType,
  venueId: string,
  reason: string,
  until: number,
): Intent {
  return { action, venueId, reason, startedAt: world.now, until };
}

/**
 * Choose what a resident should be doing right now.
 *
 * Order of precedence:
 *   1. Sleep (hard biological requirement)
 *   2. Festival at the plaza (town-wide override)
 *   3. Work shift, with lunch/dinner and low-need breaks
 *   4. Free time: utility scores from hunger / energy / social / fun + personality
 */
export function planNextIntent(world: PlannerWorld, agent: Resident, seed: ResidentSeed): Intent {
  const now = world.now;
  const rng = world.rng;
  const dayMin = minuteOfDay(now);
  const dayIdx = dayIndexOf(now);
  const venues = world.venues;
  const traits = new Set(seed.traits);

  if (inSleepWindow(seed, dayMin)) {
    const until = nextWakeAt(seed, now);
    const reason = dayMin >= seed.sleepStart || dayMin < seed.sleepEnd
      ? dayMin < seed.sleepEnd
        ? '天还没亮，再睡一会儿'
        : '夜已经深了，回家睡觉'
      : '眼皮打架了，回家补觉';
    return baseIntent(world, 'sleep', seed.homeId, reason, until);
  }

  if (world.festivalUntil != null && now < world.festivalUntil) {
    return baseIntent(world, 'social', 'plaza', '星光节开始了，去广场凑热闹！', world.festivalUntil);
  }

  const working = isWorkingTime(seed, now);
  if (working && seed.workVenueId) {
    const workVenue = venues[seed.workVenueId]?.name ?? '工作地点';
    if (agent.needs.hunger < 24) {
      const v = breakFoodVenue(world, seed, agent);
      return baseIntent(world, 'eat', v, '肚子咕咕叫，得先找点东西吃', now + rng.int(42, 55));
    }
    if (agent.needs.energy < 14) {
      const v = chooseVenue(world, seed, agent, 'rest');
      return baseIntent(world, 'rest', v, '精力快见底了，得歇一会儿', now + rng.int(28, 42));
    }
    const lunchDue = dayMin >= 12 * 60 && dayMin < 13 * 60 + 30 && seed.workEnd > 12 * 60;
    const dinnerDue = dayMin >= 18 * 60 && dayMin < 19 * 60 + 30;
    if ((lunchDue || dinnerDue) && agent.lastMealDay !== dayIdx) {
      const v = breakFoodVenue(world, seed, agent);
      return baseIntent(
        world,
        'eat',
        v,
        lunchDue ? '午休时间，去吃点热乎的' : '先垫垫肚子，晚班还长呢',
        now + rng.int(48, 62),
      );
    }
    return baseIntent(
      world,
      'work',
      seed.workVenueId,
      `${seed.role}的班次时间 · ${workVenue}`,
      Math.max(now + 20, workEndsAt(seed, now)),
    );
  }

  // If the next shift is close, leave early enough to walk there on time
  // instead of starting a long lunch across town five minutes before work.
  if (!working && seed.workVenueId) {
    const untilWork = minutesUntilNextWorkStart(seed, now);
    if (untilWork != null) {
      const commute = travelMinutesToVenue(world, agent, seed.workVenueId);
      if (untilWork <= commute + 5) {
        return baseIntent(
          world,
          'work',
          seed.workVenueId,
          untilWork <= 15 ? '快到上班时间了，得赶紧走了' : '提前出发去工作地点准备一下',
          Math.max(now + 15, workEndsAt(seed, now)),
        );
      }
    }
  }

  // Free time. This is the "two brains" split: the LLM can add colour to
  // conversations later, while everyday errands stay cheap and deterministic.
  const hDef = 100 - clampNeed(agent.needs.hunger);
  const eDef = 100 - clampNeed(agent.needs.energy);
  const sDef = 100 - clampNeed(agent.needs.social);
  const fDef = 100 - clampNeed(agent.needs.fun);
  const isEvening = dayMin >= 17 * 60 && dayMin < 22 * 60;
  const isMorning = dayMin >= 6 * 60 && dayMin < 10 * 60;
  const isLate = dayMin >= 21 * 60;
  const isBreakfast = dayMin >= 6 * 60 && dayMin < 9 * 60 + 30;
  const isLunch = dayMin >= 11 * 60 + 30 && dayMin < 13 * 60 + 30;
  const isDinner = dayMin >= 17 * 60 + 30 && dayMin < 20 * 60 + 30;
  const extravert = ['外向', '话痨', '豪爽', '元气', '健谈'].some((t) => traits.has(t)) ? 6 : 0;
  const introvert = ['安静', '慢热', '寡言', '内敛'].some((t) => traits.has(t)) ? -5 : 0;
  const traitFoodie = traits.has('贪吃') ? 7 : 0;
  const traitRomantic = ['浪漫', '好奇', '自由', '植物迷'].some((t) => traits.has(t)) ? 4 : 0;
  const mealBonus = (isBreakfast ? 18 : 0) + (isLunch ? 22 : 0) + (isDinner ? 20 : 0);
  const hungerFactor = agent.needs.hunger > 78 ? 0.35 : 1;

  type Candidate = { action: ActionType; venueId: string; score: number; reason: string };
  const candidates: Candidate[] = [];

  const eatVenue = chooseVenue(world, seed, agent, 'eat');
  candidates.push({
    action: 'eat',
    venueId: eatVenue,
    score: hDef * 1.28 + mealBonus * hungerFactor + traitFoodie + rng.range(0, 6) - venueLoad(world, agent, eatVenue) * 0.45 - repeatPenalty(agent, 'eat', eatVenue),
    reason: isBreakfast
      ? '早安，先吃顿像样的早餐'
      : isLunch
        ? '午饭时间，肚子已经开始点名了'
        : isDinner
          ? '忙了一天，该好好吃顿晚饭了'
          : '有点饿了，去吃点东西',
  });

  const socialVenue = chooseVenue(world, seed, agent, 'social');
  candidates.push({
    action: 'social',
    venueId: socialVenue,
    score: sDef * 1.12 + (isEvening ? 15 : 0) + (isLate ? -8 : 0) + extravert + introvert + rng.range(0, 6) - venueLoad(world, agent, socialVenue) * 0.35 - repeatPenalty(agent, 'social', socialVenue),
    reason: isEvening ? '收工了，想找个人聊聊天' : '想找街坊说说话',
  });

  const funVenue = chooseVenue(world, seed, agent, 'fun');
  candidates.push({
    action: 'leisure',
    venueId: funVenue,
    score: fDef * 1.02 + (isEvening ? 8 : 0) + traitRomantic + rng.range(0, 6) - venueLoad(world, agent, funVenue) * 0.3 - repeatPenalty(agent, 'leisure', funVenue),
    reason: `去${venues[funVenue]?.name ?? '喜欢的地方'}找点乐子`,
  });

  const restVenue = chooseVenue(world, seed, agent, 'rest');
  candidates.push({
    action: 'rest',
    venueId: restVenue,
    score: eDef * 1.04 + (dayMin >= 20 * 60 ? 3 : 0) + rng.range(0, 6) - venueLoad(world, agent, restVenue) * 0.2 - repeatPenalty(agent, 'rest', restVenue),
    reason: '腿有点酸，想找个地方歇歇脚',
  });

  const wanderVenue = chooseVenue(world, seed, agent, 'wander');
  candidates.push({
    action: 'wander',
    venueId: wanderVenue,
    score: 16 + (isEvening ? 9 : 0) + (isMorning && !isBreakfast ? 7 : 0) + (extravert > 0 ? 3 : 0) + rng.range(0, 6) - (world.weather === 'rain' ? 30 : 0) - venueLoad(world, agent, wanderVenue) * 0.3 - repeatPenalty(agent, 'wander', wanderVenue),
    reason: isMorning ? '去广场吹吹晨风，看看小镇醒了没' : '去广场转一圈，看看今天大家都在忙什么',
  });

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0]!;
  const other = candidates[1];
  // A tiny bit of human unpredictability when two options are nearly tied.
  const chosen = other && best.score - other.score < 2.5 && rng.chance(0.35) ? other : best;

  const durations: Record<ActionType, [number, number]> = {
    eat: [26, 42],
    social: [42, 75],
    leisure: [42, 82],
    rest: [30, 58],
    wander: [24, 54],
    work: [30, 90],
    sleep: [120, 420],
  };
  const [minD, maxD] = durations[chosen.action];
  let until = now + rng.int(minD, maxD);
  if (seed.workVenueId) {
    const untilWork = minutesUntilNextWorkStart(seed, now);
    if (untilWork != null) {
      const commute = travelMinutesToVenue(world, agent, seed.workVenueId);
      const leaveIn = Math.max(2, untilWork - commute - 5);
      if (leaveIn < until - now) until = now + leaveIn;
    }
  }
  return baseIntent(world, chosen.action, chosen.venueId, chosen.reason, until);
}

/**
 * Should the resident abandon its current plan and ask the planner again?
 * Called only while the resident is standing still.
 */
export function needsNewPlan(world: PlannerWorld, agent: Resident, seed: ResidentSeed): boolean {
  const now = world.now;
  const intent = agent.intent;
  if (!intent) return true;
  if (now >= intent.until) return true;
  const dayMin = minuteOfDay(now);
  const dayIdx = dayIndexOf(now);
  const sleepingNow = inSleepWindow(seed, dayMin);
  if (sleepingNow && intent.action !== 'sleep') return true;
  if (!sleepingNow && intent.action === 'sleep') return true;
  if (sleepingNow) return false;

  const festivalActive = world.festivalUntil != null && now < world.festivalUntil;
  if (festivalActive) {
    return !(intent.action === 'social' && intent.venueId === 'plaza');
  }
  if (intent.action === 'social' && intent.venueId === 'plaza' && world.festivalUntil != null && now >= world.festivalUntil && isWorkingTime(seed, now)) {
    return true;
  }

  const workingNow = isWorkingTime(seed, now);
  const preWork = isPreWorkWindow(seed, now);
  if (workingNow || preWork) {
    if (intent.action === 'work' && intent.venueId !== seed.workVenueId) return true;
    if (['social', 'leisure', 'wander', 'sleep'].includes(intent.action)) return true;
    if (workingNow && intent.action === 'work') {
      const lunchDue = dayMin >= 12 * 60 && dayMin < 13 * 60 + 30 && seed.workEnd > 12 * 60;
      const dinnerDue = dayMin >= 18 * 60 && dayMin < 19 * 60 + 30;
      if ((lunchDue || dinnerDue) && agent.lastMealDay !== dayIdx) return true;
      if (agent.needs.hunger < 24 || agent.needs.energy < 14) return true;
    }
    return false;
  }
  if (intent.action === 'work') return true;
  // If a short free-time break was planned at a time that is now work time,
  // let work take over at the next natural planning point.
  return false;
}

export function mealWindowName(dayMinute: number): string {
  if (dayMinute >= 6 * 60 && dayMinute < 9 * 60 + 30) return '早餐';
  if (dayMinute >= 11 * 60 + 30 && dayMinute < 13 * 60 + 30) return '午餐';
  if (dayMinute >= 17 * 60 + 30 && dayMinute < 20 * 60 + 30) return '晚餐';
  return '加餐';
}
