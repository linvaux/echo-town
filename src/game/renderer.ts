import {
  TILE,
  type Building,
  type CropId,
  type MapData,
  type MapProp,
  type Resident,
  type Snapshot,
  type TileKind,
} from '../../shared/types';
import { CROP_BY_ID } from '../../shared/farming';
import {
  pickCharacterSpriteFrame,
  spritePhase,
  type CharacterSprite,
} from './sprites';

const PI2 = Math.PI * 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ seed;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, PI2);
}

/** 0 = bright daylight, 1 = deep night. */
function nightFactor(dayMinute: number): number {
  const h = dayMinute / 60;
  if (h >= 20 || h < 5) return 1;
  if (h >= 17) return (h - 17) / 3;
  if (h < 7) return 1 - (h - 5) / 2;
  return 0;
}

interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function windowRects(b: Building, T: number): WindowRect[] {
  const bx = b.x * T;
  const by = b.y * T;
  const bw = b.w * T;
  const bh = b.h * T;
  const wallTop = by + bh * 0.45;
  const cols = Math.max(1, b.windowCols);
  const spacing = bw / (cols + 1);
  const w = 13;
  const h = 15;
  const y = wallTop + Math.min(12, bh * 0.13);
  const list: WindowRect[] = [];
  for (let i = 0; i < cols; i++) {
    const cx = bx + spacing * (i + 1);
    list.push({ x: cx - w / 2, y, w, h });
  }
  return list;
}

function getTile(tiles: TileKind[], width: number, x: number, y: number): TileKind {
  return tiles[y * width + x] ?? TILE.GRASS;
}

const TREE_PALETTES = [
  { dark: '#2b5d46', mid: '#3c7655', light: '#5a9467' },
  { dark: '#345743', mid: '#4b7658', light: '#76a173' },
  { dark: '#3f5b3b', mid: '#5d7c4e', light: '#8da563' },
  { dark: '#285a51', mid: '#397c6b', light: '#5b9b84' },
];

interface RenderedResident {
  id: string;
  x: number;
  y: number;
  order: number;
}

interface HoverPoint {
  x: number;
  y: number;
}

export class TownRenderer {
  readonly map: MapData;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private staticLayer: HTMLCanvasElement;
  private readonly T: number;
  private snapshot: Snapshot | null = null;
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  private snapshotAt = 0;
  private previous: Map<string, { x: number; y: number }> = new Map();
  private rendered: Map<string, { x: number; y: number }> = new Map();
  private cameraMode: 'player' | 'town' = 'player';
  private cameraZoom = 2;
  private cameraCenterX = 0;
  private cameraCenterY = 0;
  private cameraX = 0;
  private cameraY = 0;
  private cameraReady = false;
  private characterSprites = new Map<string, CharacterSprite>();
  private buildingSprites = new Map<string, HTMLImageElement>();

  constructor(canvas: HTMLCanvasElement, map: MapData) {
    this.canvas = canvas;
    this.map = map;
    this.T = map.tileSize;
    canvas.width = map.width * this.T;
    canvas.height = map.height * this.T;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.staticLayer = this.buildStaticLayer();
  }

  setSnapshot(snapshot: Snapshot): void {
    const now = performance.now();
    // Seed interpolation with the last displayed position so newly arriving
    // 10 Hz snapshots turn into a smooth glide at 60 fps.
    if (this.snapshot) {
      this.previous = new Map(this.rendered);
      if (Math.abs(snapshot.now - this.snapshot.now) > 90) this.previous.clear();
    } else {
      this.previous.clear();
    }
    this.snapshot = snapshot;
    this.snapshotAt = now;
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
  }

  setHover(id: string | null): void {
    this.hoverId = id;
  }

  /** Attach hand-ink PNG sheets once they finish loading. Missing ids keep the procedural look. */
  setCharacterSprites(sprites: Map<string, CharacterSprite>): void {
    this.characterSprites = sprites;
  }

  /** Replace procedural facades with hand-ink sheets and rebuild the cached town layer. */
  setBuildingSprites(sprites: Map<string, HTMLImageElement>): void {
    this.buildingSprites = sprites;
    this.staticLayer = this.buildStaticLayer();
  }

  setCameraMode(mode: 'player' | 'town'): void {
    this.cameraMode = mode;
  }

  /** Convert pointer coordinates in canvas pixels to a villager id. */
  hitTest(px: number, py: number): string | null {
    const snapshot = this.snapshot;
    if (!snapshot) return null;
    const wx = px / this.cameraZoom + this.cameraX;
    const wy = py / this.cameraZoom + this.cameraY;
    let best: { id: string; d: number } | null = null;
    const T = this.T;
    for (const r of snapshot.residents) {
      const pos = this.displayedPosition(r.id, r.x, r.y);
      const ax = pos.x * T;
      const ay = pos.y * T;
      const dx = Math.abs(wx - ax);
      const dy = wy - (ay - 14);
      if (dx <= 15 && dy >= -23 && dy <= 24) {
        const d = dx * dx + dy * dy;
        if (!best || d < best.d) best = { id: r.id, d };
      }
    }
    return best?.id ?? null;
  }

  getHoverPoint(id: string | null): HoverPoint | null {
    if (!id || !this.snapshot) return null;
    const r = this.snapshot.residents.find((x) => x.id === id);
    if (!r) return null;
    const pos = this.displayedPosition(id, r.x, r.y);
    return {
      x: (pos.x * this.T - this.cameraX) * this.cameraZoom,
      y: (pos.y * this.T - 42 - this.cameraY) * this.cameraZoom,
    };
  }

  private displayedPosition(id: string, targetX: number, targetY: number): { x: number; y: number } {
    const prev = this.previous.get(id);
    if (!prev) return { x: targetX, y: targetY };
    const t = clamp((performance.now() - this.snapshotAt) / 130, 0, 1);
    if (Math.hypot(targetX - prev.x, targetY - prev.y) > 8) return { x: targetX, y: targetY };
    return { x: lerp(prev.x, targetX, t), y: lerp(prev.y, targetY, t) };
  }

  draw(timeMs: number): void {
    const snapshot = this.snapshot;
    const ctx = this.ctx;
    const W = this.map.width * this.T;
    const H = this.map.height * this.T;
    const T = this.T;
    const canvasW = this.canvas.width;
    const canvasH = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.imageSmoothingEnabled = false;
    if (!snapshot) return;
    const time = timeMs / 1000;
    const dayMinute = ((snapshot.now % 1440) + 1440) % 1440;
    const night = nightFactor(dayMinute);

    // Cozy 2× life-sim camera following the newcomer; the whole-town overview
    // remains available as an optional observer camera.
    const playerPos = this.displayedPosition('player', snapshot.player.x, snapshot.player.y);
    const targetZoom = this.cameraMode === 'town' ? 1 : 2.4;
    const targetViewW = canvasW / targetZoom;
    const targetViewH = canvasH / targetZoom;
    let targetX = W / 2;
    let targetY = H / 2;
    if (this.cameraMode === 'player') {
      targetX = clamp(playerPos.x * T, targetViewW / 2, W - targetViewW / 2);
      targetY = clamp(playerPos.y * T, targetViewH / 2, H - targetViewH / 2);
    }
    if (!this.cameraReady) {
      this.cameraZoom = targetZoom;
      this.cameraCenterX = targetX;
      this.cameraCenterY = targetY;
      this.cameraReady = true;
    } else {
      this.cameraZoom = lerp(this.cameraZoom, targetZoom, 0.15);
      this.cameraCenterX = lerp(this.cameraCenterX, targetX, 0.19);
      this.cameraCenterY = lerp(this.cameraCenterY, targetY, 0.19);
      const halfW = canvasW / (2 * this.cameraZoom);
      const halfH = canvasH / (2 * this.cameraZoom);
      this.cameraCenterX = clamp(this.cameraCenterX, halfW, W - halfW);
      this.cameraCenterY = clamp(this.cameraCenterY, halfH, H - halfH);
    }
    this.cameraX = this.cameraCenterX - canvasW / (2 * this.cameraZoom);
    this.cameraY = this.cameraCenterY - canvasH / (2 * this.cameraZoom);
    ctx.setTransform(this.cameraZoom, 0, 0, this.cameraZoom, -this.cameraX * this.cameraZoom, -this.cameraY * this.cameraZoom);
    ctx.drawImage(this.staticLayer, 0, 0);

    this.drawWater(ctx, snapshot, time);
    this.drawFountainSpray(ctx, time);
    this.drawGarden(ctx, snapshot, time);
    this.drawAmbientLife(ctx, snapshot, time, night);

    if (night > 0.02) {
      ctx.fillStyle = `rgba(15, 24, 57, ${0.48 * night})`;
      ctx.fillRect(0, 0, W, H);
      this.drawNightLights(ctx, snapshot, night, time);
    }

    this.drawFestival(ctx, snapshot, time);
    if (snapshot.weather === 'rain') this.drawRain(ctx, time);

    // Interpolated positions are computed once per frame.
    const newRendered = new Map<string, { x: number; y: number }>();
    const ordered: RenderedResident[] = snapshot.residents.map((r) => {
      const pos = this.displayedPosition(r.id, r.x, r.y);
      newRendered.set(r.id, pos);
      return { id: r.id, x: pos.x, y: pos.y, order: r.y };
    });
    newRendered.set('player', playerPos);
    ordered.push({ id: 'player', x: playerPos.x, y: playerPos.y, order: snapshot.player.y });
    ordered.sort((a, b) => a.order - b.order);

    // Selection and hover rings sit beneath the characters.
    for (const a of ordered) {
      if (a.id === 'player') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,216,142,0.78)';
        ctx.lineWidth = 1.5;
        ctx.shadowColor = 'rgba(255,196,96,0.75)';
        ctx.shadowBlur = 8;
        ellipse(ctx, a.x * T, a.y * T + 5, 13, 6.5);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (a.id !== this.selectedId && a.id !== this.hoverId) continue;
      const px = a.x * T;
      const py = a.y * T + 5;
      const selected = a.id === this.selectedId;
      ctx.save();
      ctx.strokeStyle = selected ? '#ffd68a' : 'rgba(255,255,255,0.72)';
      ctx.lineWidth = selected ? 2 : 1.4;
      ctx.shadowColor = selected ? 'rgba(255,196,96,0.9)' : 'transparent';
      ctx.shadowBlur = selected ? 10 : 0;
      ellipse(ctx, px, py, selected ? 14 : 12, selected ? 7 : 6);
      ctx.stroke();
      ctx.restore();
    }

