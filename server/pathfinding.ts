import { TILE, type MapData, type TileKind, type Vec2 } from '../shared/types';
import { buildBlockedSets } from './map';

const SQRT2 = Math.SQRT2;

const TERRAIN_COST: Record<TileKind, number> = {
  [TILE.GRASS]: 2.0,
  [TILE.ROAD]: 1.0,
  [TILE.PLAZA]: 1.05,
  [TILE.WATER]: Infinity,
  [TILE.FARM]: 1.65,
  [TILE.DECK]: 1.25,
};

interface HeapNode {
  idx: number;
  f: number;
  g: number;
  serial: number;
}

class MinHeap {
  private items: HeapNode[] = [];
  private serial = 0;

  get size(): number {
    return this.items.length;
  }

  push(idx: number, f: number, g: number): void {
    const node: HeapNode = { idx, f, g, serial: this.serial++ };
    const a = this.items;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(a[i]!, a[p]!)) {
        [a[i], a[p]] = [a[p]!, a[i]!];
        i = p;
      } else break;
    }
  }

  pop(): HeapNode | undefined {
    const a = this.items;
    if (a.length === 0) return undefined;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < a.length && this.less(a[l]!, a[smallest]!)) smallest = l;
        if (r < a.length && this.less(a[r]!, a[smallest]!)) smallest = r;
        if (smallest === i) break;
        [a[i], a[smallest]] = [a[smallest]!, a[i]!];
        i = smallest;
      }
    }
    return top;
  }

  private less(x: HeapNode, y: HeapNode): boolean {
    if (x.f !== y.f) return x.f < y.f;
    return x.serial < y.serial;
  }
}

export class TownGrid {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  private readonly tiles: TileKind[];
  private readonly blocked: Set<string>;
  private readonly walkable: Uint8Array;
  private readonly cost: Float32Array;

  constructor(map: MapData) {
    this.width = map.width;
    this.height = map.height;
    this.tileSize = map.tileSize;
    this.tiles = map.tiles;
    this.blocked = buildBlockedSets(map).blocked;
    const n = this.width * this.height;
    this.walkable = new Uint8Array(n);
    this.cost = new Float32Array(n);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const tile = this.tiles[idx]!;
        const ok = tile !== TILE.WATER && !this.blocked.has(`${x},${y}`);
        this.walkable[idx] = ok ? 1 : 0;
        this.cost[idx] = ok ? TERRAIN_COST[tile] ?? 2 : Infinity;
      }
    }
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isWalkable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    return this.walkable[y * this.width + x] === 1;
  }

  terrainCost(x: number, y: number): number {
    return this.cost[y * this.width + x] ?? Infinity;
  }

  /** Find the closest walkable tile using a small spiral search. */
  nearestWalkable(x: number, y: number, maxRadius = 8): Vec2 | null {
    x = Math.floor(x);
    y = Math.floor(y);
    if (this.isWalkable(x, y)) return { x, y };
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.isWalkable(x + dx, y + dy)) return { x: x + dx, y: y + dy };
        }
      }
    }
    return null;
  }

  /**
   * A* over 8-neighbour tiles. Roads are cheaper than grass, so villagers
   * naturally prefer the cobbled streets when wandering across town.
   * Returns tile coordinates excluding the start tile and including the goal.
   */
  findPath(start: Vec2, goal: Vec2): Vec2[] | null {
    const sx = Math.floor(start.x);
    const sy = Math.floor(start.y);
    const gx = Math.floor(goal.x);
    const gy = Math.floor(goal.y);
    if (!this.isWalkable(sx, sy)) {
      const n = this.nearestWalkable(sx, sy);
      if (!n) return null;
      return this.findPath(n, goal);
    }
    const feasibleGoal = this.isWalkable(gx, gy) ? { x: gx, y: gy } : this.nearestWalkable(gx, gy);
    if (!feasibleGoal) return null;
    if (sx === feasibleGoal.x && sy === feasibleGoal.y) return [];

    const w = this.width;
    const n = w * this.height;
    const gScore = new Float64Array(n);
    gScore.fill(Infinity);
    const cameFrom = new Int32Array(n);
    cameFrom.fill(-1);
    const closed = new Uint8Array(n);
    const startIdx = sy * w + sx;
    const goalIdx = feasibleGoal.y * w + feasibleGoal.x;
    gScore[startIdx] = 0;

    const heuristic = (x: number, y: number): number => {
      const dx = Math.abs(x - feasibleGoal.x);
      const dy = Math.abs(y - feasibleGoal.y);
      return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
    };

    const open = new MinHeap();
    open.push(startIdx, heuristic(sx, sy), 0);
    let found = false;

    while (open.size > 0) {
      const node = open.pop()!;
      if (closed[node.idx]) continue;
      closed[node.idx] = 1;
      if (node.idx === goalIdx) {
        found = true;
        break;
      }
      const x = node.idx % w;
      const y = Math.floor(node.idx / w);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!this.isWalkable(nx, ny)) continue;
          // No squeezing diagonally between two blocked corners.
          if (dx !== 0 && dy !== 0) {
            if (!this.isWalkable(x + dx, y) || !this.isWalkable(x, y + dy)) continue;
          }
          const nIdx = ny * w + nx;
          if (closed[nIdx]) continue;
          const step = (dx !== 0 && dy !== 0 ? SQRT2 : 1) * this.terrainCost(nx, ny);
          const tentative = node.g + step;
          if (tentative + 1e-9 < gScore[nIdx]!) {
            gScore[nIdx] = tentative;
            cameFrom[nIdx] = node.idx;
            open.push(nIdx, tentative + heuristic(nx, ny), tentative);
          }
        }
      }
    }

    if (!found) return null;
    const path: Vec2[] = [];
    let cur = goalIdx;
    while (cur !== startIdx && cur !== -1) {
      path.push({ x: cur % w, y: Math.floor(cur / w) });
      cur = cameFrom[cur]!;
    }
    path.reverse();
    return path;
  }
}

export function tileCenter(tile: Vec2): Vec2 {
  return { x: tile.x + 0.5, y: tile.y + 0.5 };
}
