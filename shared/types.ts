export const TILE = {
  GRASS: 0,
  ROAD: 1,
  PLAZA: 2,
  WATER: 3,
  FARM: 4,
  DECK: 5,
} as const;

export type TileKind = (typeof TILE)[keyof typeof TILE];
export type ActionType = 'sleep' | 'work' | 'eat' | 'social' | 'leisure' | 'rest' | 'wander';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type Weather = 'clear' | 'rain';
export type ChatTopic =
  | 'food'
  | 'coffee'
  | 'work'
  | 'books'
  | 'garden'
  | 'music'
  | 'town'
  | 'dreams'
  | 'people'
  | 'weather'
  | 'night'
  | 'fishing'
  | 'time'
  | 'memory';
export type MemoryKind = 'conversation' | 'event' | 'observation' | 'reflection' | 'work' | 'thought';
export type EventType =
  | 'system'
  | 'conversation'
  | 'player_chat'
  | 'garden'
  | 'weather'
  | 'festival'
  | 'rumor'
  | 'milestone'
  | 'newspaper'
  | 'thought';
export type Tone = 'amber' | 'cool' | 'green' | 'rose' | 'violet' | 'muted';
export type EventSource = 'rules' | 'llm' | 'world';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Needs {
  /** 0 = starving, 100 = comfortably full */
  hunger: number;
  /** 0 = exhausted, 100 = wide awake */
  energy: number;
  /** 0 = lonely, 100 = socially satisfied */
  social: number;
  /** 0 = bored, 100 = delighted */
  fun: number;
}

export interface Memory {
  id: string;
  at: number;
  kind: MemoryKind;
  text: string;
  withId?: string;
  eventId?: string;
  importance: 1 | 2 | 3;
}

export interface Relationship {
  affinity: number;
  familiarity: number;
  lastAt?: number;
}

export interface Intent {
  action: ActionType;
  venueId: string;
  reason: string;
  startedAt: number;
  until: number;
  target?: Vec2;
}

export interface ResidentStatus {
  key: ActionType | 'moving';
  label: string;
  icon: string;
  venueId?: string;
}

export interface SpeechBubble {
  text: string;
  at: number;
  until: number;
}

export interface Resident {
  id: string;
  name: string;
  alias: string;
  role: string;
  bio: string;
  traits: string[];
  icon: string;
  color: string;
  colorDark: string;
  hair: string;
  skin: string;
  hat?: string;
  homeId: string;
  workVenueId: string | null;
  workStart: number;
  workEnd: number;
  sleepStart: number;
  sleepEnd: number;
  dayOff: number;
  x: number;
  y: number;
  facing: Direction;
  moving: boolean;
  atVenueId: string | null;
  path: Vec2[];
  intent: Intent | null;
  needs: Needs;
  mood: number;
  status: ResidentStatus;
  thought: string;
  memories: Memory[];
  relationships: Record<string, Relationship>;
  bubble?: SpeechBubble;
  lastSpokeAt?: number;
  lastMealDay?: number;
  nextChatAt?: number;
  visitCount: number;
}

export interface PlayerTask {
  id: string;
  kind: 'talk_any' | 'talk_to';
  title: string;
  description: string;
  target: number;
  progress: number;
  targetResidentId?: string;
  reward: number;
  done: boolean;
}

export type CropId = 'radish' | 'marigold' | 'tomato' | 'pumpkin';

export interface GardenPlot {
  id: string;
  index: number;
  x: number;
  y: number;
  unlocked: boolean;
  cropId: CropId | null;
  /** 0 = freshly planted, growDays = ready to harvest. */
  stage: number;
  watered: boolean;
}

export interface PlayerGarden {
  plots: GardenPlot[];
  seeds: Record<CropId, number>;
  produce: Record<CropId, number>;
  harvestCount: Record<CropId, number>;
  totalHarvested: number;
  totalEarned: number;
  totalPlanted: number;
  unlockedCount: number;
  order: GardenOrder | null;
  ordersCompleted: number;
}

export interface GardenOrder {
  id: string;
  residentId: string;
  residentName: string;
  cropId: CropId;
  quantity: number;
  bonus: number;
  fulfilled: boolean;
}

/** The human-controlled newcomer. All positions use the same tile space as residents. */
export interface PlayerState {
  name: string;
  alias: string;
  title: string;
  icon: string;
  x: number;
  y: number;
  facing: Direction;
  moving: boolean;
  color: string;
  colorDark: string;
  hair: string;
  skin: string;
  hat?: string;
  homeId: string;
  coins: number;
  relationships: Record<string, Relationship>;
  talkedToday: string[];
  task: PlayerTask | null;
  sleepCount: number;
  garden: PlayerGarden;
  morningLetter: MorningLetter | null;
}

