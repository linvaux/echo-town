import { TILE, type MapData, type Vec2, type VenueInfo } from '../shared/types';
import type { TownGrid } from './pathfinding';
import { FOUNTAIN } from './map';

function key(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Pre-compute a pool of standing spots for every venue.
 * Villagers pick a free spot from this pool, which gives cafés a little
 * pavement crowd and stops everyone from stacking on the doorstep.
 */
export function buildVenueSlots(map: MapData, grid: TownGrid): Record<string, Vec2[]> {
  const slots: Record<string, Vec2[]> = {};

  for (const venue of map.venues) {
    if (venue.kind === 'building') {
      const building = map.buildings.find((b) => b.id === venue.id)!;
      const { door } = building;
      const dist = new Map<string, number>();
      const q: Vec2[] = [{ x: door.x, y: door.y }];
      dist.set(key(door.x, door.y), 0);
      for (let head = 0; head < q.length; head++) {
        const cur = q[head]!;
        const d = dist.get(key(cur.x, cur.y))!;
        if (d >= 2) continue;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (!grid.isWalkable(nx, ny)) continue;
          const k = key(nx, ny);
          if (dist.has(k)) continue;
          dist.set(k, d + 1);
          q.push({ x: nx, y: ny });
        }
      }
      // Sort by distance from the door. For bottom doors prefer tiles on the
      // street side (y >= door.y); for top doors prefer the upper side.
      const frontBias = (p: Vec2): number => {
        const away = building.doorSide === 'bottom' ? door.y - p.y : p.y - door.y;
        return away > 0 ? away * 2 : 0;
      };
      slots[venue.id] = [...dist.entries()]
        .map(([k, d]) => {
          const [x, y] = k.split(',').map(Number) as [number, number];
          return { x, y };
        })
        .sort((p, q2) => {
          const bias = frontBias(p) - frontBias(q2);
          if (bias !== 0) return bias;
          const dd = dist.get(key(p.x, p.y))! - dist.get(key(q2.x, q2.y))!;
          if (dd !== 0) return dd;
          return p.y - q2.y || p.x - q2.x;
        })
        .slice(0, 14);
      continue;
    }

    const list: Vec2[] = [];
    if (venue.id === 'plaza') {
      for (let y = 13; y <= 24; y++) {
        for (let x = 25; x <= 34; x++) {
          if (!grid.isWalkable(x, y)) continue;
          if (map.tiles[y * map.width + x] !== TILE.PLAZA) continue;
          if (Math.floor(x) === 0) continue;
          const d = Math.hypot(x + 0.5 - FOUNTAIN.x, y + 0.5 - FOUNTAIN.y);
          if (d < 2.9 || d > 5.4) continue;
          list.push({ x, y });
        }
      }
      // Spread the first dozen spots evenly around the fountain.
      list.sort((p, q2) => {
        const ap = Math.atan2(p.y + 0.5 - FOUNTAIN.y, p.x + 0.5 - FOUNTAIN.x);
        const aq = Math.atan2(q2.y + 0.5 - FOUNTAIN.y, q2.x + 0.5 - FOUNTAIN.x);
        return ap - aq;
      });
    } else if (venue.id === 'park') {
      for (let y = 28; y <= 35; y++) {
        for (let x = 46; x <= 56; x++) {
          if (!grid.isWalkable(x, y)) continue;
          const tile = map.tiles[y * map.width + x];
          if (tile === TILE.ROAD && y < 29) continue;
          list.push({ x, y });
        }
      }
      list.sort((p, q2) => p.y - q2.y || p.x - q2.x);
    } else if (venue.id === 'farm') {
      for (let y = 29; y <= 35; y++) {
        for (let x = 12; x <= 24; x++) {
          if (!grid.isWalkable(x, y)) continue;
          const tile = map.tiles[y * map.width + x];
          if (tile === TILE.FARM || tile === TILE.GRASS) list.push({ x, y });
        }
      }
      list.sort((p, q2) => p.y - q2.y || p.x - q2.x);
    }
    slots[venue.id] = list;
  }

  // Sanity fallback: give every venue at least its door / centre-adjacent tile.
  for (const venue of map.venues) {
    if (!slots[venue.id] || slots[venue.id]!.length === 0) {
      const b = map.buildings.find((x) => x.id === venue.id);
      if (b) {
        slots[venue.id] = [b.door];
      } else {
        const near = grid.nearestWalkable(venue.center.x, venue.center.y);
        if (near) slots[venue.id] = [near];
      }
    }
  }
  return slots;
}

export function slotKey(tile: Vec2): string {
  return `${tile.x},${tile.y}`;
}