    const byId = new Map(snapshot.residents.map((r) => [r.id, r]));
    for (const a of ordered) {
      if (a.id === 'player') {
        const p = snapshot.player;
        const playerFigure = {
          id: 'player',
          name: `${p.name}（你）`,
          color: p.color,
          colorDark: p.colorDark,
          hair: p.hair,
          skin: p.skin,
          hat: p.hat,
          facing: p.facing,
          moving: p.moving,
        } as unknown as Resident;
        this.drawResident(ctx, playerFigure, a.x * T, a.y * T, time, snapshot);
        continue;
      }
      const r = byId.get(a.id);
      if (!r) continue;
      this.drawResident(ctx, r, a.x * T, a.y * T, time, snapshot);
    }

    // Speech bubbles and little status icons on top of everyone.
    for (const a of ordered) {
      const r = byId.get(a.id);
      if (!r) continue;
      this.drawFloatingUI(ctx, r, a.x * T, a.y * T, snapshot, time);
    }

    // Soft cinematic vignette in screen space, so it also frames the zoomed view.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vignette = ctx.createRadialGradient(canvasW / 2, canvasH / 2, canvasH * 0.3, canvasW / 2, canvasH / 2, canvasH * 0.8);
    vignette.addColorStop(0, 'rgba(6,10,16,0)');
    vignette.addColorStop(1, 'rgba(6,10,16,0.28)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, canvasW, canvasH);

    this.rendered = newRendered;
  }

  // ---------------------------------------------------------------------------
  // Static town illustration
  // ---------------------------------------------------------------------------