export interface PlayerDialogueChoice {
  id: string;
  text: string;
  reply: string;
  topic: string;
  affinity: number;
  familiarity: number;
}

export interface PlayerDialogueSession {
  id: string;
  residentId: string;
  greeting: string;
  choices: PlayerDialogueChoice[];
  source: 'rules' | 'llm';
}

export interface PlayerChoiceOutcome {
  ok: boolean;
  residentId: string;
  reply: string;
  affinity: number;
  familiarity: number;
  affinityDelta: number;
  familiarityDelta: number;
  coins: number;
  taskCompleted: boolean;
  task: PlayerTask | null;
  source?: 'llm' | 'rules';
}

export interface DialogueMessage {
  speaker: 'player' | 'npc';
  text: string;
}

export interface PlayerDialogueReplyResult {
  ok: boolean;
  outcome: PlayerChoiceOutcome;
  transcript: DialogueMessage[];
}

export interface MorningLetter {
  day: number;
  senderId: string;
  senderName: string;
  text: string;
  source: 'llm' | 'rules';
}

export interface Building {
  id: string;
  name: string;
  icon: string;
  kind: 'venue' | 'home';
  x: number;
  y: number;
  w: number;
  h: number;
  door: Vec2;
  doorSide: 'top' | 'bottom';
  wall: string;
  roof: string;
  accent: string;
  description: string;
  windowCols: number;
}

export type PropType = 'tree' | 'lamp' | 'bench' | 'bush' | 'planter' | 'crate';

export interface MapProp {
  type: PropType;
  x: number;
  y: number;
  variant?: number;
}

export interface VenueInfo {
  id: string;
  name: string;
  icon: string;
  kind: 'building' | 'outdoor';
  center: Vec2;
  description: string;
  indoor: boolean;
}

export interface MapData {
  width: number;
  height: number;
  tileSize: number;
  tiles: TileKind[];
  buildings: Building[];
  props: MapProp[];
  venues: VenueInfo[];
  /** Tile coordinates blocked in addition to building footprints and water. */
  extraBlocked: Vec2[];
}

export interface DialogueLine {
  speakerId: string;
  text: string;
  source?: 'rules' | 'llm';
}

export interface WorldEvent {
  id: string;
  at: number;
  type: EventType;
  title: string;
  text: string;
  agentIds: string[];
  venueId?: string;
  tone: Tone;
  dialogue?: DialogueLine[];
  source: EventSource;
  topicLabel?: string;
}

export interface Newspaper {
  id: string;
  day: number;
  at: number;
  title: string;
  edition: string;
  headline: string;
  summary: string;
  highlights: string[];
  quote: { text: string; author: string };
  source: 'rules' | 'llm';
}

export interface LlmStatus {
  configured: boolean;
  ready: boolean;
  state: 'disabled' | 'checking' | 'ready' | 'error';
  baseUrl: string;
  model: string;
  lastError?: string;
  completed: number;
  failed: number;
  queued: number;
  active: number;
  lastLatencyMs?: number;
  lastCompletedAt?: number;
}

export interface SystemMetrics {
  cpuPercent: number;
  processCpuPercent: number;
  ramUsedGB: number;
  ramTotalGB: number;
  processRamMB: number;
  gpuUtil: number | null;
  vramUsedMB: number | null;
  vramTotalMB: number | null;
  gpuTempC: number | null;
  gpuPowerW: number | null;
  sampledAt: number;
}

export interface SimStats {
  outputFps: number;
  stepsPerSecond: number;
  conversations: number;
  totalEvents: number;
  population: number;
  uptimeSeconds: number;
  memoryCount: number;
}

export interface Snapshot {
  now: number;
  speed: number;
  weather: Weather;
  weatherUntil: number | null;
  festivalUntil: number | null;
  player: PlayerState;
  residents: Resident[];
  events: WorldEvent[];
  newspapers: Newspaper[];
  metrics: SystemMetrics;
  llm: LlmStatus;
  stats: SimStats;
}

export interface Bootstrap {
  map: MapData;
  snapshot: Snapshot;
  version: string;
  startedAt: number;
}

export interface WsMessage {
  type: 'snapshot';
  snapshot: Snapshot;
}

export const SPEED_OPTIONS = [0, 1, 2, 4, 8, 32] as const;

export const ACTION_LABELS: Record<ActionType, string> = {
  sleep: '睡觉',
  work: '工作',
  eat: '吃饭',
  social: '社交',
  leisure: '休闲',
  rest: '休息',
  wander: '闲逛',
};

export const TONE_COLORS: Record<Tone, string> = {
  amber: '#f0b45f',
  cool: '#74b9e8',
  green: '#79c99e',
  rose: '#e998a6',
  violet: '#b4a2f0',
  muted: '#94a3ad',
};
