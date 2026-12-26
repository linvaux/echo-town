import type {
  ActionType,
  DialogueLine,
  Intent,
  LlmStatus,
  MapData,
  Memory,
  MemoryKind,
  Needs,
  Newspaper,
  Resident,
  ResidentStatus,
  SimStats,
  Snapshot,
  SystemMetrics,
  Tone,
  Vec2,
  VenueInfo,
  Weather,
  WorldEvent,
} from '../shared/types';
import { createMap } from './map';
import { TownGrid } from './pathfinding';
import { Rng } from './rng';
import { RESIDENT_SEEDS, SEED_BY_ID, SEED_RELATIONSHIPS, type ResidentSeed } from './residents';
import {
  ACTIVITY_EFFECTS,
  dayIndexOf,
  inSleepWindow,
  isWorkingTime,
  mealWindowName,
  minuteOfDay,
  needsNewPlan,
  nextWakeAt,
  planNextIntent,
  WALK_TILES_PER_GAME_MINUTE,
  type PlannerWorld,
} from './planner';
import {
  generateFallbackConversation,
  pickRumorLine,
  type DialogueContext,
  type DialogueResult,
} from './dialogue';
import { buildVenueSlots } from './slots';
import { generateDailyNewspaper } from './newspaper';

export const GAME_MINUTES_PER_REAL_SECOND = 5;
export const SIM_STEP_MINUTES = 0.5;
export const MAX_MEMORIES_PER_RESIDENT = 80;
export const MAX_EVENTS_IN_MEMORY = 2400;

export interface WorldOptions {
  seed?: number;
  now?: number;
  speed?: number;
  onEvent?: (event: WorldEvent) => void;
  onConversation?: (
    event: WorldEvent,
    a: Resident,
    b: Resident,
    result: DialogueResult,
    context: DialogueContext,
  ) => void;
  onEventUpdate?: (event: WorldEvent) => void;
}

export interface ActiveRumor {
  targetId: string;
  targetName: string;
  text: string;
  at: number;
}

interface SnapshotExtras {
  metrics: SystemMetrics;
  llm: LlmStatus;
  outputFps: number;
  stepsPerSecond: number;
  uptimeSeconds: number;
}

type EventInput = Omit<WorldEvent, 'id' | 'source'> & { source?: WorldEvent['source'] };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeMood(needs: Needs): number {
  return Math.round(
    Math.max(
      0,
      Math.min(100, needs.hunger * 0.33 + needs.energy * 0.27 + needs.social * 0.21 + needs.fun * 0.19),
    ),
  );
}

/**
 * EchoTown's authoritative simulation. It is deliberately framework-free so
 * the whole world can be stepped inside a unit test without a server or GUI.
 */
export class World implements PlannerWorld {
  readonly map: MapData;
  readonly grid: TownGrid;
  readonly rng: Rng;
  readonly venues: Record<string, VenueInfo>;
  readonly venueSlots: Record<string, Vec2[]>;
  readonly seed: number;

  now: number;
  speed: number;
  weather: Weather = 'clear';
  weatherUntil: number | null = null;
  festivalUntil: number | null = null;
  residents: Resident[] = [];
  events: WorldEvent[] = [];
  newspapers: Newspaper[] = [];
  recentRumors: ActiveRumor[] = [];
  conversations = 0;
  stepsTotal = 0;
  eventSeq = 0;
  memorySeq = 0;
  nextChatCheckAt: number;

  onEvent?: (event: WorldEvent) => void;
  onConversation?: WorldOptions['onConversation'];
  onEventUpdate?: (event: WorldEvent) => void;

  private accumulator = 0;

