import { describe, expect, it } from 'vitest';
import { CROPS, CROP_BY_ID, createInitialGarden, nextUnlockCost } from '../shared/farming';
import { World } from '../server/world';

describe('小满的小院', () => {
  it('starts with four open beds, six plot tiles and a small starter seed bag', () => {
    const world = new World({ seed: 42 });
    const garden = world.player.garden;
    expect(garden.plots).toHaveLength(6);
    expect(garden.plots.filter((p) => p.unlocked)).toHaveLength(4);
    expect(garden.unlockedCount).toBe(4);
    expect(garden.plots.filter((p) => p.unlocked).map((p) => p.id)).toEqual(['plot-1', 'plot-2', 'plot-4', 'plot-5']);
    expect(garden.seeds).toEqual({ radish: 3, marigold: 1, tomato: 0, pumpkin: 0 });
    expect(garden.totalPlanted).toBe(0);
    expect(garden.totalHarvested).toBe(0);
    expect(nextUnlockCost(garden)).toBe(25);
    expect(CROPS.map((crop) => crop.id)).toEqual(['radish', 'marigold', 'tomato', 'pumpkin']);
    expect(CROP_BY_ID.radish.growDays).toBe(1);
    expect(CROP_BY_ID.pumpkin.growDays).toBe(4);
    // The garden tiles are really in the world: residents and player cannot walk through crops.
    expect(world.grid.isWalkable(53, 29)).toBe(false);
    expect(world.grid.isWalkable(58, 26)).toBe(true);
    const snapshot = world.toSnapshot({
      metrics: {
        cpuPercent: 0,
        processCpuPercent: 0,
        ramUsedGB: 0,
        ramTotalGB: 0,
        processRamMB: 0,
        gpuUtil: null,
        vramUsedMB: null,
        vramTotalMB: null,
        gpuTempC: null,
        gpuPowerW: null,
        sampledAt: Date.now(),
      },
      llm: { configured: false, ready: false, state: 'disabled', baseUrl: '', model: '', completed: 0, failed: 0, queued: 0, active: 0 },
      outputFps: 60,
      stepsPerSecond: 0,
      uptimeSeconds: 1,
    });
    expect(snapshot.player.garden.plots).toHaveLength(6);
    snapshot.player.garden.plots[0]!.stage = 99;
    expect(world.player.garden.plots[0]!.stage).toBe(0);
  });

  it('plants, waters, grows overnight, harvests and sells for a profit', () => {
    const world = new World({ seed: 42, now: 10 * 60 });
    expect(world.plantCrop('plot-1', 'radish')).toContain('晨露萝卜');
    expect(world.plantCrop('plot-4', 'radish')).toContain('晨露萝卜');
    expect(world.plantCrop('plot-5', 'radish')).toContain('晨露萝卜');
    expect(world.plantCrop('plot-2', 'marigold')).toContain('金盏花');
    expect(world.player.garden.seeds.radish).toBe(0);
    expect(world.player.garden.seeds.marigold).toBe(0);
    expect(world.player.garden.totalPlanted).toBe(4);
    expect(() => world.plantCrop('plot-1', 'radish')).toThrow('已经种着');
    expect(() => world.plantCrop('plot-3', 'radish')).toThrow('还没开垦');
    expect(() => world.plantCrop('plot-1', 'tomato')).toThrow();
    expect(() => world.harvestPlot('plot-1')).toThrow('还在长');

    expect(world.waterGarden()).toContain('4 块菜畦');
    expect(world.player.garden.plots.filter((p) => p.watered)).toHaveLength(4);
    expect(world.waterGarden('plot-1')).toContain('已经浇过');
    expect(world.waterGarden()).toContain('不渴');

    world.sleepToNextMorning();
    const afterFirstNight = world.player.garden;
    expect(afterFirstNight.plots.find((p) => p.id === 'plot-1')!.stage).toBe(1);
    expect(afterFirstNight.plots.find((p) => p.id === 'plot-2')!.stage).toBe(1);
    expect(afterFirstNight.plots.find((p) => p.id === 'plot-2')!.watered).toBe(false);
    expect(afterFirstNight.plots.every((p) => !p.watered)).toBe(true);
    expect(world.events.some((e) => e.type === 'garden' && e.title.includes('3 块菜畦熟了'))).toBe(true);

    expect(world.harvestPlot('plot-1')).toContain('收获了');
    expect(() => world.harvestPlot('plot-1')).toThrow('还空着');
    expect(world.harvestPlot('plot-4')).toContain('收获了');
    expect(world.harvestPlot('plot-5')).toContain('收获了');
    expect(() => world.harvestPlot('plot-2')).toThrow('还在长');
    expect(world.player.garden.produce.radish).toBe(3);

    expect(world.sellProduce('radish')).toContain('获得 9 金币');
    expect(world.player.coins).toBe(9);
    expect(world.sellProduce('radish', true)).toContain('获得 18 金币');
    expect(world.player.coins).toBe(27);
    expect(() => world.sellProduce('radish')).toThrow('还没有');
    expect(world.player.garden.totalEarned).toBe(27);
    expect(world.player.garden.totalHarvested).toBe(3);

    // Buy a seed with the radish money; the closed loop is profitable.
    expect(world.buySeed('radish')).toContain('萝卜种子');
    expect(world.player.coins).toBe(23);
    expect(world.player.garden.seeds.radish).toBe(1);
    expect(() => new World({ seed: 42 }).buySeed('pumpkin')).toThrow('金币不够');

    // Marigold becomes harvestable on the second watered night.
    expect(world.waterGarden('plot-2')).toContain('浇过水');
    world.sleepToNextMorning();
    expect(world.player.garden.plots.find((p) => p.id === 'plot-2')!.stage).toBe(2);
    expect(world.harvestPlot('plot-2')).toContain('金盏花');
    expect(world.player.garden.produce.marigold).toBe(1);
    expect(world.player.garden.harvestCount.marigold).toBe(1);
    expect(world.sellProduce('marigold', true)).toContain('获得 22 金币');
    expect(world.player.coins).toBe(45);
    expect(world.player.garden.totalEarned).toBe(49);
    expect(world.events.some((e) => e.type === 'garden' && e.title.includes('卖出了'))).toBe(true);
  });

  it('only grows on a watered night and a rainy bedtime waters every crop for free', () => {
    const dry = new World({ seed: 7, now: 11 * 60 });
    dry.plantCrop('plot-1', 'radish');
    dry.sleepToNextMorning();
    expect(dry.player.garden.plots.find((p) => p.id === 'plot-1')!.stage).toBe(0);
    dry.waterGarden('plot-1');
    dry.sleepToNextMorning();
    expect(dry.player.garden.plots.find((p) => p.id === 'plot-1')!.stage).toBe(1);

    const rainy = new World({ seed: 7, now: 11 * 60 });
    rainy.player.coins = 100;
    rainy.buySeed('pumpkin');
    rainy.plantCrop('plot-1', 'marigold');
    rainy.plantCrop('plot-4', 'pumpkin');
    rainy.injectEvent('rain');
    rainy.sleepToNextMorning();
    expect(rainy.player.garden.plots.find((p) => p.id === 'plot-1')!.stage).toBe(1);
    expect(rainy.player.garden.plots.find((p) => p.id === 'plot-4')!.stage).toBe(1);
    expect(rainy.events.some((e) => e.type === 'garden' && e.text.includes('夜里下过雨'))).toBe(true);
  });

  it('unlocks the two wild beds in order and spends coins', () => {
    const world = new World({ seed: 42 });
    world.player.coins = 100;
    expect(() => world.unlockPlot('plot-6')).toThrow('先开垦前一块');
    expect(() => world.unlockPlot('plot-1')).toThrow('已经开垦');
    expect(world.unlockPlot('plot-3')).toContain('5/6');
    expect(world.player.coins).toBe(75);
    expect(world.player.garden.plots.find((p) => p.id === 'plot-3')!.unlocked).toBe(true);
    expect(nextUnlockCost(world.player.garden)).toBe(60);
    expect(world.unlockPlot('plot-6')).toContain('6/6');
    expect(world.player.coins).toBe(15);
    expect(nextUnlockCost(world.player.garden)).toBeNull();
    expect(() => world.unlockPlot('plot-6')).toThrow('已经开垦');
    expect(world.events.some((e) => e.title.includes('小院扩建'))).toBe(true);
  });

  it('round-trips crops, seeds, harvests and coins through the save file', () => {
    const original = new World({ seed: 123, now: 10 * 60 });
    original.player.coins = 100;
    original.buySeed('tomato');
    original.plantCrop('plot-1', 'tomato');
    original.waterGarden('plot-1');
    original.advanceMinutes(30);
    original.sleepToNextMorning();
    original.waterGarden('plot-1');
    original.sleepToNextMorning();
    const restored = new World({ save: JSON.parse(JSON.stringify(original.toSave())) });
    expect(restored.player.garden).toEqual(original.player.garden);
    expect(restored.player.coins).toBe(original.player.coins);
    restored.waterGarden('plot-1');
    original.waterGarden('plot-1');
    restored.sleepToNextMorning();
    original.sleepToNextMorning();
    expect(restored.player.garden.plots.find((p) => p.id === 'plot-1')!.stage).toBe(3);
    expect(() => restored.harvestPlot('plot-1')).not.toThrow();
    expect(restored.player.garden.totalHarvested).toBe(1);
    expect(restored.player.garden.produce.tomato).toBe(1);
  });

  it('delivers a neighbour’s garden order for bonus coins, affection and a new order tomorrow', () => {
    const world = new World({ seed: 42, now: 10 * 60 });
    expect(world.player.garden.order).toMatchObject({
      residentId: 'mara',
      residentName: '玛拉',
      cropId: 'radish',
      quantity: 2,
      bonus: 8,
      fulfilled: false,
    });
    expect(() => world.fulfillGardenOrder()).toThrow('还差 2 份');
    expect(() => world.sellAllProduce()).toThrow('空的');

    world.plantCrop('plot-1', 'radish');
    world.plantCrop('plot-4', 'radish');
    world.plantCrop('plot-5', 'radish');
    world.waterGarden();
    world.sleepToNextMorning();
    world.harvestPlot('plot-1');
    world.harvestPlot('plot-4');
    world.harvestPlot('plot-5');
    expect(world.player.garden.produce.radish).toBe(3);

    const affinityBefore = world.player.relationships.mara!.affinity;
    const memoryBefore = world.residents.find((r) => r.id === 'mara')!.memories.length;
    expect(world.fulfillGardenOrder()).toContain('获得 26 金币');
    expect(world.player.coins).toBe(26);
    expect(world.player.garden.totalEarned).toBe(26);
    expect(world.player.garden.produce.radish).toBe(1);
    expect(world.player.garden.order?.fulfilled).toBe(true);
    expect(world.player.garden.ordersCompleted).toBe(1);
    expect(world.player.relationships.mara!.affinity).toBe(affinityBefore + 4);
    const mara = world.residents.find((r) => r.id === 'mara')!;
    expect(mara.memories.length).toBeGreaterThan(memoryBefore);
    expect(mara.memories.at(-1)?.text).toContain('晨露萝卜');
    expect(world.events.at(-1)?.title).toContain('玛拉收到了小满的晨露萝卜');
    expect(() => world.fulfillGardenOrder()).toThrow('已经交付');

    world.sleepToNextMorning();
    expect(world.player.garden.order).toMatchObject({
      residentId: 'rosa',
      cropId: 'marigold',
      quantity: 1,
      fulfilled: false,
    });
    expect(() => world.fulfillGardenOrder()).toThrow('还差 1 份金盏花');
  });
});
