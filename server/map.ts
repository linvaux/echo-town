import { TILE, type Building, type MapData, type MapProp, type TileKind, type Vec2, type VenueInfo } from '../shared/types';
import { GARDEN_TILES } from '../shared/farming';

export const MAP_WIDTH = 60;
export const MAP_HEIGHT = 36;
export const TILE_SIZE = 24;

export const FOUNTAIN: Vec2 = { x: 30, y: 19 };
export const FOUNTAIN_RADIUS = 2.15;

export const BUILDINGS: Building[] = [
  {
    id: 'library',
    name: '拾光图书馆',
    icon: '📚',
    kind: 'venue',
    x: 6,
    y: 4,
    w: 6,
    h: 4,
    doorSide: 'bottom',
    door: { x: 9, y: 8 },
    wall: '#eadfc9',
    roof: '#3f6b6c',
    accent: '#e9b869',
    description: '旧书、暖气与靠窗的长桌，林晚和雨果常在这里。',
    windowCols: 2,
  },
  {
    id: 'flower',
    name: '风铃花坊',
    icon: '🌸',
    kind: 'venue',
    x: 16,
    y: 4,
    w: 6,
    h: 4,
    doorSide: 'bottom',
    door: { x: 19, y: 8 },
    wall: '#f0e3d2',
    roof: '#a85f73',
    accent: '#79c99e',
    description: '门口永远摆着今天刚剪下的花，罗莎说每束都有名字。',
    windowCols: 2,
  },
  {
    id: 'townhall',
    name: '星环镇公所',
    icon: '🏛️',
    kind: 'venue',
    x: 25,
    y: 3,
    w: 10,
    h: 5,
    doorSide: 'bottom',
    door: { x: 30, y: 8 },
    wall: '#ead8b8',
    roof: '#874c45',
    accent: '#f0c36c',
    description: '钟楼下的小镇议事厅，奥托的骄傲，也是蒂莉的邮局。',
    windowCols: 4,
  },
  {
    id: 'clinic',
    name: '白鸽诊所',
    icon: '🩺',
    kind: 'venue',
    x: 39,
    y: 4,
    w: 6,
    h: 4,
    doorSide: 'bottom',
    door: { x: 42, y: 8 },
    wall: '#eef0e8',
    roof: '#4d7a99',
    accent: '#e998a6',
    description: '窗户一尘不染。芮恩医生相信，大多数病只需要睡一觉。',
    windowCols: 2,
  },
  {
    id: 'home_north',
    name: '北巷小屋',
    icon: '🏡',
    kind: 'home',
    x: 49,
    y: 4,
    w: 6,
    h: 4,
    doorSide: 'bottom',
    door: { x: 52, y: 8 },
    wall: '#e9dfca',
    roof: '#66558a',
    accent: '#e4bb74',
    description: '北巷尽头的小屋。窗台上总摆着书、干花和一只旧闹钟。',
    windowCols: 2,
  },
  {
    id: 'bakery',
    name: '晨露面包房',
    icon: '🥐',
    kind: 'venue',
    x: 6,
    y: 12,
    w: 6,
    h: 5,
    doorSide: 'bottom',
    door: { x: 9, y: 17 },
    wall: '#f2e3c6',
    roof: '#bf7247',
    accent: '#ffd58a',
    description: '全城最早亮灯的地方。玛拉和波比在这里把面粉变成幸福。',
    windowCols: 2,
  },
  {
    id: 'cafe',
    name: '月桂咖啡馆',
    icon: '☕',
    kind: 'venue',
    x: 15,
    y: 12,
    w: 7,
    h: 5,
    doorSide: 'bottom',
    door: { x: 18, y: 17 },
    wall: '#e8dbc4',
    roof: '#5c7a4e',
    accent: '#e8b86a',
    description: '西奥的咖啡馆，肉桂卷和慢吞吞的爵士乐一样出名。',
    windowCols: 3,
  },
  {
    id: 'tavern',
    name: '麦穗小酒馆',
    icon: '🍺',
    kind: 'venue',
    x: 38,
    y: 12,
    w: 7,
    h: 5,
    doorSide: 'bottom',
    door: { x: 41, y: 17 },
    wall: '#d9c7ad',
    roof: '#7d4a4a',
    accent: '#f0b45f',
    description: '麦洛的地盘。消息、麦酒和烤栗子都在这里流通。',
    windowCols: 3,
  },
  {
    id: 'workshop',
    name: '年轮木工坊',
    icon: '🛠️',
    kind: 'venue',
    x: 48,
    y: 12,
    w: 7,
    h: 4,
    doorSide: 'bottom',
    door: { x: 51, y: 16 },
    wall: '#dbcdb6',
    roof: '#755c45',
    accent: '#e9b869',
    description: '锯末、木香和滴答声。布兰做家具，赛布尔修钟表。',
    windowCols: 3,
  },
  {
    id: 'home_west1',
    name: '银杏小筑',
    icon: '🏡',
    kind: 'home',
    x: 5,
    y: 21,
    w: 5,
    h: 4,
    doorSide: 'bottom',
    door: { x: 7, y: 25 },
    wall: '#e9dcc6',
    roof: '#b57949',
    accent: '#e4bb74',
    description: '门前有一棵很大的银杏树。秋天时像住在一枚金币里。',
    windowCols: 2,
  },
  {
    id: 'home_west2',
    name: '青苔小屋',
    icon: '🏠',
    kind: 'home',
    x: 13,
    y: 21,
    w: 6,
    h: 4,
    doorSide: 'bottom',
    door: { x: 16, y: 25 },
    wall: '#e8e2d0',
    roof: '#527a62',
    accent: '#e4bb74',
    description: '屋顶有一小片青苔，玛拉说那是世界上最慢的闹钟。',
    windowCols: 2,
  },
  {
    id: 'home_east1',
    name: '东街小筑',
    icon: '🏠',
    kind: 'home',
    x: 38,
    y: 21,
    w: 5,
    h: 4,
    doorSide: 'bottom',
    door: { x: 40, y: 25 },
    wall: '#e9dcc6',
    roof: '#6a7096',
    accent: '#e4bb74',
    description: '东街的木屋。窗边挂着布兰做的风铃。',
    windowCols: 2,
  },
  {
    id: 'home_east2',
    name: '晚风公寓',
    icon: '🏢',
    kind: 'home',
    x: 48,
    y: 21,
    w: 7,
    h: 4,
    doorSide: 'bottom',
    door: { x: 51, y: 25 },
    wall: '#e5dac0',
    roof: '#546a85',
    accent: '#e4bb74',
    description: '镇上最安静的公寓楼。住客们总在阳台上交换晚安。',
    windowCols: 3,
  },
  {
    id: 'home_south',
    name: '南坡农舍',
    icon: '🏡',
    kind: 'home',
    x: 6,
    y: 29,
    w: 6,
    h: 4,
    doorSide: 'top',
    door: { x: 9, y: 28 },
    wall: '#e7d6b7',
    roof: '#975f44',
    accent: '#e4bb74',
    description: '南坡的农舍，门口有刚收的南瓜和一只不请自来的猫。',
    windowCols: 2,
  },
  {
    id: 'newsroom',
    name: '回声镇日报社',
    icon: '📰',
    kind: 'home',
    x: 57,
    y: 21,
    w: 3,
    h: 4,
    doorSide: 'bottom',
    door: { x: 58, y: 25 },
    wall: '#eadfc9',
    roof: '#3f5268',
    accent: '#e7bb6c',
    description: '星环镇东边的小小报社，也是新编辑的阁楼住处。楼下的油墨机每天夜里都会轻声咳嗽。',
    windowCols: 1,
  },
];