  private buildStaticLayer(): HTMLCanvasElement {
    const map = this.map;
    const T = this.T;
    const W = map.width * T;
    const H = map.height * T;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for static town');

    const grassCols = ['#4f7c54', '#4a7650', '#548259', '#4c7952'];
    const roadCols = ['#c7ae88', '#c9b18d', '#c2a882', '#cdb690'];
    const plazaCols = ['#d4b88e', '#cfb389', '#d8bd95', '#d1b48a'];
    const waterCols = ['#3f8097', '#43869d', '#3b7b92'];
    const soilCols = ['#8d6a4d', '#876347', '#937052'];

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = getTile(map.tiles, map.width, x, y);
        const px = x * T;
        const py = y * T;
        const h = hash2(x, y, 3);
        if (kind === TILE.GRASS) {
          ctx.fillStyle = grassCols[Math.floor(hash2(x, y, 1) * grassCols.length)]!;
          ctx.fillRect(px, py, T, T);
          if (h < 0.25) {
            ctx.fillStyle = 'rgba(30,61,40,0.22)';
            ctx.fillRect(px + 5 + Math.floor(h * 8), py + 9, 1.5, 4);
            ctx.fillRect(px + 9 + Math.floor(h * 7), py + 14, 1.5, 3);
            ctx.fillStyle = 'rgba(170,205,150,0.22)';
            ctx.fillRect(px + 16, py + 5, 1.5, 4);
          } else if (h > 0.955) {
            const colors = ['#f3ce79', '#eaa4b4', '#d6bcf5', '#f1eee4', '#f0aa73'];
            const fc = colors[Math.floor(hash2(x, y, 9) * colors.length)]!;
            ctx.fillStyle = fc;
            ctx.fillRect(px + 8 + Math.floor(h * 6), py + 10, 2.3, 2.3);
            ctx.fillRect(px + 13 + Math.floor(h * 3), py + 15, 2, 2);
            ctx.fillStyle = 'rgba(70,104,66,0.8)';
            ctx.fillRect(px + 9 + Math.floor(h * 6), py + 13, 1, 3);
          }
        } else if (kind === TILE.ROAD) {
          ctx.fillStyle = roadCols[Math.floor(hash2(x, y, 2) * roadCols.length)]!;
          ctx.fillRect(px, py, T, T);
          ctx.strokeStyle = 'rgba(93,71,49,0.17)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + ((x + y) % 2 ? 11 : 0), py);
          ctx.lineTo(px + ((x + y) % 2 ? 11 : 0), py + T);
          ctx.moveTo(px, py + 12);
          ctx.lineTo(px + T, py + 12);
          ctx.stroke();
          if (h > 0.72) {
            ctx.fillStyle = 'rgba(255,244,214,0.18)';
            ctx.fillRect(px + 3 + Math.floor(h * 8), py + 4 + Math.floor(hash2(x, y, 8) * 9), 5, 1.5);
          }
        } else if (kind === TILE.PLAZA) {
          ctx.fillStyle = plazaCols[Math.floor((x + y) % 2 === 0 ? 0 : 2)]!;
          ctx.fillRect(px, py, T, T);
          ctx.strokeStyle = 'rgba(106,78,46,0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
          ctx.beginPath();
          ctx.moveTo(px + T / 2, py);
          ctx.lineTo(px + T / 2, py + T);
          ctx.moveTo(px, py + T / 2);
          ctx.lineTo(px + T, py + T / 2);
          ctx.stroke();
          if (h > 0.86) {
            ctx.fillStyle = 'rgba(255,245,220,0.28)';
            ctx.fillRect(px + 4, py + 5, 2, 2);
          }
        } else if (kind === TILE.WATER) {
          ctx.fillStyle = waterCols[Math.floor(hash2(x, y, 4) * waterCols.length)]!;
          ctx.fillRect(px, py, T, T);
        } else if (kind === TILE.DECK) {
          ctx.fillStyle = '#a17a56';
          ctx.fillRect(px, py, T, T);
          ctx.strokeStyle = 'rgba(55,36,23,0.32)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
          ctx.beginPath();
          ctx.moveTo(px, py + 8);
          ctx.lineTo(px + T, py + 8);
          ctx.moveTo(px, py + 16);
          ctx.lineTo(px + T, py + 16);
          ctx.stroke();
        } else if (kind === TILE.FARM) {
          ctx.fillStyle = soilCols[Math.floor(hash2(x, y, 5) * soilCols.length)]!;
          ctx.fillRect(px, py, T, T);
          ctx.fillStyle = 'rgba(44,29,18,0.24)';
          ctx.fillRect(px, py + 5, T, 2);
          ctx.fillRect(px, py + 16, T, 2);
          // Rows of little crops: golden wheat, orange pumpkins, leafy greens.
          const crop = hash2(x, y, 11);
          if (crop < 0.36) {
            ctx.fillStyle = '#d7b254';
            for (let k = 0; k < 3; k++) {
              const cx = px + 4 + k * 7;
              ctx.fillRect(cx, py + 10, 1.5, 9);
              ctx.fillRect(cx - 2, py + 8, 5, 2.5);
              ctx.fillRect(cx - 1, py + 12, 4, 2);
            }
          } else if (crop < 0.65) {
            ctx.fillStyle = '#d58646';
            ctx.beginPath();
            ctx.arc(px + 11, py + 15, 5, 0, PI2);
            ctx.fill();
            ctx.fillStyle = '#6c9b5d';
            ctx.fillRect(px + 9, py + 7, 4, 3);
          } else {
            ctx.fillStyle = '#6da05a';
            for (let k = 0; k < 4; k++) {
              ctx.beginPath();
              ctx.arc(px + 5 + k * 5, py + 11 + (k % 2) * 6, 3.2, 0, PI2);
              ctx.fill();
            }
            ctx.fillStyle = 'rgba(210,230,170,0.55)';
            ctx.fillRect(px + 4, py + 9, 2, 2);
          }
        }
      }
    }

    // Pond shoreline and water sparkle.
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(190,226,224,0.25)';
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (getTile(map.tiles, map.width, x, y) !== TILE.WATER) continue;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          if (getTile(map.tiles, map.width, x + dx, y + dy) === TILE.WATER) continue;
          ctx.strokeStyle = 'rgba(197,231,225,0.32)';
          ctx.beginPath();
          if (dx === 1) {
            ctx.moveTo((x + 1) * T, y * T + 3);
            ctx.lineTo((x + 1) * T, (y + 1) * T - 3);
          } else if (dx === -1) {
            ctx.moveTo(x * T, y * T + 3);
            ctx.lineTo(x * T, (y + 1) * T - 3);
          } else if (dy === 1) {
            ctx.moveTo(x * T + 3, (y + 1) * T);
            ctx.lineTo((x + 1) * T - 3, (y + 1) * T);
          } else {
            ctx.moveTo(x * T + 3, y * T);
            ctx.lineTo((x + 1) * T - 3, y * T);
          }
          ctx.stroke();
        }
      }
    }

    // Subtle decorative mosaic ring around the fountain.
    const fc = { x: 30 * T, y: 19 * T };
    ctx.save();
    ctx.strokeStyle = 'rgba(119,88,52,0.2)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(fc.x, fc.y, 76, 0, PI2);
    ctx.stroke();
    ctx.restore();

    // Draw props and buildings in painter order.
    const props = [...map.props].sort((a, b) => a.y - b.y);
    for (const prop of props) {
      if (prop.type === 'tree' || prop.type === 'bush' || prop.type === 'planter') this.drawProp(ctx, prop);
    }
    this.drawFountainBase(ctx, fc.x, fc.y);
    for (const b of [...map.buildings].sort((a, b) => a.y - b.y)) {
      this.drawBuilding(ctx, b);
    }
    for (const prop of props) {
      if (!['tree', 'bush', 'planter'].includes(prop.type)) this.drawProp(ctx, prop);
    }
    // Building name plates go on top of foundations but under the actors.
    for (const b of map.buildings) this.drawBuildingLabel(ctx, b);

    return c;
  }

  private drawProp(ctx: CanvasRenderingContext2D, prop: MapProp): void {
    const T = this.T;
    const px = prop.x * T;
    const py = prop.y * T;
    const variant = prop.variant ?? 0;
    if (prop.type === 'tree') {
      const pal = TREE_PALETTES[variant % TREE_PALETTES.length]!;
      const scale = 0.9 + (variant % 3) * 0.08;
      ctx.save();
      ctx.fillStyle = 'rgba(13,27,19,0.24)';
      ellipse(ctx, px + 2, py + 2, 13 * scale, 5.5 * scale);
      ctx.fill();
      ctx.fillStyle = '#5f4737';
      roundRectPath(ctx, px - 2.5, py - 10, 5, 15, 2);
      ctx.fill();
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.arc(px, py - 16, 12.5 * scale, 0, PI2);
      ctx.fill();
      ctx.fillStyle = pal.mid;
      ctx.beginPath();
      ctx.arc(px - 6 * scale, py - 18 * scale, 8.5 * scale, 0, PI2);
      ctx.arc(px + 6 * scale, py - 19 * scale, 8 * scale, 0, PI2);
      ctx.arc(px, py - 25 * scale, 8 * scale, 0, PI2);
      ctx.fill();
      ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.arc(px - 4 * scale, py - 24 * scale, 4 * scale, 0, PI2);
      ctx.arc(px + 4 * scale, py - 21 * scale, 3 * scale, 0, PI2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,244,190,0.32)';
      ctx.fillRect(px - 7 * scale, py - 27 * scale, 2, 2);
      ctx.restore();
    } else if (prop.type === 'bush') {
      const colors = ['#3d7450', '#477f58', '#38704e'];
      ctx.fillStyle = colors[variant % colors.length]!;
      ctx.beginPath();
      ctx.arc(px - 4, py, 5, 0, PI2);
      ctx.arc(px + 4, py, 4.5, 0, PI2);
      ctx.arc(px, py - 4, 5.2, 0, PI2);
      ctx.fill();
      ctx.fillStyle = 'rgba(240,214,133,0.8)';
      ctx.fillRect(px + 2, py - 6, 2, 2);
      ctx.fillStyle = 'rgba(228,163,184,0.85)';
      ctx.fillRect(px - 5, py - 3, 2, 2);
    } else if (prop.type === 'planter') {
      ctx.fillStyle = '#876349';
      roundRectPath(ctx, px - 9, py - 2, 18, 7, 2);
      ctx.fill();
      ctx.fillStyle = '#5d8d5d';
      ctx.fillRect(px - 7, py - 7, 3, 6);
      ctx.fillRect(px - 1, py - 9, 3, 8);
      ctx.fillRect(px + 5, py - 6, 3, 5);
      ctx.fillStyle = ['#efc56e', '#e7a2b5', '#f4e9d5'][variant % 3]!;
      ctx.fillRect(px - 8, py - 10, 4, 4);
      ctx.fillRect(px - 1, py - 12, 4, 4);
      ctx.fillRect(px + 5, py - 9, 4, 4);
    } else if (prop.type === 'bench') {
      ctx.fillStyle = 'rgba(12,18,20,0.22)';
      ellipse(ctx, px + 1, py + 8, 17, 4);
      ctx.fill();
      ctx.fillStyle = '#5d4638';
      ctx.fillRect(px - 15, py + 2, 30, 4);
      ctx.fillStyle = '#9a6f4e';
      roundRectPath(ctx, px - 17, py - 5, 34, 6, 2);
      ctx.fill();
      ctx.fillStyle = '#b98a62';
      ctx.fillRect(px - 14, py - 7, 28, 2);
      ctx.fillStyle = '#5d4638';
      ctx.fillRect(px - 14, py + 2, 3, 7);
      ctx.fillRect(px + 11, py + 2, 3, 7);
    } else if (prop.type === 'crate') {
      const s = 15;
      ctx.fillStyle = 'rgba(10,16,15,0.22)';
      ellipse(ctx, px, py + 8, 9, 3);
      ctx.fill();
      ctx.fillStyle = variant % 2 ? '#9e7650' : '#a37a52';
      roundRectPath(ctx, px - s / 2, py - s + 6, s, s, 2);
      ctx.fill();
      ctx.strokeStyle = '#6a4b30';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px - s / 2 + 1, py - s + 7, s - 2, s - 2);
      ctx.beginPath();
      ctx.moveTo(px - s / 2 + 2, py - s + 8);
      ctx.lineTo(px + s / 2 - 2, py + 5);
      ctx.moveTo(px + s / 2 - 2, py - s + 8);
      ctx.lineTo(px - s / 2 + 2, py + 5);
      ctx.stroke();
    } else if (prop.type === 'lamp') {
      ctx.fillStyle = 'rgba(13,23,24,0.25)';
      ellipse(ctx, px + 2, py + 1, 8, 3);
      ctx.fill();
      ctx.fillStyle = '#3d4148';
      ctx.fillRect(px - 1.5, py - 23, 3, 24);
      ctx.fillStyle = '#595e66';
      ctx.fillRect(px - 4, py - 1, 8, 2.5);
      ctx.fillStyle = '#e3c78d';
      roundRectPath(ctx, px - 5, py - 30, 10, 9, 2);
      ctx.fill();
      ctx.fillStyle = '#fff1bd';
      ctx.fillRect(px - 3, py - 28, 6, 5);
      ctx.fillStyle = '#4b4c57';
      ctx.fillRect(px - 6, py - 32, 12, 2.5);
    }
  }

  private drawFountainBase(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(16,24,25,0.23)';
    ellipse(ctx, cx + 3, cy + 6, 50, 41);
    ctx.fill();
    // Outer stone rim.
    ctx.fillStyle = '#c6b089';
    ellipse(ctx, cx, cy, 48, 39);
    ctx.fill();
    ctx.strokeStyle = '#897452';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#d9c49e';
    ellipse(ctx, cx, cy - 3, 42, 31);
    ctx.fill();
    ctx.fillStyle = '#48899e';
    ellipse(ctx, cx, cy - 3, 37, 26);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,225,232,0.38)';
    ellipse(ctx, cx - 8, cy - 10, 18, 8);
    ctx.fill();
    // Little centre island.
    ctx.fillStyle = '#b7a27e';
    ellipse(ctx, cx, cy - 5, 12, 8);
    ctx.fill();
    ctx.fillStyle = '#d9c49e';
    roundRectPath(ctx, cx - 4, cy - 28, 8, 25, 3);
    ctx.fill();
    ctx.fillStyle = '#e8d6b5';
    ellipse(ctx, cx, cy - 29, 10, 4.5);
    ctx.fill();
    ctx.restore();
  }

  private drawBuilding(ctx: CanvasRenderingContext2D, b: Building): void {
    const T = this.T;
    const bx = b.x * T;
    const by = b.y * T;
    const bw = b.w * T;
    const bh = b.h * T;
    const sprite = this.buildingSprites.get(b.id);
    if (sprite) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite, bx, by, bw, bh);
      ctx.restore();
      return;
    }
    const bottom = by + bh;
    const wallTop = by + bh * 0.44;

    ctx.save();
    // Drop shadow.
    ctx.fillStyle = 'rgba(10,20,20,0.25)';
    roundRectPath(ctx, bx + 4, bottom - 9, bw - 1, 16, 6);
    ctx.fill();

    // Wall.
    ctx.fillStyle = b.wall;
    roundRectPath(ctx, bx + 4, wallTop, bw - 8, bh * 0.56 - 3, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,52,40,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Brick strings.
    ctx.strokeStyle = 'rgba(87,67,48,0.11)';
    ctx.lineWidth = 1;
    for (let y = wallTop + 28; y < bottom - 14; y += 13) {
      ctx.beginPath();
      ctx.moveTo(bx + 6, y);
      ctx.lineTo(bx + bw - 6, y);
      ctx.stroke();
    }

    // Roof.
    ctx.beginPath();
    ctx.moveTo(bx - 3, wallTop + 3);
    ctx.lineTo(bx + 8, by + 2);
    ctx.lineTo(bx + bw - 8, by + 2);
    ctx.lineTo(bx + bw + 3, wallTop + 3);
    ctx.lineTo(bx + bw + 1, wallTop + 10);
    ctx.lineTo(bx - 1, wallTop + 10);
    ctx.closePath();
    ctx.fillStyle = b.roof;
    ctx.fill();
    ctx.strokeStyle = 'rgba(33,28,34,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Roof ridge and tile hints.
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 11, by + 6);
    ctx.lineTo(bx + bw - 11, by + 6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    for (let y = by + 15; y < wallTop - 2; y += 10) {
      ctx.beginPath();
      ctx.moveTo(bx + 10, y);
      ctx.lineTo(bx + bw - 10, y);
      ctx.stroke();
    }

    // A warm little round sign with the building's emoji.
    const signX = bx + bw / 2;
    const signY = by + bh * 0.24;
    ctx.fillStyle = '#fff0cf';
    ctx.beginPath();
    ctx.arc(signX, signY, 11.5, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = b.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = '13px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#403221';
    ctx.fillText(b.icon, signX, signY + 1);

    // Windows (cool glass by day; warmed up by drawNightLights at dusk).
    for (const win of windowRects(b, T)) {
      ctx.fillStyle = '#6e8fa1';
      roundRectPath(ctx, win.x, win.y, win.w, win.h, 2.5);
      ctx.fill();
      ctx.fillStyle = '#a7ccd5';
      ctx.fillRect(win.x + 2, win.y + 2, win.w - 4, 3.5);
      ctx.fillStyle = b.wall;
      ctx.fillRect(win.x + win.w / 2 - 0.8, win.y, 1.6, win.h);
      ctx.fillRect(win.x, win.y + win.h / 2 - 0.8, win.w, 1.6);
      ctx.strokeStyle = '#6b523e';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(win.x, win.y, win.w, win.h);
    }

    // Door.
    const doorW = 18;
    const doorH = 25;
    const dx = bx + bw / 2 - doorW / 2;
    const dy = b.doorSide === 'bottom' ? bottom - doorH - 1 : by + 1;
    ctx.fillStyle = '#5d4132';
    roundRectPath(ctx, dx - 2, dy - 1, doorW + 4, doorH + 2, 4);
    ctx.fill();
    ctx.fillStyle = '#8b5f43';
    roundRectPath(ctx, dx, dy, doorW, doorH, 3);
    ctx.fill();
    ctx.fillStyle = '#bd8b5a';
    ctx.beginPath();
    ctx.arc(dx + doorW - 4, dy + doorH / 2 + 1, 1.5, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(45,28,20,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dx + doorW / 2, dy + 2);
    ctx.lineTo(dx + doorW / 2, dy + doorH - 2);
    ctx.stroke();
    // Step.
    ctx.fillStyle = '#b8a17e';
    roundRectPath(ctx, dx - 6, b.doorSide === 'bottom' ? bottom : by - 4, doorW + 12, 4, 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBuildingLabel(ctx: CanvasRenderingContext2D, b: Building): void {
    const T = this.T;
    const cx = (b.x + b.w / 2) * T;
    const y = b.id === 'newsroom' ? b.y * T - 7 : (b.y + b.h) * T + 11;
    ctx.save();
    ctx.font = '600 10.5px "Microsoft YaHei","Noto Sans SC",sans-serif';
    const text = b.name;
    const tw = ctx.measureText(text).width;
    const w = tw + 14;
    ctx.fillStyle = 'rgba(15,22,29,0.68)';
    roundRectPath(ctx, cx - w / 2, y - 9, w, 16, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,226,0.94)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, y + 0.5);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Animated environment
  // ---------------------------------------------------------------------------

  private drawWater(ctx: CanvasRenderingContext2D, snapshot: Snapshot, time: number): void {
    const map = this.map;
    const T = this.T;
    ctx.save();
    ctx.lineCap = 'round';
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (getTile(map.tiles, map.width, x, y) !== TILE.WATER) continue;
        const px = x * T;
        const py = y * T;
        const phase = time * 1.25 + x * 0.55 + y * 0.7;
        const a = 0.16 + 0.15 * Math.sin(phase);
        ctx.strokeStyle = `rgba(193,235,240,${a.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const yy = py + 8 + Math.sin(phase * 0.8) * 2.5;
        const xx = px + 5 + Math.sin(phase * 0.6) * 3;
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(xx + 5, yy - 2, xx + 11, yy);
        ctx.stroke();
        if (hash2(x, y, 20) > 0.52) {
          ctx.beginPath();
          const yy2 = py + 17 + Math.sin(phase * 0.9 + 1.4) * 1.6;
          ctx.moveTo(px + 11, yy2);
          ctx.quadraticCurveTo(px + 15, yy2 - 1.7, px + 19, yy2);
          ctx.stroke();
        }
      }
    }
    // Wedding-cake fountain spray.
    ctx.restore();
  }

  private drawFountainSpray(ctx: CanvasRenderingContext2D, time: number): void {
    const T = this.T;
    const cx = 30 * T;
    const cy = 19 * T;
    ctx.save();
    ctx.lineCap = 'round';
    // Center column shimmer.
    ctx.strokeStyle = 'rgba(192,236,242,0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 32);
    ctx.lineTo(cx, cy - 47 - Math.sin(time * 3) * 1.5);
    ctx.stroke();
    for (let i = 0; i < 10; i++) {
      const phase = time * 1.8 + i * 0.7;
      const sx = cx + Math.cos(i * 1.7 + time * 0.6) * (8 + (i % 3) * 4);
      const sy = cy - 44 + Math.sin(phase) * 8 + (i % 3) * 4;
      const alpha = 0.35 + 0.3 * Math.sin(phase + 1);
      ctx.fillStyle = `rgba(214,244,247,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + (i % 2) * 0.5, 0, PI2);
      ctx.fill();
    }
    // Concentric ripples in the basin.
    ctx.strokeStyle = 'rgba(213,244,247,0.22)';
    ctx.lineWidth = 1.1;
    for (let k = 0; k < 2; k++) {
      const rr = 9 + ((time * 7 + k * 14) % 27);
      ctx.globalAlpha = 1 - rr / 38;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 3, rr, rr * 0.68, 0, 0, PI2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawNightLights(ctx: CanvasRenderingContext2D, snapshot: Snapshot, night: number, time: number): void {
    const T = this.T;
    ctx.save();
    // Windows become small warm lanterns.
    for (const b of this.map.buildings) {
      for (const win of windowRects(b, T)) {
        const flicker = 0.92 + 0.08 * Math.sin(time * 2.4 + win.x * 0.17 + win.y);
        ctx.globalAlpha = night * flicker;
        ctx.fillStyle = '#ffd98d';
        roundRectPath(ctx, win.x + 1, win.y + 1, win.w - 2, win.h - 2, 2);
        ctx.fill();
        ctx.fillStyle = '#fff3c8';
        ctx.fillRect(win.x + 3, win.y + 3, 3, win.h - 8);
        ctx.globalAlpha = 1;
      }
      const ex = (b.x + b.w / 2) * T;
      const ey = (b.y + b.h) * T - 10;
      if (b.kind === 'venue') {
        const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 54);
        glow.addColorStop(0, `rgba(255,201,112,${0.18 * night})`);
        glow.addColorStop(1, 'rgba(255,201,112,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(ex - 54, ey - 54, 108, 108);
      }
    }
    // Street lamp halos.
    for (const p of this.map.props) {
      if (p.type !== 'lamp') continue;
      const px = p.x * T;
      const py = p.y * T - 27;
      const flicker = 0.92 + 0.08 * Math.sin(time * 3 + p.x);
      const radius = 44;
      const glow = ctx.createRadialGradient(px, py, 2, px, py, radius);
      glow.addColorStop(0, `rgba(255,209,126,${0.38 * night * flicker})`);
      glow.addColorStop(0.45, `rgba(255,189,102,${0.13 * night})`);
      glow.addColorStop(1, 'rgba(255,189,102,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
    // Fireflies in the park and around the plaza.
    if (night > 0.35) {
      const count = 24;
      for (let i = 0; i < count; i++) {
        const seedA = hash2(i, 2, 0x51);
        const seedB = hash2(i, 5, 0xa7);
        const inPark = i % 2 === 0;
        const baseX = inPark ? 47 * T + seedA * 9 * T : 26 * T + seedA * 8 * T;
        const baseY = inPark ? 29 * T + seedB * 6 * T : 14 * T + seedB * 10 * T;
        const x = baseX + Math.sin(time * 0.45 + i * 1.8) * 12;
        const y = baseY + Math.cos(time * 0.55 + i * 1.3) * 7;
        const blink = 0.35 + 0.35 * Math.max(0, Math.sin(time * 1.8 + i * 2.1));
        ctx.fillStyle = `rgba(244,239,142,${(blink * night).toFixed(3)})`;
        ctx.shadowColor = '#f4ef8e';
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, PI2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  private drawRain(ctx: CanvasRenderingContext2D, time: number): void {
    const W = this.map.width * this.T;
    const H = this.map.height * this.T;
    ctx.save();
    ctx.fillStyle = 'rgba(25,45,68,0.12)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(206,234,250,0.34)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
      const seed = hash2(i, 77, 11);
      const speed = 250 + (i % 5) * 32;
      const x = ((seed * W + Math.sin(i * 4.7) * 30 - time * 55) % W + W) % W;
      const y = ((hash2(i, 41, 99) * H + time * speed) % (H + 40)) - 20;
      const len = 8 + (i % 4) * 2.4;
      ctx.globalAlpha = 0.28 + (i % 4) * 0.09;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.3, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFestival(ctx: CanvasRenderingContext2D, snapshot: Snapshot, time: number): void {
    if (snapshot.festivalUntil == null || snapshot.now >= snapshot.festivalUntil) return;
    const T = this.T;
    const cx = 30 * T;
    const cy = 19 * T;
    ctx.save();
    // Soft golden glow at the plaza.
    const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 200);
    glow.addColorStop(0, 'rgba(255,200,108,0.20)');
    glow.addColorStop(1, 'rgba(255,200,108,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 200, cy - 200, 400, 400);
    // Bunting strung from the plaza corners.
    const corners: [number, number][] = [
      [25.2 * T, 13.2 * T],
      [34.8 * T, 13.2 * T],
      [25.2 * T, 24.8 * T],
      [34.8 * T, 24.8 * T],
    ];
    const flagColors = ['#f2b35d', '#e98f9f', '#93cfb0', '#a9a1ee', '#f3d574'];
    for (let c = 0; c < corners.length; c++) {
      const [sx, sy] = corners[c]!;
      const ex = cx + (sx - cx) * 0.12;
      const ey = cy - 38 - (c % 2) * 8;
      ctx.strokeStyle = 'rgba(76,54,36,0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) / 2, Math.min(sy, ey) + 20, ex, ey);
      ctx.stroke();
      for (let k = 1; k < 9; k++) {
        const t = k / 9;
        const omt = 1 - t;
        const x = omt * omt * sx + 2 * omt * t * ((sx + ex) / 2) + t * t * ex;
        const y = omt * omt * sy + 2 * omt * t * (Math.min(sy, ey) + 20) + t * t * ey;
        const sway = Math.sin(time * 2 + k + c) * 1.3;
        ctx.fillStyle = flagColors[(k + c) % flagColors.length]!;
        ctx.beginPath();
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 4, y);
        ctx.lineTo(x + sway, y + 8);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Confetti drifting down over the square.
    for (let i = 0; i < 34; i++) {
      const seed = hash2(i, 33, 12);
      const fallSpeed = 20 + (i % 4) * 9;
      const x = 25 * T + seed * 10 * T + Math.sin(time * 1.2 + i) * 14;
      const y = ((hash2(i, 17, 5) * 430 + time * fallSpeed) % 430) + 12 * T;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * (0.5 + (i % 3) * 0.4) + i);
      ctx.fillStyle = flagColors[i % flagColors.length]!;
      ctx.globalAlpha = 0.8;
      ctx.fillRect(-2, -1, 4, 2.5);
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // People
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Garden, crops and little ambient life
  // ---------------------------------------------------------------------------

  private drawGarden(ctx: CanvasRenderingContext2D, snapshot: Snapshot, time: number): void {
    const T = this.T;
    const plots = snapshot.player.garden.plots;
    const frameX = 53 * T + 0.5;
    const frameY = 29 * T + 0.5;
    const frameW = 3 * T - 1;
    const frameH = 2 * T - 1;
    ctx.save();
    ctx.fillStyle = 'rgba(20, 15, 12, 0.32)';
    roundRectPath(ctx, frameX - 3, frameY - 1, frameW + 6, frameH + 7, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 124, 79, 0.9)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, frameX, frameY, frameW, frameH, 5);
    ctx.stroke();
    ctx.restore();

    for (const plot of plots) {
      const cx = (plot.x + 0.5) * T;
      const cy = (plot.y + 0.5) * T;
      const w = 20.5;
      const h = 19;
      ctx.save();
      if (!plot.unlocked) {
        ctx.fillStyle = '#566240';
        roundRectPath(ctx, cx - w / 2, cy - h / 2 + 1, w, h, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(190, 190, 116, 0.34)';
        for (let k = 0; k < 3; k++) {
          const wx = cx - 6 + k * 6 + Math.sin(k * 4.1 + plot.index) * 1.4;
          const wy = cy + 4 + (k % 2) * 1.5;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.quadraticCurveTo(wx - 1.6, wy - 4, wx - 2.2 + k * 0.5, wy - 6);
          ctx.quadraticCurveTo(wx + 0.8, wy - 4.5, wx + 0.2, wy);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(58, 46, 32, 0.4)';
        ctx.beginPath();
        ctx.arc(cx + 5, cy - 3, 2.2, 0, PI2);
        ctx.arc(cx - 4.6, cy - 5, 1.4, 0, PI2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      const crop = plot.cropId ? CROP_BY_ID[plot.cropId] : null;
      const ready = crop ? plot.stage >= crop.growDays : false;
      ctx.fillStyle = plot.watered ? '#4e372b' : '#6d4f38';
      roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(38, 25, 18, 0.8)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 216, 160, 0.09)';
      ctx.fillRect(cx - w / 2 + 2, cy - h / 2 + 1.8, w - 4, 2);
      ctx.strokeStyle = 'rgba(32, 21, 15, 0.25)';
      ctx.lineWidth = 0.8;
      for (const dy of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.moveTo(cx - w / 2 + 3, cy + dy);
        ctx.lineTo(cx + w / 2 - 3, cy + dy + 0.3);
        ctx.stroke();
      }
      if (plot.watered) {
        ctx.fillStyle = 'rgba(158, 217, 219, 0.5)';
        for (let k = 0; k < 2; k++) {
          const wx = cx - 6 + k * 8 + Math.sin(time * 1.3 + k + plot.index) * 0.6;
          const wy = cy - 5 + k * 5;
          ctx.beginPath();
          ctx.arc(wx, wy, 0.75, 0, PI2);
          ctx.fill();
        }
      }
      if (plot.cropId) {
        const cropId = plot.cropId;
        this.drawCropArt(ctx, cropId, plot.stage, cx, cy + 4, time, plot.index);
        if (ready) {
          const twinkle = 0.55 + Math.sin(time * 3.2 + plot.index * 1.7) * 0.35;
          ctx.save();
          ctx.globalAlpha = twinkle;
          ctx.fillStyle = '#ffe6a3';
          ctx.shadowColor = 'rgba(255, 205, 105, 0.9)';
          ctx.shadowBlur = 5;
          const sx = cx + 7.2;
          const sy = cy - 8.4;
          ctx.beginPath();
          ctx.moveTo(sx, sy - 2.4);
          ctx.lineTo(sx + 0.9, sy - 0.6);
          ctx.lineTo(sx + 2.6, sy);
          ctx.lineTo(sx + 0.9, sy + 0.6);
          ctx.lineTo(sx, sy + 2.4);
          ctx.lineTo(sx - 0.9, sy + 0.6);
          ctx.lineTo(sx - 2.6, sy);
          ctx.lineTo(sx - 0.9, sy - 0.6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // Little hand-painted sign above the beds.
    ctx.save();
    const label = '小满的小院';
    ctx.font = '600 8px "Microsoft YaHei","Noto Sans SC",sans-serif';
    const tw = ctx.measureText(label).width;
    const sx = 54.5 * T;
    const sy = 29 * T - 8;
    ctx.fillStyle = 'rgba(31, 24, 18, 0.8)';
    roundRectPath(ctx, sx - tw / 2 - 6, sy - 7, tw + 12, 13.5, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(185, 145, 92, 0.5)';
    ctx.lineWidth = 0.7;
    roundRectPath(ctx, sx - tw / 2 - 6, sy - 7, tw + 12, 13.5, 5);
    ctx.stroke();
    ctx.fillStyle = '#f2d9a2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx, sy - 0.2);
    ctx.restore();
  }

  private drawCropArt(
    ctx: CanvasRenderingContext2D,
    cropId: CropId,
    stage: number,
    cx: number,
    cy: number,
    time: number,
    seed: number,
  ): void {
    const crop = CROP_BY_ID[cropId];
    const p = clamp(stage / crop.growDays, 0, 1);
    const ripe = stage >= crop.growDays;
    const sway = Math.sin(time * 1.8 + cx * 0.13 + seed * 0.9) * (ripe ? 1.05 : 0.75);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stage <= 0) {
      ctx.strokeStyle = '#7eaa5f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 1.5);
      ctx.quadraticCurveTo(sway * 0.4, -2, sway * 0.6, -5.5);
      ctx.stroke();
      ctx.fillStyle = '#8cbd6c';
      ctx.beginPath();
      ctx.ellipse(-2.7, -5.5, 2.9, 1.7, -0.5, 0, PI2);
      ctx.fill();
      ctx.fillStyle = '#77ab5d';
      ctx.beginPath();
      ctx.ellipse(2.5, -5.9, 2.8, 1.6, 0.5, 0, PI2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const h = 6 + p * 8;
    ctx.strokeStyle = '#6e9f55';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 1.5);
    ctx.quadraticCurveTo(sway * 0.35, -h * 0.5, sway * 0.6, -h);
    ctx.stroke();

    if (cropId === 'radish') {
      ctx.fillStyle = '#7cb160';
      for (const [dir, f] of [
        [-1, 0.9],
        [1, 0.95],
        [-0.35, 1.15],
        [0.4, 1.05],
      ] as const) {
        ctx.save();
        ctx.translate(sway * 0.25, -5.2);
        ctx.rotate(dir * 0.45 + sway * 0.05);
        ctx.beginPath();
        ctx.ellipse(dir * 3.8, -4 * f, 4.9 * f, 2.15, dir * 0.12, 0, PI2);
        ctx.fillStyle = dir < 0 ? '#8abd6a' : '#72a75c';
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#f2c8b9';
      ctx.beginPath();
      ctx.ellipse(0, -0.6, 5.2, 5.5, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = '#f9e1d2';
      ctx.beginPath();
      ctx.ellipse(-1.8, -1.6, 1.5, 2.9, -0.25, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = '#d69587';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 4.7);
      ctx.quadraticCurveTo(0.4, 6.2, -0.8, 7);
      ctx.stroke();
    } else if (cropId === 'marigold') {
      ctx.fillStyle = '#74a759';
      ctx.beginPath();
      ctx.ellipse(-4.2, -h * 0.55, 4.2, 1.9, -0.5, 0, PI2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(4.1, -h * 0.68, 4.2, 1.9, 0.45, 0, PI2);
      ctx.fill();
      if (ripe) {
        const fx = sway * 0.6;
        const fy = -h - 1;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * PI2;
          ctx.fillStyle = i % 2 === 0 ? '#ffd269' : '#f4b548';
          ctx.beginPath();
          ctx.ellipse(fx + Math.cos(a) * 3.1, fy + Math.sin(a) * 3.1, 3.2, 1.9, a, 0, PI2);
          ctx.fill();
        }
        ctx.fillStyle = '#b96d28';
        ctx.beginPath();
        ctx.arc(fx, fy, 2.15, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#f4d47a';
        ctx.beginPath();
        ctx.arc(fx - 0.6, fy - 0.6, 0.7, 0, PI2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#d68f37';
        ctx.beginPath();
        ctx.ellipse(sway * 0.6, -h, 2.6, 3.2, 0, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#f2b84f';
        ctx.beginPath();
        ctx.ellipse(sway * 0.6 - 0.6, -h - 0.5, 1.25, 1.8, 0, 0, PI2);
        ctx.fill();
      }
    } else if (cropId === 'tomato') {
      ctx.fillStyle = '#6e9f57';
      for (const [ox, oy, rx, ry] of [
        [-4.4, -h * 0.5, 4.5, 2.4],
        [4.3, -h * 0.62, 4.4, 2.4],
        [-2.8, -h * 0.9, 3.8, 2.1],
      ] as const) {
        ctx.beginPath();
        ctx.ellipse(ox + sway * 0.3, oy, rx, ry, ox < 0 ? -0.4 : 0.4, 0, PI2);
        ctx.fillStyle = ox < 0 ? '#75a65a' : '#81b363';
        ctx.fill();
      }
      if (ripe) {
        for (const [tx, ty, tr] of [
          [-4.2, -h * 0.56, 2.55],
          [4.1, -h * 0.68, 2.8],
          [-1.4, -h * 0.95, 2.35],
        ] as const) {
          ctx.fillStyle = '#e75a45';
          ctx.beginPath();
          ctx.arc(tx + sway * 0.4, ty, tr, 0, PI2);
          ctx.fill();
          ctx.fillStyle = '#ffb095';
          ctx.beginPath();
          ctx.arc(tx - 0.75 + sway * 0.4, ty - 0.8, tr * 0.27, 0, PI2);
          ctx.fill();
        }
      } else if (p > 0.45) {
        ctx.fillStyle = '#a0c374';
        ctx.beginPath();
        ctx.arc(-4.2, -h * 0.55, 2.1, 0, PI2);
        ctx.arc(4.1, -h * 0.66, 2.2, 0, PI2);
        ctx.fill();
      }
    } else if (cropId === 'pumpkin') {
      ctx.fillStyle = '#73a45b';
      ctx.beginPath();
      ctx.ellipse(-4.8, -h * 0.4, 4.6, 2.3, -0.45, 0, PI2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(4.5, -h * 0.55, 4.6, 2.3, 0.45, 0, PI2);
      ctx.fill();
      if (ripe) {
        ctx.fillStyle = '#e48a3e';
        ctx.beginPath();
        ctx.ellipse(sway * 0.4, -1.2, 8.4, 6.6, 0, 0, PI2);
        ctx.fill();
        ctx.strokeStyle = '#bd6c2d';
        ctx.lineWidth = 0.9;
        for (const dx of [-3.6, 0, 3.4]) {
          ctx.beginPath();
          ctx.moveTo(dx + sway * 0.4, -7);
          ctx.quadraticCurveTo(dx * 1.35 + sway * 0.4, -1.2, dx * 0.91 + sway * 0.4, 4.8);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffb166';
        ctx.beginPath();
        ctx.ellipse(-3.7 + sway * 0.4, -2.8, 1.7, 2.5, -0.25, 0, PI2);
        ctx.fill();
        ctx.strokeStyle = '#5c8b47';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(sway * 0.4, -7.2);
        ctx.quadraticCurveTo(sway * 0.4 - 1.1, -10, 0.6 + sway * 0.4, -10.5);
        ctx.stroke();
      } else {
        const r = 2.3 + p * 2.5;
        ctx.fillStyle = p > 0.6 ? '#b7a357' : '#88a958';
        ctx.beginPath();
        ctx.ellipse(-1.4 + sway * 0.3, -0.8, r, r * 0.8, 0, 0, PI2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawAmbientLife(ctx: CanvasRenderingContext2D, snapshot: Snapshot, time: number, night: number): void {
    const T = this.T;
    const W = this.map.width * T;
    const H = this.map.height * T;
    ctx.save();

    // A few butterflies around the sunny spots (never in rain or late at night).
    if (night < 0.45 && snapshot.weather !== 'rain') {
      const anchors: Array<[number, number]> = [
        [19.3, 10.7],
        [30.3, 23.1],
        [46.3, 30.4],
        [18.6, 32.0],
        [51.9, 29.8],
      ];
      const wingColors = ['#f7d777', '#f3a7b6', '#b6c9ff', '#f5bd66', '#d6beff'];
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i]!;
        const bx = (a[0] + Math.sin(time * 0.36 + i * 1.9) * 1.45 + Math.sin(time * 0.92 + i) * 0.22) * T;
        const by = (a[1] + Math.cos(time * 0.5 + i * 2.3) * 0.75 + Math.sin(time * 1.3 + i) * 0.1) * T;
        const flap = 0.45 + Math.abs(Math.sin(time * 9.5 + i * 1.4)) * 0.75;
        ctx.save();
        ctx.translate(bx, by - 2);
        ctx.fillStyle = wingColors[i]!;
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.ellipse(-1.9, -0.4, 2.3 * flap + 0.5, 1.7, -0.51, 0, PI2);
        ctx.ellipse(1.9, -0.4, 2.3 * flap + 0.5, 1.7, 0.51, 0, PI2);
        ctx.fill();
        ctx.fillStyle = 'rgba(48, 39, 41, 0.65)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.6, 1.8, 0, 0, PI2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Chimney smoke from the kitchens and workshops.
    const smokeBuildings = ['bakery', 'cafe', 'home_south', 'newsroom'];
    smokeBuildings.forEach((id, i) => {
      const b = this.map.buildings.find((item) => item.id === id);
      if (!b) return;
      const baseX = (b.x + b.w * 0.77) * T;
      const baseY = (b.y - 0.4) * T;
      for (let k = 0; k < 4; k++) {
        const phase = (time * 0.07 + i * 0.19 + k * 0.25) % 1;
        const px = baseX + Math.sin(time * 0.55 + k * 2.1 + i) * (2 + phase * 8);
        const py = baseY - phase * 24;
        const radius = 1.3 + phase * 3.2;
        ctx.fillStyle = `rgba(237, 226, 210, ${(0.14 * (1 - phase) * (1 - night * 0.4)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, PI2);
        ctx.fill();
      }
    });

    // Slow drifting petals / tiny leaves across the whole map.
    for (let i = 0; i < 18; i++) {
      const seed = hash2(i, 51, 23);
      const x = (seed * W + time * (3 + (i % 4)) + Math.sin(time * 0.7 + i) * 9) % W;
      const y = (hash2(i, 12, 5) * H + time * (2.4 + (i % 3) * 1.1) + Math.cos(time * 0.8 + i * 1.3) * 5) % H;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * (0.45 + (i % 3) * 0.18) + i);
      ctx.fillStyle = i % 3 === 0 ? '#e5b56f' : i % 3 === 1 ? '#b7cd83' : '#f0d495';
      ctx.globalAlpha = night > 0.55 ? 0.17 : 0.32;
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.3, 0.85, 0, 0, PI2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawResident(
    ctx: CanvasRenderingContext2D,
    r: Resident,
    px: number,
    py: number,
    time: number,
    snapshot: Snapshot,
  ): void {
    const selected = r.id === this.selectedId;
    const hovered = r.id === this.hoverId;
    const walking = r.moving;
    const sprite = this.characterSprites.get(r.id);
    const bob = sprite
      ? 0
      : walking
        ? Math.sin(time * 11 + px * 0.1) * 1.25
        : Math.sin(time * 1.7 + px * 0.03) * 0.45;
    const feetY = py + 5 + bob;
    const scale = selected ? 1.06 : 1;

    ctx.save();
    ctx.translate(px, feetY);
    ctx.scale(scale, scale);

    // Shadow.
    ctx.fillStyle = 'rgba(9,17,17,0.27)';
    ellipse(ctx, 0, 2, 9.5, 4.2);
    ctx.fill();

    if (sprite) {
      // Hand-ink sheet: 4 walk frames + 2 breathing frames per direction.
      const frame = pickCharacterSpriteFrame(sprite, r.facing, walking, time, spritePhase(r.id));
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (selected || hovered) {
        ctx.shadowColor = selected ? 'rgba(255,208,123,0.82)' : 'rgba(255,255,255,0.35)';
        ctx.shadowBlur = selected ? 8 : 4;
      }
      ctx.drawImage(
        sprite.image,
        frame.sx,
        frame.sy,
        sprite.frameWidth,
        sprite.frameHeight,
        -sprite.displayWidth / 2,
        -sprite.displayHeight + 5,
        sprite.displayWidth,
        sprite.displayHeight,
      );
      ctx.restore();
    } else {
    // Legs.
    const legOffset = walking ? Math.sin(time * 11 + px * 0.1) * 2.2 : 0;
    ctx.fillStyle = '#31343d';
    roundRectPath(ctx, -5 + legOffset * 0.35, -7, 4, 8, 1.5);
    ctx.fill();
    roundRectPath(ctx, 1 - legOffset * 0.35, -7, 4, 8, 1.5);
    ctx.fill();
    ctx.fillStyle = '#22242b';
    ctx.fillRect(-6 + legOffset * 0.35, 0, 5, 2);
    ctx.fillRect(1 - legOffset * 0.35, 0, 5, 2);

    // Torso: coat + collar.
    ctx.fillStyle = r.color;
    roundRectPath(ctx, -7.5, -18, 15, 12.5, 4);
    ctx.fill();
    ctx.fillStyle = r.colorDark;
    roundRectPath(ctx, -7.5, -18, 4, 12.5, 3);
    ctx.fill();
    // Arms swing slightly while walking.
    const swing = walking ? Math.sin(time * 11 + px * 0.1) * 1.7 : 0;
    ctx.fillStyle = r.color;
    roundRectPath(ctx, -10.5, -16.5 + swing * 0.3, 3.5, 8, 1.7);
    ctx.fill();
    roundRectPath(ctx, 7, -16.5 - swing * 0.3, 3.5, 8, 1.7);
    ctx.fill();
    ctx.fillStyle = r.colorDark;
    ctx.fillRect(-1.1, -17.5, 2.2, 9.5);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(-7, -17.5, 8, 2);

    // Head.
    ctx.fillStyle = r.skin;
    ellipse(ctx, 0, -24, 8.5, 8);
    ctx.fill();
    // Ears for profile silhouette.
    ctx.beginPath();
    ctx.arc(-8, -23, 1.6, 0, PI2);
    ctx.arc(8, -23, 1.6, 0, PI2);
    ctx.fill();
    // Hair cap.
    ctx.fillStyle = r.hair;
    ctx.beginPath();
    ctx.arc(0, -25.4, 8.8, Math.PI, PI2);
    ctx.quadraticCurveTo(8, -25, 8.2, -22);
    ctx.lineTo(6.4, -22);
    ctx.quadraticCurveTo(4.2, -26.3, 0, -26.2);
    ctx.quadraticCurveTo(-4.2, -26.3, -6.4, -22);
    ctx.lineTo(-8.2, -22);
    ctx.quadraticCurveTo(-8, -25, -8.8, -25.4);
    ctx.fill();
    // Fringe.
    ctx.beginPath();
    ctx.ellipse(-3.4, -28.3, 4.6, 2.5, -0.25, 0, PI2);
    ctx.fill();

    // Face details shift with facing.
    const look = r.facing === 'left' ? -1.6 : r.facing === 'right' ? 1.6 : 0;
    if (r.facing !== 'up') {
      ctx.fillStyle = '#322f39';
      ctx.beginPath();
      ctx.arc(-3.2 + look, -23.2, 1.08, 0, PI2);
      ctx.arc(3.2 + look, -23.2, 1.08, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74,44,44,0.62)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(look * 0.5, -21.1, 2.1, 0.15, Math.PI - 0.15);
      ctx.stroke();
      // Rosy cheeks.
      ctx.fillStyle = 'rgba(225,127,119,0.27)';
      ctx.beginPath();
      ctx.arc(-5.2 + look, -21.3, 1.6, 0, PI2);
      ctx.arc(5.2 + look, -21.3, 1.6, 0, PI2);
      ctx.fill();
    }

    this.drawAccessory(ctx, r);

    // Tiny warm rim light for selected characters.
    if (selected || hovered) {
      ctx.strokeStyle = selected ? 'rgba(255,222,157,0.9)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.2;
      ellipse(ctx, 0, -15, 15, 20);
      ctx.stroke();
    }
    }
    ctx.restore();

    // Name plate (all characters; quieter for unselected ones).
    const nameY = py - (sprite?.nameOffset ?? 40);
    ctx.save();
    ctx.font = '600 10px "Microsoft YaHei","Noto Sans SC",sans-serif';
    const tw = ctx.measureText(r.name).width;
    const w = tw + 10;
    ctx.globalAlpha = selected || hovered ? 1 : 0.84;
    ctx.fillStyle = selected ? 'rgba(50,36,23,0.9)' : 'rgba(13,20,26,0.58)';
    roundRectPath(ctx, px - w / 2, nameY - 8, w, 13.5, 5);
    ctx.fill();
    ctx.fillStyle = selected ? '#ffe2a5' : 'rgba(249,243,228,0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(r.name, px, nameY - 0.5);
    ctx.restore();
  }

  private drawAccessory(ctx: CanvasRenderingContext2D, r: Resident): void {
    switch (r.hat) {
      case 'beret':
        ctx.fillStyle = '#3f6663';
        ctx.beginPath();
        ctx.ellipse(-0.8, -31.5, 9.2, 5.2, -0.25, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#5b8a84';
        ctx.beginPath();
        ctx.ellipse(-3, -33.4, 5.4, 2.4, -0.3, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#e7be72';
        ctx.fillRect(1, -38, 2, 3.5);
        break;
      case 'bandana':
        ctx.fillStyle = '#f4ebd9';
        ctx.beginPath();
        ctx.moveTo(-8.5, -28);
        ctx.quadraticCurveTo(0, -33, 8.5, -28);
        ctx.lineTo(7.8, -25.8);
        ctx.quadraticCurveTo(0, -30, -7.8, -25.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e7b162';
        ctx.fillRect(-3.3, -29.4, 2.4, 2.4);
        ctx.fillStyle = '#f4ebd9';
        ctx.beginPath();
        ctx.moveTo(7.8, -27);
        ctx.lineTo(11, -24.5);
        ctx.lineTo(8, -24.2);
        ctx.closePath();
        ctx.fill();
        break;
      case 'cap':
        ctx.fillStyle = r.colorDark;
        ctx.beginPath();
        ctx.arc(0, -28.8, 8, Math.PI, PI2);
        ctx.fill();
        ctx.fillRect(-9.5, -29, 19, 3.4);
        ctx.fillStyle = '#f3cc7e';
        ctx.fillRect(-2, -31, 4, 2);
        break;
      case 'strawhat':
        ctx.fillStyle = '#d7b460';
        ellipse(ctx, 0, -29.5, 13.5, 4.2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -31, 7.6, Math.PI, PI2);
        ctx.fill();
        ctx.fillStyle = '#b68147';
        ctx.fillRect(-7.8, -32.1, 15.6, 2.3);
        ctx.fillStyle = 'rgba(255,242,191,0.3)';
        ctx.fillRect(-11, -30, 4, 1.5);
        break;
      case 'tophat':
        ctx.fillStyle = '#34313d';
        roundRectPath(ctx, -6.5, -37.5, 13, 10.5, 2);
        ctx.fill();
        ellipse(ctx, 0, -28.5, 11, 3.3);
        ctx.fill();
        ctx.fillStyle = r.color;
        ctx.fillRect(-6.5, -31, 13, 2.5);
        break;
      case 'flower':
        ctx.fillStyle = '#f4c1ce';
        ctx.beginPath();
        ctx.arc(7.8, -29.5, 2.5, 0, PI2);
        ctx.arc(10.4, -31.3, 2.1, 0, PI2);
        ctx.arc(10.2, -28.4, 2.1, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#f5dc8a';
        ctx.beginPath();
        ctx.arc(9.5, -29.8, 1.3, 0, PI2);
        ctx.fill();
        break;
      case 'glasses':
        ctx.strokeStyle = 'rgba(52,39,32,0.9)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(-3.3, -23.3, 3, 0, PI2);
        ctx.arc(3.3, -23.3, 3, 0, PI2);
        ctx.moveTo(-0.3, -23.3);
        ctx.lineTo(0.3, -23.3);
        ctx.stroke();
        break;
      case 'goggles':
        ctx.fillStyle = '#c7a66a';
        ctx.beginPath();
        ctx.arc(-3.3, -29, 2.7, 0, PI2);
        ctx.arc(3.3, -29, 2.7, 0, PI2);
        ctx.fill();
        ctx.fillStyle = '#a9d5d7';
        ctx.beginPath();
        ctx.arc(-3.3, -29, 1.7, 0, PI2);
        ctx.arc(3.3, -29, 1.7, 0, PI2);
        ctx.fill();
        break;
      case 'scarf':
        ctx.fillStyle = r.colorDark;
        roundRectPath(ctx, -7, -18.5, 14, 4.2, 2);
        ctx.fill();
        ctx.fillStyle = r.color;
        ctx.fillRect(-6.5, -15.5, 13, 1.2);
        break;
      default:
        break;
    }
  }

  private drawFloatingUI(
    ctx: CanvasRenderingContext2D,
    r: Resident,
    px: number,
    py: number,
    snapshot: Snapshot,
    time: number,
  ): void {
    const bubbleActive = r.bubble && r.bubble.until > snapshot.now;
    const topOffset = this.characterSprites.get(r.id)?.nameOffset ?? 40;
    if (bubbleActive && r.bubble) {
      this.drawSpeechBubble(ctx, r.bubble.text, px, py - topOffset - 6);
      return;
    }
    if (r.moving) return;
    const selected = r.id === this.selectedId;
    const hovered = r.id === this.hoverId;
    // A small emoji badge tells you at a glance whether someone is working,
    // eating, asleep, or simply enjoying a quiet minute.
    if (r.status.icon) {
      const bob = Math.sin(time * 1.5 + px * 0.04) * 1.2;
      const x = px + (selected ? 14 : 12);
      const y = py - 36 + bob;
      ctx.save();
      ctx.fillStyle = 'rgba(15,22,28,0.74)';
      ctx.beginPath();
      ctx.arc(x, y, 8.5, 0, PI2);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffd68a' : hovered ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = '9.5px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.status.icon, x, y + 0.5);
      ctx.restore();
    }
  }

  private drawSpeechBubble(ctx: CanvasRenderingContext2D, text: string, cx: number, bottomY: number): void {
    const short = text.length > 20 ? `${text.slice(0, 19)}…` : text;
    ctx.save();
    ctx.font = '600 10.5px "Microsoft YaHei","Noto Sans SC",sans-serif';
    const tw = Math.min(160, ctx.measureText(short).width);
    const w = Math.max(46, tw + 18);
    const h = 21;
    const x = cx - w / 2;
    const y = bottomY - h;
    ctx.fillStyle = 'rgba(8,13,18,0.22)';
    roundRectPath(ctx, x + 1, y + 2, w, h, 8);
    ctx.fill();
    ctx.fillStyle = '#fff5e1';
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(94,70,44,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 5, y + h - 0.5);
    ctx.lineTo(cx, y + h + 5);
    ctx.lineTo(cx + 5, y + h - 0.5);
    ctx.closePath();
    ctx.fillStyle = '#fff5e1';
    ctx.fill();
    ctx.fillStyle = '#342b24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const finalText = ctx.measureText(short).width > 160 ? `${short.slice(0, Math.max(4, Math.floor(short.length * 0.86)))}…` : short;
    ctx.fillText(finalText, cx, y + h / 2 + 0.5);
    ctx.restore();
  }
}
