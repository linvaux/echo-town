import type {
  ActionType,
  CropId,
  DialogueLine,
  GardenPlot,
  Intent,
  LlmStatus,
  MapData,
  Memory,
  MemoryKind,
  Needs,
  Newspaper,
  PlayerChoiceOutcome,
  PlayerState,
  PlayerTask,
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
import { CROPS, CROP_BY_ID, createInitialGarden, nextUnlockCost } from '../shared/farming';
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

/** Cozy pace for the M2 life-sim slice: 1× ≈ 16 real minutes per town day. */
export const GAME_MINUTES_PER_REAL_SECOND = 1.5;
export const SIM_STEP_MINUTES = 0.5;
export const MAX_MEMORIES_PER_RESIDENT = 80;
export const MAX_EVENTS_IN_MEMORY = 2400;

export interface WorldOptions {
  seed?: number;
  now?: number;
  speed?: number;
  save?: WorldSave;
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

export interface WorldSave {
  version: 1;
  seed: number;
  now: number;
  speed: number;
  weather: Weather;
  weatherUntil: number | null;
  festivalUntil: number | null;
  residents: Resident[];
  events: WorldEvent[];
  newspapers: Newspaper[];
  recentRumors: ActiveRumor[];
  player: PlayerState;
  conversations: number;
  stepsTotal: number;
  eventSeq: number;
  memorySeq: number;
  nextChatCheckAt: number;
  rngState: number;
}

export const PLAYER_HOME_ID = 'newsroom';
export const PLAYER_WALK_TILES_PER_SECOND = 3.15;
const PLAYER_RADIUS = 0.27;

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
  player!: PlayerState;

  onEvent?: (event: WorldEvent) => void;
  onConversation?: WorldOptions['onConversation'];
  onEventUpdate?: (event: WorldEvent) => void;

  private accumulator = 0;
  private playerInputX = 0;
  private playerInputY = 0;

  constructor(options: WorldOptions = {}) {
    const save = options.save;
    this.seed = save?.seed ?? options.seed ?? (Date.now() >>> 0);
    this.rng = new Rng(this.seed);
    this.now = save?.now ?? options.now ?? 8 * 60;
    this.speed = save?.speed ?? options.speed ?? 1;
    this.map = createMap();
    this.grid = new TownGrid(this.map);
    this.venues = Object.fromEntries(this.map.venues.map((v) => [v.id, v]));
    this.venueSlots = buildVenueSlots(this.map, this.grid);
    this.onEvent = options.onEvent;
    this.onConversation = options.onConversation;
    this.onEventUpdate = options.onEventUpdate;
    this.nextChatCheckAt = this.now + 12;

    if (save && save.version === 1 && save.player && Array.isArray(save.residents)) {
      this.restoreFromSave(save);
      return;
    }

    this.initResidents();
    this.initRelationships();
    this.initPlayer();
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

  private initPlayer(): void {
    const spot = this.playerHomeSpot();
    const relationships: PlayerState['relationships'] = {};
    for (const resident of this.residents) {
      relationships[resident.id] = { affinity: 6, familiarity: 4 };
    }
    this.player = {
      name: '小满',
      alias: 'Xiaoman',
      title: '日报新编辑',
      icon: '🪶',
      x: spot.x,
      y: spot.y,
      facing: 'down',
      moving: false,
      color: '#d8a34f',
      colorDark: '#8c5f2e',
      hair: '#3d2b24',
      skin: '#edc2a0',
      hat: 'beret',
      homeId: PLAYER_HOME_ID,
      coins: 0,
      relationships,
      talkedToday: [],
      task: this.makeDailyTask(0),
      sleepCount: 0,
      garden: createInitialGarden(),
      morningLetter: null,
    };
    this.player.garden.order = this.makeGardenOrder(0);
  }

  private makeGardenOrder(serial: number): NonNullable<PlayerState['garden']['order']> {
    const templates = [
      { residentId: 'mara', cropId: 'radish' as CropId, quantity: 2, bonus: 8 },
      { residentId: 'rosa', cropId: 'marigold' as CropId, quantity: 1, bonus: 10 },
      { residentId: 'theo', cropId: 'tomato' as CropId, quantity: 1, bonus: 12 },
      { residentId: 'otto', cropId: 'pumpkin' as CropId, quantity: 1, bonus: 16 },
      { residentId: 'juno', cropId: 'marigold' as CropId, quantity: 2, bonus: 18 },
      { residentId: 'hugo', cropId: 'radish' as CropId, quantity: 3, bonus: 12 },
    ];
    const template = templates[((serial % templates.length) + templates.length) % templates.length]!;
    const round = Math.floor(serial / templates.length);
    const resident = SEED_BY_ID[template.residentId];
    return {
      id: `garden-order-${serial}`,
      residentId: template.residentId,
      residentName: resident?.name ?? '一位镇民',
      cropId: template.cropId,
      quantity: template.quantity + round,
      bonus: template.bonus + round * 4,
      fulfilled: false,
    };
  }

  private playerHomeSpot(): Vec2 {
    // Stand one tile below the doorstep so the newcomer's nameplate never
    // collides with the "回声镇日报社" sign above the door.
    return { x: 58.5, y: 27.2 };
  }

  private makeDailyTask(serial: number): PlayerTask {
    const mode = ((serial % 3) + 3) % 3;
    if (mode === 1) {
      const seed = RESIDENT_SEEDS[(serial * 5 + 3) % RESIDENT_SEEDS.length]!;
      return {
        id: `task-${serial}`,
        kind: 'talk_to',
        title: `去和${seed.name}聊聊天`,
        description: `今天去和${seed.name}说说话，听听TA最近在忙什么。`,
        target: 1,
        progress: 0,
        targetResidentId: seed.id,
        reward: 12,
        done: false,
      };
    }
    const target = mode === 2 ? 4 : 3;
    return {
      id: `task-${serial}`,
      kind: 'talk_any',
      title: mode === 2 ? '镇上的四声回响' : '三句小镇的问候',
      description: `今天和 ${target} 位不同的居民聊聊天，听听他们最近在忙什么。`,
      target,
      progress: 0,
      reward: mode === 2 ? 20 : 15,
      done: false,
    };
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

  // -------------------------------------------------------------------------
  // Player avatar, daily errands and dialogue effects
  // -------------------------------------------------------------------------

  setPlayerInput(dx: number, dy: number): void {
    const safeX = Number.isFinite(dx) ? Math.max(-1, Math.min(1, dx)) : 0;
    const safeY = Number.isFinite(dy) ? Math.max(-1, Math.min(1, dy)) : 0;
    this.playerInputX = safeX;
    this.playerInputY = safeY;
    if (safeX === 0 && safeY === 0) this.player.moving = false;
  }

  /**
   * Real-time avatar movement (independent from the simulation speed).
   * Collision is axis-separated so the player slides along walls instead of
   * sticking to corners. Four probes approximate a small round footprint.
   */
  updatePlayer(realDeltaMs: number): void {
    const ix = this.playerInputX;
    const iy = this.playerInputY;
    if (ix === 0 && iy === 0) {
      this.player.moving = false;
      return;
    }
    const dt = Math.min(Math.max(realDeltaMs, 0), 120) / 1000;
    const len = Math.hypot(ix, iy);
    if (len < 1e-6) {
      this.player.moving = false;
      return;
    }
    const step = PLAYER_WALK_TILES_PER_SECOND * dt;
    const vx = (ix / len) * step;
    const vy = (iy / len) * step;
    let moved = false;
    if (vx !== 0 && this.canPlayerStand(this.player.x + vx, this.player.y)) {
      this.player.x += vx;
      moved = true;
    }
    if (vy !== 0 && this.canPlayerStand(this.player.x, this.player.y + vy)) {
      this.player.y += vy;
      moved = true;
    }
    if (Math.abs(ix) >= Math.abs(iy)) this.player.facing = ix >= 0 ? 'right' : 'left';
    else this.player.facing = iy >= 0 ? 'down' : 'up';
    this.player.moving = moved;
  }

  private canPlayerStand(x: number, y: number): boolean {
    const r = PLAYER_RADIUS;
    for (const [ox, oy] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ] as const) {
      if (!this.grid.isWalkable(Math.floor(x + ox), Math.floor(y + oy))) return false;
    }
    return true;
  }

  playerDistanceTo(residentId: string): number {
    const resident = this.residents.find((r) => r.id === residentId);
    if (!resident) return Infinity;
    return Math.hypot(this.player.x - resident.x, this.player.y - resident.y);
  }

  /**
   * Apply the result of a player->resident dialogue choice: relationship,
   * resident memory, world event and daily errand progress in one place.
   */
  recordPlayerInteraction(
    residentId: string,
    choice: { text: string; reply: string; topic: string; affinity: number; familiarity: number },
  ): PlayerChoiceOutcome {
    const resident = this.residents.find((r) => r.id === residentId);
    if (!resident) throw new Error('找不到这位居民');
    const affinityDelta = Math.round(Math.max(-5, Math.min(5, choice.affinity)));
    const familiarityDelta = Math.round(Math.max(0, Math.min(5, choice.familiarity)));
    const rel = (this.player.relationships[residentId] ??= { affinity: 6, familiarity: 4 });
    rel.affinity = clamp(rel.affinity + affinityDelta, -100, 100);
    rel.familiarity = clamp(rel.familiarity + familiarityDelta, 0, 100);
    rel.lastAt = this.now;

    this.addMemory(resident, {
      kind: 'conversation',
      text: `${this.player.name}来找我聊天：“${choice.text}” 我回答：“${choice.reply}”`,
      importance: choice.topic === '善意' ? 2 : 1,
    });
    resident.thought = choice.reply;
    resident.bubble = { text: choice.reply, at: this.now, until: this.now + 25 };
    resident.lastSpokeAt = this.now;

    this.pushEvent({
      at: this.now,
      type: 'player_chat',
      title: `${resident.name}和${this.player.name}聊了聊${choice.topic}`,
      text: `你：“${choice.text}” ${resident.name}：“${choice.reply}”`,
      agentIds: [residentId],
      venueId: resident.atVenueId ?? undefined,
      tone: choice.affinity >= 2 ? 'amber' : 'green',
      source: 'world',
    });

    let taskCompleted = false;
    if (this.player.task && !this.player.task.done) {
      const firstTalk = !this.player.talkedToday.includes(residentId);
      if (firstTalk) this.player.talkedToday.push(residentId);
      const task = this.player.task;
      if (task.kind === 'talk_any') task.progress = Math.min(task.target, this.player.talkedToday.length);
      else if (task.kind === 'talk_to' && task.targetResidentId === residentId) task.progress = Math.max(task.progress, 1);
      if (task.progress >= task.target) {
        task.done = true;
        taskCompleted = true;
        this.player.coins += task.reward;
        this.pushEvent({
          at: this.now,
          type: 'milestone',
          title: `今日委托完成 · ${task.title}`,
          text: `委托的报酬是 ${task.reward} 金币。${this.player.name}把今天的见闻记在了随身的小本子上。`,
          agentIds: [],
          tone: 'amber',
          source: 'world',
        });
      }
    }

    return {
      ok: true,
      residentId,
      reply: choice.reply,
      affinity: Math.round(rel.affinity * 10) / 10,
      familiarity: Math.round(rel.familiarity * 10) / 10,
      affinityDelta,
      familiarityDelta,
      coins: this.player.coins,
      taskCompleted,
      task: this.player.task ? { ...this.player.task } : null,
    };
  }

  // -------------------------------------------------------------------------
  // 小满的小院 — a small, persistent Stardew-style garden loop
  // -------------------------------------------------------------------------

  private gardenPlotOrThrow(plotId: string): GardenPlot {
    const plot = this.player.garden.plots.find((p) => p.id === plotId);
    if (!plot) throw new Error('找不到这块菜畦');
    return plot;
  }

  plantCrop(plotId: string, cropId: CropId): string {
    const crop = CROP_BY_ID[cropId];
    if (!crop) throw new Error('没有这种种子');
    const garden = this.player.garden;
    const plot = this.gardenPlotOrThrow(plotId);
    if (!plot.unlocked) throw new Error('这块菜畦还没开垦');
    if (plot.cropId) throw new Error(`这里已经种着${CROP_BY_ID[plot.cropId].name}了，先收获吧`);
    if ((garden.seeds[cropId] ?? 0) <= 0) throw new Error(`没有${crop.seedName}了，去邮购一些吧`);
    garden.seeds[cropId]--;
    plot.cropId = cropId;
    plot.stage = 0;
    plot.watered = false;
    garden.totalPlanted++;
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: `${this.player.name}种下了${crop.name}`,
      text: `${crop.name}需要 ${crop.growDays} 天。今晚记得给它浇水。`,
      agentIds: [],
      tone: 'green',
      source: 'world',
    });
    return `种下了${crop.name}。别忘了浇水。`;
  }

  /** With no plotId, waters every growing crop that is still thirsty. */
  waterGarden(plotId?: string): string {
    const garden = this.player.garden;
    if (plotId) {
      const plot = this.gardenPlotOrThrow(plotId);
      if (!plot.unlocked) throw new Error('这块菜畦还没开垦');
      if (!plot.cropId) throw new Error('这块菜畦还空着');
      const crop = CROP_BY_ID[plot.cropId];
      if (plot.stage >= crop.growDays) throw new Error(`${crop.name}已经成熟了，不用再浇水`);
      if (plot.watered) return '今天已经浇过水了，泥土还是湿的。';
      plot.watered = true;
      return '浇过水了，泥土变得湿润。';
    }
    let count = 0;
    for (const plot of garden.plots) {
      if (!plot.unlocked || !plot.cropId) continue;
      const crop = CROP_BY_ID[plot.cropId];
      if (plot.stage >= crop.growDays || plot.watered) continue;
      plot.watered = true;
      count++;
    }
    if (count === 0) return '菜畦们现在不渴。';
    return `给 ${count} 块菜畦浇了水。`;
  }

  harvestPlot(plotId: string): string {
    const garden = this.player.garden;
    const plot = this.gardenPlotOrThrow(plotId);
    if (!plot.unlocked) throw new Error('这块菜畦还没开垦');
    if (!plot.cropId) throw new Error('这块菜畦还空着');
    const crop = CROP_BY_ID[plot.cropId];
    if (plot.stage < crop.growDays) {
      throw new Error(`${crop.name}还在长，再等等吧（${plot.stage}/${crop.growDays}）`);
    }
    garden.produce[crop.id] = (garden.produce[crop.id] ?? 0) + 1;
    garden.harvestCount[crop.id] = (garden.harvestCount[crop.id] ?? 0) + 1;
    garden.totalHarvested++;
    plot.cropId = null;
    plot.stage = 0;
    plot.watered = false;
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: `${this.player.name}收获了${crop.name}`,
      text: `${crop.name}已放进收成篮。可以拿去卖金币，也可以留着当作小院的纪念。`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    return `收获了 ${crop.name}！已经放进收成篮。`;
  }

  buySeed(cropId: CropId, quantity = 1): string {
    const crop = CROP_BY_ID[cropId];
    if (!crop) throw new Error('没有这种种子');
    const qty = Math.max(1, Math.min(10, Math.floor(quantity)));
    const cost = crop.seedCost * qty;
    if (this.player.coins < cost) {
      throw new Error(`金币不够：${qty} 包${crop.seedName}需要 ${cost} 金币，你现在有 ${this.player.coins} 金币。`);
    }
    this.player.coins -= cost;
    this.player.garden.seeds[cropId] = (this.player.garden.seeds[cropId] ?? 0) + qty;
    return `买到 ${qty} 包${crop.seedName}，花了 ${cost} 金币。`;
  }

  sellProduce(cropId: CropId, all = false): string {
    const crop = CROP_BY_ID[cropId];
    if (!crop) throw new Error('没有这种收成');
    const garden = this.player.garden;
    const owned = garden.produce[cropId] ?? 0;
    const qty = all ? owned : Math.min(owned, 1);
    if (qty <= 0) throw new Error(`收成篮里还没有${crop.name}`);
    const total = crop.sellPrice * qty;
    garden.produce[cropId] -= qty;
    this.player.coins += total;
    garden.totalEarned += total;
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: `${this.player.name}卖出了 ${qty} 份${crop.name}`,
      text: `收成篮轻了一点，钱袋鼓了 ${total} 金币。`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    return `卖出了 ${qty} 份${crop.name}，获得 ${total} 金币。`;
  }

  sellAllProduce(): string {
    const garden = this.player.garden;
    let count = 0;
    let total = 0;
    for (const crop of CROPS) {
      const qty = garden.produce[crop.id] ?? 0;
      if (qty <= 0) continue;
      garden.produce[crop.id] = 0;
      this.player.coins += qty * crop.sellPrice;
      garden.totalEarned += qty * crop.sellPrice;
      count += qty;
      total += qty * crop.sellPrice;
    }
    if (count === 0) throw new Error('收成篮是空的，先去照看菜畦吧');
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: `${this.player.name}把 ${count} 份收成送到了镇上`,
      text: `小食堂和面包房分掉了这些新鲜收成，换来 ${total} 金币。`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    return `把 ${count} 份收成卖给了镇上的小食堂，获得 ${total} 金币。`;
  }

  unlockPlot(plotId: string): string {
    const garden = this.player.garden;
    const plot = this.gardenPlotOrThrow(plotId);
    if (plot.unlocked) throw new Error('这块菜畦已经开垦过了');
    const nextPlot = garden.plots.filter((item) => !item.unlocked).sort((a, b) => a.index - b.index)[0];
    if (!nextPlot || nextPlot.id !== plot.id) throw new Error('先开垦前一块菜畦吧');
    const cost = nextUnlockCost(garden);
    if (cost == null) throw new Error('小院的菜畦已经全部开垦好了');
    if (this.player.coins < cost) {
      throw new Error(`开垦这块菜畦需要 ${cost} 金币，还差 ${cost - this.player.coins} 金币。`);
    }
    this.player.coins -= cost;
    plot.unlocked = true;
    garden.unlockedCount++;
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: '小院扩建 · 新菜畦开垦好了',
      text: `第 ${garden.unlockedCount} 块菜畦翻开了新土。${nextUnlockCost(garden) != null ? `下一块需要 ${nextUnlockCost(garden)} 金币。` : '六块菜畦都归小满啦。'}`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    return `新菜畦开垦好了（${garden.unlockedCount}/${garden.plots.length}）。`;
  }

  fulfillGardenOrder(): string {
    const garden = this.player.garden;
    const order = garden.order;
    if (!order) throw new Error('现在没有小院订单，睡一觉等镇民来敲门吧');
    if (order.fulfilled) throw new Error('这份订单已经交付了，明早会有新的订单');
    const crop = CROP_BY_ID[order.cropId];
    const have = garden.produce[order.cropId] ?? 0;
    if (have < order.quantity) {
      throw new Error(`还差 ${order.quantity - have} 份${crop.name}。先去菜畦里收获吧。`);
    }
    garden.produce[order.cropId] = have - order.quantity;
    const coinReward = crop.sellPrice * order.quantity + order.bonus;
    this.player.coins += coinReward;
    garden.totalEarned += coinReward;
    garden.ordersCompleted++;
    order.fulfilled = true;
    const resident = this.residents.find((r) => r.id === order.residentId);
    if (resident) {
      const rel = (this.player.relationships[resident.id] ??= { affinity: 6, familiarity: 4 });
      rel.affinity = clamp(rel.affinity + 4, -100, 100);
      rel.familiarity = clamp(rel.familiarity + 2, 0, 100);
      rel.lastAt = this.now;
      this.addMemory(resident, {
        kind: 'conversation',
        text: `${this.player.name}送来了 ${order.quantity} 份自己种的${crop.name}，说是小院今天的收成。`,
        importance: 2,
      });
      resident.thought = `${this.player.name}种的${crop.name}，比镇上买来的多了一点阳光的味道。`;
    }
    this.pushEvent({
      at: this.now,
      type: 'garden',
      title: `${order.residentName}收到了小满的${crop.name}`,
      text: `${order.quantity} 份带着晨露的${crop.name}换来 ${coinReward} 金币与一份好感。明早会有一张新的小院订单。`,
      agentIds: resident ? [resident.id] : [],
      tone: 'amber',
      source: 'world',
    });
    return `交付了 ${order.quantity} 份${crop.name}，获得 ${coinReward} 金币；${order.residentName}的好感 +4。`;
  }

  /**
   * Put the day to bed: advance the autonomous town to the next 07:00,
   * deliver a fresh daily errand and wake at the newsroom doorstep.
   */
  sleepToNextMorning(): { day: number; now: number; task: PlayerTask } {
    this.playerInputX = 0;
    this.playerInputY = 0;
    const rainAtBedtime = this.weather === 'rain';
    const base = Math.floor(this.now / 1440) * 1440;
    let nextMorning = base + 7 * 60;
    if (nextMorning <= this.now) nextMorning += 1440;
    const diff = nextMorning - this.now;
    if (diff > 0) this.advanceMinutes(diff);
    this.now = nextMorning;
    this.speed = 1;
    this.accumulator = 0;
    const spot = this.playerHomeSpot();
    this.player.x = spot.x;
    this.player.y = spot.y;
    this.player.facing = 'down';
    this.player.moving = false;
    this.player.sleepCount++;
    this.player.talkedToday = [];
    this.player.task = this.makeDailyTask(this.player.sleepCount);
    if (!this.player.garden.order || this.player.garden.order.fulfilled) {
      this.player.garden.order = this.makeGardenOrder(this.player.garden.ordersCompleted);
    }
    // Crops only grow through a watered night. A rainy bedtime waters the
    // whole garden for free, so a wet evening is a small gift.
    const garden = this.player.garden;
    let grew = 0;
    let ready = 0;
    for (const plot of garden.plots) {
      if (!plot.unlocked || !plot.cropId) {
        plot.watered = false;
        continue;
      }
      const crop = CROP_BY_ID[plot.cropId];
      if (plot.watered || rainAtBedtime) {
        const before = plot.stage;
        plot.stage = Math.min(crop.growDays, plot.stage + 1);
        if (plot.stage > before) grew++;
      }
      plot.watered = false;
      if (plot.stage >= crop.growDays) ready++;
    }
    const day = dayIndexOf(this.now) + 1;
    this.pushEvent({
      at: this.now,
      type: 'system',
      title: `第 ${day} 天 · 早上好，${this.player.name}`,
      text: `晨光落在日报社的窗台上。${this.player.task.description}`,
      agentIds: [],
      tone: 'amber',
      source: 'world',
    });
    if (grew > 0 || ready > 0) {
      this.pushEvent({
        at: this.now,
        type: 'garden',
        title: ready > 0 ? `小院晨光 · ${ready} 块菜畦熟了` : '小院晨光 · 菜苗悄悄长高了',
        text:
          (rainAtBedtime ? '夜里下过雨，菜畦喝了个饱。' : '昨晚浇过水的菜畦，今早都精神了一点。') +
          (ready > 0 ? ' 成熟的收成在等你。' : ''),
        agentIds: [],
        tone: 'green',
        source: 'world',
      });
    }
    return { day, now: this.now, task: { ...this.player.task } };
  }

  // -------------------------------------------------------------------------
  // Save / restore (versioned JSON snapshot used by the server's autosave)
  // -------------------------------------------------------------------------

  toSave(): WorldSave {
    const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
    return {
      version: 1,
      seed: this.seed,
      now: this.now,
      speed: this.speed,
      weather: this.weather,
      weatherUntil: this.weatherUntil,
      festivalUntil: this.festivalUntil,
      residents: clone(this.residents),
      events: clone(this.events),
      newspapers: clone(this.newspapers),
      recentRumors: clone(this.recentRumors),
      player: clone(this.player),
      conversations: this.conversations,
      stepsTotal: this.stepsTotal,
      eventSeq: this.eventSeq,
      memorySeq: this.memorySeq,
      nextChatCheckAt: this.nextChatCheckAt,
      rngState: this.rng.getState(),
    };
  }

  private restoreFromSave(save: WorldSave): void {
    const data = JSON.parse(JSON.stringify(save)) as WorldSave;
    this.now = data.now;
    this.speed = [0, 1, 2, 4, 8, 32].includes(data.speed) ? data.speed : 1;
    this.weather = data.weather ?? 'clear';
    this.weatherUntil = data.weatherUntil ?? null;
    this.festivalUntil = data.festivalUntil ?? null;
    this.residents = data.residents;
    this.events = data.events ?? [];
    this.newspapers = data.newspapers ?? [];
    this.recentRumors = data.recentRumors ?? [];
    this.player = data.player;
    this.player.moving = false;
    this.player.relationships ??= {};
    this.player.talkedToday ??= [];
    this.player.sleepCount ??= 0;
    this.player.coins ??= 0;
    if (!this.player.garden) this.player.garden = createInitialGarden();
    this.player.garden.ordersCompleted ??= 0;
    if (!this.player.garden.order) this.player.garden.order = this.makeGardenOrder(this.player.garden.ordersCompleted);
    this.player.morningLetter ??= null;
    this.conversations = data.conversations ?? 0;
    this.stepsTotal = data.stepsTotal ?? 0;
    this.eventSeq = data.eventSeq ?? 0;
    this.memorySeq = data.memorySeq ?? 0;
    this.nextChatCheckAt = data.nextChatCheckAt ?? this.now + 12;
    this.accumulator = 0;
    this.playerInputX = 0;
    this.playerInputY = 0;
    this.rng.setState(data.rngState);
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
    if (![0, 1, 2, 4, 8, 32].includes(speed)) return false;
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
    const snapshotPlayer: PlayerState = {
      ...this.player,
      x: Math.round(this.player.x * 1000) / 1000,
      y: Math.round(this.player.y * 1000) / 1000,
      relationships: Object.fromEntries(
        Object.entries(this.player.relationships).map(([id, rel]) => [id, { ...rel }]),
      ),
      talkedToday: [...this.player.talkedToday],
      task: this.player.task ? { ...this.player.task } : null,
      garden: {
        ...this.player.garden,
        plots: this.player.garden.plots.map((plot) => ({ ...plot })),
        seeds: { ...this.player.garden.seeds },
        produce: { ...this.player.garden.produce },
        harvestCount: { ...this.player.garden.harvestCount },
      },
    };

    return {
      now: now,
      speed: this.speed,
      weather: this.weather,
      weatherUntil: this.weatherUntil,
      festivalUntil: this.festivalUntil,
      player: snapshotPlayer,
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