export const OUTDOOR_VENUES: VenueInfo[] = [
  {
    id: 'plaza',
    name: '星环广场',
    icon: '⛲',
    kind: 'outdoor',
    center: { x: FOUNTAIN.x, y: FOUNTAIN.y },
    description: '小镇的心脏。喷泉旁永远有人在聊天、卖艺或发呆。',
    indoor: false,
  },
  {
    id: 'park',
    name: '风栖公园',
    icon: '🌳',
    kind: 'outdoor',
    center: { x: 52, y: 32 },
    description: '池塘、长椅和总在摇曳的树。朱诺和芬恩在这里工作。',
    indoor: false,
  },
  {
    id: 'farm',
    name: '南坡农场',
    icon: '🌾',
    kind: 'outdoor',
    center: { x: 18.5, y: 32.5 },
    description: '一排排麦子、南瓜和番茄。奈尔说你听得到它们生长。',
    indoor: false,
  },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rectangle(x: number, y: number, w: number, h: number, kind: TileKind) {
  const tiles: { x: number; y: number; kind: TileKind }[] = [];
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) tiles.push({ x: xx, y: yy, kind });
  }
  return tiles;
}

export function createMap(): MapData {
  const tiles: TileKind[] = new Array(MAP_WIDTH * MAP_HEIGHT).fill(TILE.GRASS);
  const put = (x: number, y: number, kind: TileKind) => {
    if (x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT) tiles[y * MAP_WIDTH + x] = kind;
  };

  // Main road grid.
  for (const t of rectangle(3, 9, 54, 2, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(3, 18, 54, 2, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(4, 27, 53, 2, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(29, 8, 2, 28, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(3, 9, 2, 20, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(55, 9, 2, 20, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(22, 9, 2, 20, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(45, 9, 2, 20, TILE.ROAD)) put(t.x, t.y, t.kind);

  // Central plaza.
  for (const t of rectangle(25, 13, 10, 12, TILE.PLAZA)) put(t.x, t.y, t.kind);

  // A little pond in the south-east park.
  for (let y = 30; y <= 34; y++) {
    for (let x = 48; x <= 55; x++) {
      const dx = (x + 0.5 - 52) / 3.9;
      const dy = (y + 0.5 - 32.5) / 2.15;
      if (dx * dx + dy * dy <= 1) put(x, y, TILE.WATER);
    }
  }
  // Wooden jetty on the west bank of the pond.
  for (const t of rectangle(47, 31, 3, 3, TILE.DECK)) put(t.x, t.y, t.kind);

  // Rent-free farmland.
  for (const t of rectangle(13, 30, 10, 4, TILE.FARM)) put(t.x, t.y, t.kind);

  // A tiny front garden path beside the clinic and town hall.
  for (const t of rectangle(24, 11, 1, 2, TILE.ROAD)) put(t.x, t.y, t.kind);
  for (const t of rectangle(36, 11, 1, 2, TILE.ROAD)) put(t.x, t.y, t.kind);

  const extraBlocked: Vec2[] = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const dx = x + 0.5 - FOUNTAIN.x;
      const dy = y + 0.5 - FOUNTAIN.y;
      if (dx * dx + dy * dy <= FOUNTAIN_RADIUS * FOUNTAIN_RADIUS) extraBlocked.push({ x, y });
    }
  }
  const reservedGarden = new Set(GARDEN_TILES.map((tile) => `${tile.x},${tile.y}`));
  for (const tile of GARDEN_TILES) extraBlocked.push({ x: tile.x, y: tile.y });

  const venues: VenueInfo[] = [
    ...BUILDINGS.map<VenueInfo>((b) => ({
      id: b.id,
      name: b.name,
      icon: b.icon,
      kind: 'building',
      center: { x: b.x + b.w / 2, y: b.y + b.h / 2 },
      description: b.description,
      indoor: true,
    })),
    ...OUTDOOR_VENUES,
  ];

  // Decorative props. Trees are deliberately non-blocking: they give the town its
  // texture without turning the village green into a maze.
  const props: MapProp[] = [];
  const rand = mulberry32(0xec40);
  const isGrass = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT && tiles[y * MAP_WIDTH + x] === TILE.GRASS;
  const blockedByBuilding = new Set<string>();
  for (const b of BUILDINGS) {
    for (let yy = b.y; yy < b.y + b.h; yy++) {
      for (let xx = b.x; xx < b.x + b.w; xx++) blockedByBuilding.add(`${xx},${yy}`);
    }
  }
  const nearBuilding = (x: number, y: number, radius = 2) => {
    for (let yy = y - radius; yy <= y + radius; yy++) {
      for (let xx = x - radius; xx <= x + radius; xx++) {
        if (blockedByBuilding.has(`${xx},${yy}`)) return true;
      }
    }
    return false;
  };
  const treeSpots: string[] = [];
  for (let tries = 0; tries < 900 && treeSpots.length < 56; tries++) {
    const x = Math.floor(rand() * MAP_WIDTH);
    const y = Math.floor(rand() * MAP_HEIGHT);
    if (!isGrass(x, y) || nearBuilding(x, y, 2)) continue;
    if (reservedGarden.has(`${x},${y}`)) continue;
    if (x >= 47 && y >= 29) {
      // Leave the pond itself clear, but make the park leafy.
      if (tiles[y * MAP_WIDTH + x] !== TILE.GRASS) continue;
    }
    if (treeSpots.includes(`${x},${y}`)) continue;
    treeSpots.push(`${x},${y}`);
    props.push({ type: 'tree', x: x + 0.5, y: y + 0.5, variant: Math.floor(rand() * 4) });
  }
  // Bushes and flowers around the town's edges.
  for (let tries = 0; tries < 140; tries++) {
    const x = Math.floor(rand() * MAP_WIDTH);
    const y = Math.floor(rand() * MAP_HEIGHT);
    if (!isGrass(x, y) || nearBuilding(x, y, 1)) continue;
    if (reservedGarden.has(`${x},${y}`)) continue;
    const type = rand() < 0.55 ? 'bush' : 'planter';
    if (props.some((p) => p.type === type && Math.abs(p.x - (x + 0.5)) < 2 && Math.abs(p.y - (y + 0.5)) < 2)) continue;
    props.push({ type, x: x + 0.5, y: y + 0.5, variant: Math.floor(rand() * 4) });
  }
  for (const [x, y] of [
    [6.5, 10.5],
    [13, 10.5],
    [20.5, 10.5],
    [38, 10.5],
    [48.5, 10.5],
    [54, 10.5],
    [6.5, 22],
    [24, 26.5],
    [36, 26.5],
    [46.5, 28.2],
    [55, 28.2],
    [47.3, 29.6],
    [56.2, 30.2],
  ] as const) {
    props.push({ type: 'lamp', x, y, variant: Math.floor(rand() * 2) });
  }
  for (const [x, y] of [
    [27.2, 14.6],
    [32.8, 14.6],
    [27.2, 22.8],
    [32.8, 22.8],
    [46.8, 33.5],
    [55.8, 31.2],
    [47.4, 29.4],
  ] as const) {
    props.push({ type: 'bench', x, y });
  }
  for (const [x, y] of [
    [11.4, 17.3],
    [21.4, 17.3],
    [36.8, 17.3],
    [44.2, 17.3],
    [55.4, 16.2],
    [11.6, 27.8],
    [24.8, 29.4],
  ] as const) {
    props.push({ type: 'crate', x, y, variant: Math.floor(rand() * 3) });
  }

  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    tileSize: TILE_SIZE,
    tiles,
    buildings: BUILDINGS,
    props,
    venues,
    extraBlocked,
  };
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function buildBlockedSets(map: MapData): { blocked: Set<string> } {
  const blocked = new Set<string>();
  for (const b of map.buildings) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) blocked.add(tileKey(x, y));
    }
  }
  for (const p of map.extraBlocked) blocked.add(tileKey(p.x, p.y));
  return { blocked };
}
