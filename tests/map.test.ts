import { describe, expect, it } from 'vitest';
import { BUILDINGS, createMap, FOUNTAIN, OUTDOOR_VENUES, TILE_SIZE } from '../server/map';
import { TownGrid } from '../server/pathfinding';
import { buildVenueSlots } from '../server/slots';
import { TILE } from '../shared/types';

describe('EchoTown map', () => {
  const map = createMap();
  const grid = new TownGrid(map);

  it('is a 60×36 tile town with every venue present', () => {
    expect(map.width).toBe(60);
    expect(map.height).toBe(36);
    expect(map.tileSize).toBe(TILE_SIZE);
    expect(map.tiles).toHaveLength(60 * 36);
    expect(map.buildings.length).toBe(15);
    expect(map.venues.length).toBe(18);
    expect(new Set(map.venues.map((v) => v.id)).size).toBe(18);
    expect(map.buildings.some((b) => b.id === 'newsroom')).toBe(true);
    expect(OUTDOOR_VENUES.map((v) => v.id)).toEqual(['plaza', 'park', 'farm']);
    expect(createMap).toBeTypeOf('function');
  });

  it('keeps buildings in bounds with doors on walkable tiles', () => {
    for (const b of BUILDINGS) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(map.width);
      expect(b.y + b.h).toBeLessThanOrEqual(map.height);
      expect(grid.isWalkable(b.door.x, b.door.y)).toBe(true);
      expect(b.x <= b.door.x && b.door.x < b.x + b.w).toBe(true);
      expect(b.y <= b.door.y && b.door.y < b.y + b.h).toBe(false);
    }
  });

  it('does not overlap two buildings', () => {
    for (let i = 0; i < BUILDINGS.length; i++) {
      for (let j = i + 1; j < BUILDINGS.length; j++) {
        const a = BUILDINGS[i]!;
        const b = BUILDINGS[j]!;
        const overlap =
          a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }
  });

  it('has water in the park, farm soil and a blocked fountain', () => {
    expect(map.tiles.filter((t) => t === TILE.WATER).length).toBeGreaterThan(15);
    expect(map.tiles.filter((t) => t === TILE.FARM).length).toBe(40);
    expect(map.extraBlocked.length).toBe(22);
    expect(grid.isWalkable(Math.floor(FOUNTAIN.x), Math.floor(FOUNTAIN.y))).toBe(false);
    expect(map.extraBlocked.some((p) => p.x === 30 && p.y === 19)).toBe(true);
    expect(grid.isWalkable(53, 29)).toBe(false);
    expect(grid.isWalkable(54, 30)).toBe(false);
    expect(grid.isWalkable(58, 26)).toBe(true);
  });

  it('gives every venue reachable standing spots from the plaza', () => {
    const slots = buildVenueSlots(map, grid);
    const start = { x: 30, y: 25 };
    expect(grid.isWalkable(start.x, start.y)).toBe(true);
    for (const venue of map.venues) {
      const venueSlots = slots[venue.id] ?? [];
      expect(venueSlots.length, `${venue.id} has slots`).toBeGreaterThan(2);
      const path = grid.findPath(start, venueSlots[0]!);
      expect(path, `${venue.id} is reachable`).not.toBeNull();
      expect(path!.length).toBeGreaterThan(0);
      expect(grid.isWalkable(venueSlots[0]!.x, venueSlots[0]!.y)).toBe(true);
    }
  });

  it('finds short paths over roads and never crosses walls or water', () => {
    const path = grid.findPath({ x: 9, y: 9 }, { x: 51, y: 17 });
    expect(path).not.toBeNull();
    expect(path!.length).toBeLessThan(70);
    for (const step of path!) {
      expect(grid.isWalkable(step.x, step.y)).toBe(true);
      expect(map.tiles[step.y * map.width + step.x]).not.toBe(TILE.WATER);
    }
    // A direct nearest-walkable fallback keeps a path request robust.
    expect(grid.nearestWalkable(FOUNTAIN.x, FOUNTAIN.y)).not.toBeNull();
    expect(grid.findPath({ x: 29, y: 18 }, { x: 9, y: 9 })).not.toBeNull();
  });
});