  constructor(options: WorldOptions = {}) {
    this.seed = options.seed ?? (Date.now() >>> 0);
    this.rng = new Rng(this.seed);
    this.now = options.now ?? 8 * 60;
    this.speed = options.speed ?? 1;
    this.map = createMap();
    this.grid = new TownGrid(this.map);
    this.venues = Object.fromEntries(this.map.venues.map((v) => [v.id, v]));
    this.venueSlots = buildVenueSlots(this.map, this.grid);
    this.onEvent = options.onEvent;
    this.onConversation = options.onConversation;
    this.onEventUpdate = options.onEventUpdate;
    this.nextChatCheckAt = this.now + 12;
    this.initResidents();
    this.initRelationships();
    this.pushEvent({
      at: this.now,
      type: 'system',
      title: `第 1 天 · 小镇醒来`,
      text: '露水挂在风铃花坊的檐角，面包房的灯已经亮了。回声镇开始新的一天。',
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    for (const agent of this.residents) {
      const seed = SEED_BY_ID[agent.id]!;
      this.assignIntent(agent, planNextIntent(this, agent, seed));
    }
  }

  private initResidents(): void {
    const homeCounts: Record<string, number> = {};
    for (const seed of RESIDENT_SEEDS) {
      const homeSlots = this.venueSlots[seed.homeId] ?? [];
      const nth = homeCounts[seed.homeId] ?? 0;
      homeCounts[seed.homeId] = nth + 1;
      const slot = homeSlots.length ? homeSlots[nth % homeSlots.length]! : { x: 30, y: 20 };
      const thought = this.rng.pick(seed.talk[0]?.lines ?? ['今天也要好好过日子。']);
      const needs: Needs = {
        hunger: round1(this.rng.range(58, 86)),
        energy: round1(this.rng.range(57, 88)),
        social: round1(this.rng.range(40, 76)),
        fun: round1(this.rng.range(40, 78)),
      };
      const resident: Resident = {
        id: seed.id,
        name: seed.name,
        alias: seed.alias,
        role: seed.role,
        bio: seed.bio,
        traits: [...seed.traits],
        icon: seed.icon,
        color: seed.color,
        colorDark: seed.colorDark,
        hair: seed.hair,
        skin: seed.skin,
        hat: seed.accessory,
        homeId: seed.homeId,
        workVenueId: seed.workVenueId,
        workStart: seed.workStart,
        workEnd: seed.workEnd,
        sleepStart: seed.sleepStart,
        sleepEnd: seed.sleepEnd,
        dayOff: seed.dayOff,
        x: slot.x + 0.5,
        y: slot.y + 0.5,
        facing: 'down',
        moving: false,
        atVenueId: seed.homeId,
        path: [],
        intent: null,
        needs,
        mood: computeMood(needs),
        status: { key: 'wander', label: '刚刚醒来', icon: '☀️' },
        thought,
        memories: [
          {
            id: `mem_${++this.memorySeq}`,
            at: this.now - this.rng.int(60, 220),
            kind: 'thought',
            text: thought,
            importance: 1,
          },
        ],
        relationships: {},
        visitCount: homeSlots.length ? nth : 0,
        nextChatAt: this.now + this.rng.int(15, 65),
      };
      this.residents.push(resident);
    }
  }

  private initRelationships(): void {
    const byId = new Map(this.residents.map((r) => [r.id, r]));
    for (let i = 0; i < this.residents.length; i++) {
      const a = this.residents[i]!;
      for (let j = i + 1; j < this.residents.length; j++) {
        const b = this.residents[j]!;
        const affinity = this.rng.int(4, 18);
        const familiarity = this.rng.int(6, 22);
        a.relationships[b.id] = { affinity, familiarity };
        b.relationships[a.id] = { affinity, familiarity };
      }
    }
    for (const rel of SEED_RELATIONSHIPS) {
      const a = byId.get(rel.a);
      const b = byId.get(rel.b);
      if (!a || !b) continue;
      const lastAt = this.now - this.rng.int(120, 1600);
      a.relationships[b.id] = { affinity: rel.affinity, familiarity: rel.familiarity, lastAt };
      b.relationships[a.id] = { affinity: rel.affinity, familiarity: rel.familiarity, lastAt };
    }
  }

  getActiveRumor(): ActiveRumor | undefined {
    const rumor = this.recentRumors.at(-1);
    if (!rumor) return undefined;
    return this.now - rumor.at <= 420 ? rumor : undefined;
  }

  getDialogueContext(): DialogueContext {
    const rumor = this.getActiveRumor();
    return {
      now: this.now,
      weather: this.weather,
      festival: this.festivalUntil != null && this.now < this.festivalUntil,
      rumor,
    };
  }

  /**
   * Advance the simulation using real elapsed milliseconds and the current
   * speed setting. Rendering/GUI broadcast stay outside this method.
   */
  tick(realDeltaMs: number): number {
    if (this.speed <= 0) return 0;
    const clampedMs = Math.max(0, Math.min(realDeltaMs, 250));
    this.accumulator += (clampedMs / 1000) * GAME_MINUTES_PER_REAL_SECOND * this.speed;
    let steps = 0;
    while (this.accumulator >= SIM_STEP_MINUTES) {
      this.step(SIM_STEP_MINUTES);
      this.accumulator -= SIM_STEP_MINUTES;
      steps++;
    }
    return steps;
  }

  setSpeed(speed: number): boolean {
    if (![0, 1, 2, 4, 8].includes(speed)) return false;
    this.speed = speed;
    return true;
  }

  /** Step by a fixed number of game minutes. Mostly useful for tests and warm starts. */
  advanceMinutes(minutes: number): void {
    const steps = Math.round(minutes / SIM_STEP_MINUTES);
    for (let i = 0; i < steps; i++) this.step(SIM_STEP_MINUTES);
  }

  step(dt: number): void {
    const previousDayIndex = dayIndexOf(this.now);
    this.now += dt;
    this.expireTimedEvents();

    for (const agent of this.residents) {
      if (!agent.intent) {
        const seed = SEED_BY_ID[agent.id]!;
        this.assignIntent(agent, planNextIntent(this, agent, seed));
      }
      this.advanceMovement(agent, dt);
      this.applyNeeds(agent, dt);
      if (!agent.moving) {
        const seed = SEED_BY_ID[agent.id]!;
        if (needsNewPlan(this, agent, seed)) {
          this.assignIntent(agent, planNextIntent(this, agent, seed));
        }
      }
      if (agent.mood < 28 && !agent.bubble && this.rng.chance(0.025)) {
        agent.thought = '今天好像哪里都不太顺，希望等会儿能好起来。';
      }
    }

    this.tickConversations();
    this.stepsTotal++;

    const newDayIndex = dayIndexOf(this.now);
    if (newDayIndex !== previousDayIndex) {
      this.publishDailyNewspaper(previousDayIndex + 1, newDayIndex * 1440);
    }
  }

  private expireTimedEvents(): void {
    if (this.weather === 'rain' && this.weatherUntil != null && this.now >= this.weatherUntil) {
      this.weather = 'clear';
      this.weatherUntil = null;
      this.pushEvent({
        at: this.now,
        type: 'weather',
        title: '雨停了，屋檐还在滴水',
        text: '云层裂开一道暖色的缝，广场上的人又多了起来。',
        agentIds: [],
        tone: 'cool',
        source: 'world',
      });
    }
    if (this.festivalUntil != null && this.now >= this.festivalUntil) {
      this.festivalUntil = null;
      this.pushEvent({
        at: this.now,
        type: 'festival',
        title: '星光节落幕，广场慢慢安静下来',
        text: '灯串一盏盏熄灭，有人还舍不得走，在喷泉边多坐了一会儿。',
        agentIds: [],
        tone: 'amber',
        source: 'world',
      });
    }
  }

  private applyNeeds(agent: Resident, dt: number): void {
    const action: ActionType = agent.intent?.action ?? 'wander';
    const effects = agent.moving ? ACTIVITY_EFFECTS.travel : ACTIVITY_EFFECTS[action];
    const needs = agent.needs;
    needs.hunger = clamp(needs.hunger + effects.hunger * dt, 0, 100);
    needs.energy = clamp(needs.energy + effects.energy * dt, 0, 100);
    needs.social = clamp(needs.social + effects.social * dt, 0, 100);
    needs.fun = clamp(needs.fun + effects.fun * dt, 0, 100);
    agent.mood = computeMood(needs);
  }

  private advanceMovement(agent: Resident, dt: number): void {
    if (!agent.moving || agent.path.length === 0) return;
    let remaining = WALK_TILES_PER_GAME_MINUTE * dt;
    while (remaining > 1e-9 && agent.path.length > 0) {
      const target = agent.path[0]!;
      const dx = target.x - agent.x;
      const dy = target.y - agent.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= remaining + 1e-9) {
        agent.x = target.x;
        agent.y = target.y;
        remaining -= dist;
        agent.path.shift();
      } else {
        agent.x += (dx / dist) * remaining;
        agent.y += (dy / dist) * remaining;
        if (Math.abs(dx) >= Math.abs(dy)) agent.facing = dx >= 0 ? 'right' : 'left';
        else agent.facing = dy >= 0 ? 'down' : 'up';
        remaining = 0;
      }
    }
    if (agent.path.length === 0) {
      agent.moving = false;
      agent.atVenueId = agent.intent?.venueId ?? null;
      agent.visitCount++;
    }
  }

  private assignIntent(agent: Resident, intent: Intent): void {
    const dayIdx = dayIndexOf(this.now);
    const dayMin = minuteOfDay(this.now);
    if (intent.action === 'eat' && ((dayMin >= 720 && dayMin < 810) || (dayMin >= 1080 && dayMin < 1170))) {
      agent.lastMealDay = dayIdx;
    }
    const venue = this.venues[intent.venueId] ?? this.venues.plaza!;
    let targetTile: Vec2 | null = null;
    const stayingPut =
      agent.atVenueId === venue.id &&
      !agent.moving &&
      agent.path.length === 0 &&
      this.grid.isWalkable(Math.floor(agent.x), Math.floor(agent.y));
    if (stayingPut) targetTile = { x: Math.floor(agent.x), y: Math.floor(agent.y) };
    else targetTile = this.chooseVenueSlot(agent, venue.id);
    if (!targetTile) targetTile = { x: Math.floor(agent.x), y: Math.floor(agent.y) };

    const fullIntent: Intent = {
      ...intent,
      venueId: venue.id,
      target: { x: targetTile.x + 0.5, y: targetTile.y + 0.5 },
    };
    agent.intent = fullIntent;

    if (stayingPut) {
      agent.moving = false;
      agent.path = [];
      agent.atVenueId = venue.id;
      return;
    }

    const path = this.grid.findPath({ x: agent.x, y: agent.y }, targetTile);
    if (!path) {
      console.warn(`[world] no path for ${agent.id} -> ${venue.id} at (${targetTile.x},${targetTile.y})`);
      agent.moving = false;
      agent.path = [];
      agent.atVenueId = venue.id;
      return;
    }
    if (path.length === 0) {
      agent.moving = false;
      agent.path = [];
      agent.atVenueId = venue.id;
      return;
    }
    agent.path = path.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 }));
    agent.moving = true;
    agent.atVenueId = null;
  }

  private chooseVenueSlot(agent: Resident, venueId: string): Vec2 | null {
    const slots = this.venueSlots[venueId];
    if (!slots || slots.length === 0) return null;
    const isOutdoor = this.venues[venueId]?.kind === 'outdoor';
    const candidates = slots.slice(0, isOutdoor ? Math.min(slots.length, 36) : Math.min(slots.length, 14));
    const usage = new Map<string, number>();
    for (const other of this.residents) {
      if (other.id === agent.id) continue;
      let tile: Vec2 | null = null;
      if (other.moving && other.intent?.target) tile = other.intent.target;
      else if (other.atVenueId === venueId) tile = { x: other.x, y: other.y };
      if (!tile) continue;
      const key = `${Math.floor(tile.x)},${Math.floor(tile.y)}`;
      usage.set(key, (usage.get(key) ?? 0) + 1);
    }
    let minUse = Infinity;
    for (const slot of candidates) {
      const u = usage.get(`${slot.x},${slot.y}`) ?? 0;
      if (u < minUse) minUse = u;
    }
    const free = candidates.filter((slot) => (usage.get(`${slot.x},${slot.y}`) ?? 0) === minUse);
    return this.rng.pick(free);
  }

  private tickConversations(): void {
    if (this.now < this.nextChatCheckAt) return;
    this.nextChatCheckAt = this.now + 12;
    const byVenue = new Map<string, Resident[]>();

    for (const agent of this.residents) {
      if (agent.moving || !agent.atVenueId || !agent.intent) continue;
      if (!['social', 'leisure', 'eat', 'wander'].includes(agent.intent.action)) continue;
      if (this.now < (agent.nextChatAt ?? 0)) continue;
      const venue = this.venues[agent.atVenueId];
      if (!venue) continue;
      if (this.weather === 'rain' && !venue.indoor) continue;
      const group = byVenue.get(venue.id) ?? [];
      group.push(agent);
      byVenue.set(venue.id, group);
    }

    const pairs: Array<{ a: Resident; b: Resident; venueId: string }> = [];
    for (const [venueId, group] of byVenue) {
      if (group.length < 2) continue;
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          pairs.push({ a: group[i]!, b: group[j]!, venueId });
        }
      }
    }
    if (pairs.length === 0) return;
    this.rng.shuffle(pairs);
    const used = new Set<string>();
    let started = 0;
    const maxStarts = this.speed >= 4 ? 1 : 2;
    for (const pair of pairs) {
      if (started >= maxStarts) break;
      if (used.has(pair.a.id) || used.has(pair.b.id)) continue;
      if (!this.rng.chance(0.8)) continue;
      used.add(pair.a.id);
      used.add(pair.b.id);
      this.startConversation(pair.a, pair.b, pair.venueId);
      started++;
    }
  }

  private startConversation(a: Resident, b: Resident, venueId: string): void {
    const context = this.getDialogueContext();
    const result = generateFallbackConversation(a, b, context, this.rng);
    const event = this.pushEvent({
      at: this.now,
      type: 'conversation',
      title: result.title,
      text: result.summary,
      agentIds: [a.id, b.id],
      venueId,
      tone: result.topic === 'rumor' ? 'violet' : result.topic === 'squabble' ? 'rose' : result.topic === 'rain' ? 'cool' : result.topic === 'festival' ? 'amber' : 'green',
      dialogue: result.lines,
      topicLabel: result.topicLabel,
      source: 'rules',
    });

    this.adjustRelationship(a, b, result.affinityDelta, result.familiarityDelta);
    this.conversations++;
    this.rememberConversation(a, b, result, event.id);
    this.rememberConversation(b, a, result, event.id);
    this.setBubble(a, result, this.now + this.rng.int(18, 28));
    this.setBubble(b, result, this.now + this.rng.int(18, 28));
    a.nextChatAt = this.now + this.rng.int(48, 112);
    b.nextChatAt = this.now + this.rng.int(48, 112);
    this.onConversation?.(event, a, b, result, context);
  }

  private adjustRelationship(a: Resident, b: Resident, affinityDelta: number, familiarityDelta: number): void {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const rel = (from.relationships[to.id] ??= { affinity: 0, familiarity: 0 });
      rel.affinity = clamp(rel.affinity + affinityDelta, -100, 100);
      rel.familiarity = clamp(rel.familiarity + familiarityDelta, 0, 100);
      rel.lastAt = this.now;
    }
  }

  private rememberConversation(agent: Resident, other: Resident, result: DialogueResult, eventId: string): void {
    const ownLines = result.lines.filter((l) => l.speakerId === agent.id).map((l) => l.text);
    const line = ownLines.at(-1) ?? result.lines[0]?.text ?? '';
    const importance = result.topic === 'squabble' || result.topic === 'rumor' || result.topic === 'festival' ? 2 : 1;
    this.addMemory(agent, {
      at: this.now,
      kind: 'conversation',
      text: `和${other.name}聊起${result.topicLabel}：“${line}”`,
      withId: other.id,
      eventId,
      importance,
    });
    agent.thought = line || result.summary;
  }

  private setBubble(agent: Resident, result: DialogueResult, until: number): void {
    const own = result.lines.filter((l) => l.speakerId === agent.id);
    const line = own.at(-1)?.text ?? result.summary;
    agent.bubble = { text: line, at: this.now, until };
    agent.lastSpokeAt = this.now;
  }

  addMemory(
    agent: Resident,
    input: {
      at?: number;
      kind: MemoryKind;
      text: string;
      withId?: string;
      eventId?: string;
      importance?: 1 | 2 | 3;
    },
  ): Memory {
    const memory: Memory = {
      id: `mem_${++this.memorySeq}`,
      at: input.at ?? this.now,
      kind: input.kind,
      text: input.text,
      withId: input.withId,
      eventId: input.eventId,
      importance: input.importance ?? 1,
    };
    agent.memories.push(memory);
    if (agent.memories.length > MAX_MEMORIES_PER_RESIDENT) {
      agent.memories.splice(0, agent.memories.length - MAX_MEMORIES_PER_RESIDENT);
    }
    return memory;
  }

  pushEvent(input: EventInput): WorldEvent {
    const event: WorldEvent = {
      ...input,
      id: `evt_${++this.eventSeq}`,
      source: input.source ?? 'world',
    };
    this.events.push(event);
    if (this.events.length > MAX_EVENTS_IN_MEMORY) {
      this.events.splice(0, this.events.length - MAX_EVENTS_IN_MEMORY);
    }
    this.onEvent?.(event);
    return event;
  }

  injectEvent(kind: 'rain' | 'festival' | 'rumor', options: { targetId?: string } = {}): WorldEvent | null {
    if (kind === 'rain') {
      this.weather = 'rain';
      this.weatherUntil = this.now + 180;
      const event = this.pushEvent({
        at: this.now,
        type: 'weather',
        title: '云层压低了屋檐，一场急雨落下来',
        text: '雨点敲在面包房的遮阳棚上。星环广场的人纷纷往咖啡馆、图书馆和酒馆的屋檐下躲。',
        agentIds: [],
        tone: 'cool',
        source: 'world',
      });
      for (const agent of this.residents) {
        this.addMemory(agent, {
          kind: 'event',
          text: '一场急雨突然落下，雨点把屋檐敲得像一万个小鼓手。',
          eventId: event.id,
          importance: 2,
        });
      }
      return event;
    }

    if (kind === 'festival') {
      this.festivalUntil = this.now + 180;
      const event = this.pushEvent({
        at: this.now,
        type: 'festival',
        title: '星光节亮灯了！全镇涌向星环广场',
        text: '奥托在喷泉边拉起彩旗，暖黄的灯串一盏盏亮起。全镇放下手头的事，准备过一个亮晶晶的晚上。',
        agentIds: [],
        tone: 'amber',
        source: 'world',
      });
      for (const agent of this.residents) {
        const seed = SEED_BY_ID[agent.id]!;
        if (inSleepWindow(seed, minuteOfDay(this.now))) continue;
        this.addMemory(agent, {
          kind: 'event',
          text: '星光节开始了！广场上有灯串、音乐和烤栗子的香味。',
          eventId: event.id,
          importance: 3,
        });
      }
      return event;
    }

    const target = options.targetId ? this.residents.find((r) => r.id === options.targetId) : undefined;
    if (options.targetId && !target) return null;
    const chosenTarget = target ?? this.rng.pick(this.residents);
    const text = pickRumorLine(chosenTarget.name, this.rng);
    const event = this.pushEvent({
      at: this.now,
      type: 'rumor',
      title: `一条关于${chosenTarget.name}的流言悄悄传开`,
      text,
      agentIds: [chosenTarget.id],
      tone: 'violet',
      source: 'world',
    });
    const rumor: ActiveRumor = {
      targetId: chosenTarget.id,
      targetName: chosenTarget.name,
      text,
      at: this.now,
    };
    this.recentRumors.push(rumor);
    if (this.recentRumors.length > 8) this.recentRumors.shift();

    const listeners = this.rng
      .shuffle(this.residents.filter((r) => r.id !== chosenTarget.id && !r.moving))
      .slice(0, 5);
    for (const listener of listeners) {
      const rel = (listener.relationships[chosenTarget.id] ??= { affinity: 0, familiarity: 0 });
      rel.affinity = clamp(rel.affinity - this.rng.int(1, 4), -100, 100);
      this.addMemory(listener, {
        kind: 'event',
        text: `听人说：${text}`,
        withId: chosenTarget.id,
        eventId: event.id,
        importance: 2,
      });
      listener.nextChatAt = Math.min(listener.nextChatAt ?? this.now, this.now + this.rng.int(4, 24));
    }
    return event;
  }

  private publishDailyNewspaper(day: number, at: number): void {
    const paper = generateDailyNewspaper({
      day,
      at,
      events: this.events,
      residents: this.residents,
      rng: this.rng,
    });
    this.newspapers.push(paper);
    if (this.newspapers.length > 14) this.newspapers.shift();
    this.pushEvent({
      at,
      type: 'newspaper',
      title: `《回声镇日报》第 ${day} 期已送达`,
      text: `头条：${paper.headline}`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
  }

  /**
   * Apply an LLM-written conversation to an existing fallback event.
   * Returns false when the event or generated lines are invalid.
   */
  applyLlmDialogue(eventId: string, rawLines: Array<{ speakerId: string; text: string }>): boolean {
    const event = this.events.find((e) => e.id === eventId);
    if (!event || event.type !== 'conversation' || event.agentIds.length < 2) return false;
    if (!Array.isArray(rawLines) || rawLines.length < 2) return false;
    const valid: DialogueLine[] = [];
    for (const line of rawLines) {
      if (!line || typeof line.speakerId !== 'string' || typeof line.text !== 'string') return false;
      if (!event.agentIds.includes(line.speakerId)) return false;
      const text = line.text.trim().replace(/\s+/g, ' ');
      if (text.length < 1 || text.length > 180) return false;
      valid.push({ speakerId: line.speakerId, text, source: 'llm' });
    }
    if (valid.length > 8) return false;
    event.dialogue = valid;
    event.source = 'llm';
    event.text = valid[0]!.text;

    for (const agent of this.residents) {
      const memory = [...agent.memories].reverse().find((m) => m.eventId === eventId);
      if (!memory) continue;
      const otherId = event.agentIds.find((id) => id !== agent.id);
      const other = this.residents.find((r) => r.id === otherId);
      const own = valid.filter((l) => l.speakerId === agent.id).map((l) => l.text);
      memory.text = `和${other?.name ?? '邻居'}聊起${event.topicLabel ?? '天'}：“${own.at(-1) ?? valid[0]!.text}”`;
      if (own.length > 0) agent.thought = own.at(-1)!;
    }
    this.onEventUpdate?.(event);
    return true;
  }

  private computeStatus(agent: Resident): ResidentStatus {
    const intent = agent.intent;
    const venue = agent.atVenueId ? this.venues[agent.atVenueId] : undefined;
    if (!intent) return { key: 'wander', label: '在小镇里发呆', icon: '☁️' };
    if (agent.moving) {
      return {
        key: 'moving',
        label: `正前往${this.venues[intent.venueId]?.name ?? '某个地方'}`,
        icon: '🚶',
        venueId: intent.venueId,
      };
    }
    const name = venue?.name ?? this.venues[intent.venueId]?.name ?? '小镇';
    const seed = SEED_BY_ID[agent.id];
    switch (intent.action) {
      case 'sleep':
        return { key: 'sleep', label: `在${name}熟睡`, icon: '💤', venueId: agent.atVenueId ?? undefined };
      case 'work':
        return {
          key: 'work',
          label: `在${name}${seed ? `做${seed.role}的工作` : '忙活'}`,
          icon: venue?.icon ?? '💼',
          venueId: agent.atVenueId ?? undefined,
        };
      case 'eat': {
        const label = mealWindowName(minuteOfDay(this.now));
        return { key: 'eat', label: `在${name}吃${label}`, icon: '🍽️', venueId: agent.atVenueId ?? undefined };
      }
      case 'social':
        return { key: 'social', label: `在${name}和邻居聊天`, icon: '💬', venueId: agent.atVenueId ?? undefined };
      case 'leisure':
        return { key: 'leisure', label: `在${name}享受闲暇`, icon: venue?.icon ?? '✨', venueId: agent.atVenueId ?? undefined };
      case 'rest':
        return { key: 'rest', label: `在${name}歇歇脚`, icon: '🌿', venueId: agent.atVenueId ?? undefined };
      case 'wander':
      default:
        return { key: 'wander', label: `在${name}闲逛`, icon: '👀', venueId: agent.atVenueId ?? undefined };
    }
  }

  toSnapshot(extras: SnapshotExtras): Snapshot {
    const now = this.now;
    const snapshotResidents = this.residents.map((r) => {
      const { path: _path, ...rest } = r;
      return {
        ...rest,
        x: Math.round(r.x * 1000) / 1000,
        y: Math.round(r.y * 1000) / 1000,
        path: [],
        needs: {
          hunger: round1(r.needs.hunger),
          energy: round1(r.needs.energy),
          social: round1(r.needs.social),
          fun: round1(r.needs.fun),
        },
        memories: r.memories.slice(-10).map((m) => ({ ...m })),
        relationships: Object.fromEntries(
          Object.entries(r.relationships).map(([id, rel]) => [id, { ...rel }]),
        ),
        bubble: r.bubble && r.bubble.until > now ? { ...r.bubble } : undefined,
        status: this.computeStatus(r),
        intent: r.intent ? { ...r.intent, target: r.intent.target ? { ...r.intent.target } : undefined } : null,
      };
    });

    const stats: SimStats = {
      outputFps: extras.outputFps,
      stepsPerSecond: extras.stepsPerSecond,
      conversations: this.conversations,
      totalEvents: this.eventSeq,
      population: this.residents.length,
      uptimeSeconds: extras.uptimeSeconds,
      memoryCount: this.residents.reduce((total, r) => total + r.memories.length, 0),
    };

    return {
      now: now,
      speed: this.speed,
      weather: this.weather,
      weatherUntil: this.weatherUntil,
      festivalUntil: this.festivalUntil,
      residents: snapshotResidents,
      events: this.events.slice(-70).map((e) => ({
        ...e,
        agentIds: [...e.agentIds],
        dialogue: e.dialogue ? e.dialogue.map((l) => ({ ...l })) : undefined,
      })),
      newspapers: this.newspapers.slice(-6).map((p) => ({ ...p, highlights: [...p.highlights], quote: { ...p.quote } })),
      metrics: extras.metrics,
      llm: extras.llm,
      stats,
    };
  }

  /** A compact state summary used by tests and the terminal banner. */
  debugSummary(): Record<string, unknown> {
    return {
      now: this.now,
      day: dayIndexOf(this.now) + 1,
      time: minuteOfDay(this.now),
      conversations: this.conversations,
      events: this.eventSeq,
      newspapers: this.newspapers.length,
      weather: this.weather,
      festival: this.festivalUntil,
      residents: this.residents.map((r) => ({
        id: r.id,
        place: r.atVenueId ?? 'walking',
        action: r.intent?.action,
        needs: {
          hunger: round1(r.needs.hunger),
          energy: round1(r.needs.energy),
          social: round1(r.needs.social),
          fun: round1(r.needs.fun),
        },
      })),
    };
  }
}
