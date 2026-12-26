import type { CropId, GardenPlot, PlayerGarden } from './types';

export interface CropInfo {
  id: CropId;
  name: string;
  seedName: string;
  icon: string;
  description: string;
  growDays: number;
  seedCost: number;
  sellPrice: number;
  color: string;
  accent: string;
}

/** Four crops with different time/coin trade-offs. Profit/day rises with patience. */
export const CROPS: CropInfo[] = [
  {
    id: 'radish',
    name: '晨露萝卜',
    seedName: '萝卜种子',
    icon: '🥕',
    description: '一天就能收的小萝卜，叶子比根还精神。适合第一次把小院种满。',
    growDays: 1,
    seedCost: 4,
    sellPrice: 9,
    color: '#f3c6bc',
    accent: '#6aa45d',
  },
  {
    id: 'marigold',
    name: '金盏花',
    seedName: '金盏花种子',
    icon: '🌼',
    description: '两天开花，金灿灿的，像把小太阳别在窗口。',
    growDays: 2,
    seedCost: 8,
    sellPrice: 22,
    color: '#f6bd52',
    accent: '#d58929',
  },
  {
    id: 'tomato',
    name: '蜜光番茄',
    seedName: '番茄种子',
    icon: '🍅',
    description: '三天成熟的蜜光番茄，可以当水果吃，也可以厚着脸皮送人。',
    growDays: 3,
    seedCost: 12,
    sellPrice: 34,
    color: '#e86b52',
    accent: '#6a9d55',
  },
  {
    id: 'pumpkin',
    name: '满月南瓜',
    seedName: '南瓜种子',
    icon: '🎃',
    description: '四天才能抱动的满月南瓜。等它熟了，连奥托镇长都会来参观。',
    growDays: 4,
    seedCost: 18,
    sellPrice: 58,
    color: '#e99240',
    accent: '#7c9c4e',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((crop) => [crop.id, crop])) as Record<CropId, CropInfo>;

export const INITIAL_UNLOCKED_PLOTS = 4;
export const GARDEN_UNLOCK_COSTS = [25, 60] as const;

/** A sunny 3×2 patch by the park pond, four steps from the newsroom doorstep. */
export const GARDEN_LAYOUT: Array<Pick<GardenPlot, 'id' | 'index' | 'x' | 'y' | 'unlocked'>> = [
  { id: 'plot-1', index: 0, x: 53, y: 29, unlocked: true },
  { id: 'plot-2', index: 1, x: 54, y: 29, unlocked: true },
  { id: 'plot-3', index: 2, x: 55, y: 29, unlocked: false },
  { id: 'plot-4', index: 3, x: 53, y: 30, unlocked: true },
  { id: 'plot-5', index: 4, x: 54, y: 30, unlocked: true },
  { id: 'plot-6', index: 5, x: 55, y: 30, unlocked: false },
];

export const GARDEN_TILES = GARDEN_LAYOUT.map((plot) => ({ x: plot.x, y: plot.y }));

export function zeroCrops(): Record<CropId, number> {
  return { radish: 0, marigold: 0, tomato: 0, pumpkin: 0 };
}

export function createInitialGarden(): PlayerGarden {
  return {
    plots: GARDEN_LAYOUT.map((plot) => ({
      ...plot,
      cropId: null,
      stage: 0,
      watered: false,
    })),
    seeds: { radish: 3, marigold: 1, tomato: 0, pumpkin: 0 },
    produce: zeroCrops(),
    harvestCount: zeroCrops(),
    totalHarvested: 0,
    totalEarned: 0,
    totalPlanted: 0,
    unlockedCount: INITIAL_UNLOCKED_PLOTS,
    order: null,
    ordersCompleted: 0,
  };
}

export function nextUnlockCost(garden: PlayerGarden): number | null {
  const nextIndex = garden.unlockedCount - INITIAL_UNLOCKED_PLOTS;
  return GARDEN_UNLOCK_COSTS[nextIndex] ?? null;
}
