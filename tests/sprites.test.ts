import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESIDENT_SEEDS } from '../server/residents';
import { pickCharacterSpriteFrame, spritePhase } from '../src/game/sprites';

const ROOT = path.resolve(__dirname, '..');
const SPRITES = path.join(ROOT, 'public', 'sprites');
const manifest = JSON.parse(fs.readFileSync(path.join(SPRITES, 'manifest.json'), 'utf8')) as {
  version: number;
  frame: { width: number; height: number };
  layout: {
    columns: number;
    rows: number;
    walkFrames: number;
    idleFrames: number;
    directions: Array<'down' | 'left' | 'right' | 'up'>;
    walkFramesPerSecond: number;
    idleFramesPerSecond: number;
  };
  characters: Record<string, { src: string; displayWidth: number; displayHeight: number; nameOffset: number }>;
};

function pngSize(file: string): { width: number; height: number } {
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('hand-ink sprite pack', () => {
  it('covers the player and all sixteen residents with 6 × 4 sheets', () => {
    expect(manifest.version).toBe(1);
    expect(manifest.layout).toMatchObject({
      columns: 6,
      rows: 4,
      walkFrames: 4,
      idleFrames: 2,
      directions: ['down', 'left', 'right', 'up'],
    });
    const expectedIds = ['player', ...RESIDENT_SEEDS.map((seed) => seed.id)];
    expect(Object.keys(manifest.characters).sort()).toEqual(expectedIds.sort());
    for (const [id, entry] of Object.entries(manifest.characters)) {
      const file = path.join(ROOT, 'public', entry.src);
      expect(fs.existsSync(file), `${id} sprite file exists`).toBe(true);
      expect(pngSize(file)).toEqual({
        width: manifest.frame.width * manifest.layout.columns,
        height: manifest.frame.height * manifest.layout.rows,
      });
      expect(entry.displayWidth).toBeGreaterThan(24);
      expect(entry.displayHeight).toBeGreaterThan(36);
      expect(entry.nameOffset).toBeGreaterThanOrEqual(40);
    }
  });

  it('ships painterly 96×128 frames with transparent corners', () => {
    expect(manifest.frame).toEqual({ width: 96, height: 128 });
    const file = path.join(SPRITES, 'characters', 'xiaoman.png');
    const bytes = fs.readFileSync(file);
    expect(bytes.length).toBeGreaterThan(20_000);
    // PNG colour type 6 = RGBA (the sheets include soft anti-aliased ink edges).
    expect(bytes[25]).toBe(6);
  });

  it('maps facing to rows and walk/idle to columns deterministically', () => {
    const sheet = {
      ...manifest.frame,
      frameWidth: manifest.frame.width,
      frameHeight: manifest.frame.height,
      ...manifest.layout,
    } as unknown as Parameters<typeof pickCharacterSpriteFrame>[0];
    const at = (facing: 'down' | 'left' | 'right' | 'up', moving: boolean, time = 0, phase = 0) =>
      pickCharacterSpriteFrame(sheet, facing, moving, time, phase);
    expect(at('down', true)).toEqual({ sx: 0, sy: 0 });
    expect(at('left', true)).toEqual({ sx: 0, sy: 128 });
    expect(at('right', true)).toEqual({ sx: 0, sy: 256 });
    expect(at('up', true)).toEqual({ sx: 0, sy: 384 });
    expect(at('down', true, 2 / manifest.layout.walkFramesPerSecond)).toEqual({ sx: 2 * 96, sy: 0 });
    expect(at('down', false)).toEqual({ sx: 4 * 96, sy: 0 });
    expect(at('down', false, 1 / manifest.layout.idleFramesPerSecond)).toEqual({ sx: 5 * 96, sy: 0 });
    expect(at('down', true, 10_000)).toEqual({ sx: 0, sy: 0 });
    expect(at('down', false, 10_000)).toEqual({ sx: 4 * 96, sy: 0 });
  });

  it('keeps a stable but non-identical phase per character', () => {
    expect(spritePhase('iris')).toBe(spritePhase('iris'));
    expect(
      new Set(['player', 'iris', 'mara', 'theo', 'milo', 'finn'].map((id) => spritePhase(id))).size,
    ).toBeGreaterThan(1);
    for (const id of ['player', ...RESIDENT_SEEDS.map((seed) => seed.id)]) {
      const phase = spritePhase(id);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(4);
    }
  });
});

describe('hand-ink building facades', () => {
  const buildingManifest = JSON.parse(
    fs.readFileSync(path.join(SPRITES, 'buildings', 'manifest.json'), 'utf8'),
  ) as { version: number; buildings: Record<string, { src: string; width: number; height: number }> };
  const layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'building-layout.json'), 'utf8')) as Array<{
    id: string;
    w: number;
    h: number;
  }>;

  it('ships a 4× resolution facade for every building footprint', () => {
    expect(buildingManifest.version).toBe(1);
    expect(Object.keys(buildingManifest.buildings).sort()).toEqual(layout.map((b) => b.id).sort());
    for (const building of layout) {
      const entry = buildingManifest.buildings[building.id]!;
      const file = path.join(ROOT, 'public', entry.src);
      expect(fs.existsSync(file), `${building.id} facade exists`).toBe(true);
      expect(pngSize(file)).toEqual({
        width: Math.round(building.w * 24 * 4),
        height: Math.round(building.h * 24 * 4),
      });
      expect(entry.width).toBe(building.w * 24 * 4);
      expect(entry.height).toBe(building.h * 24 * 4);
    }
  });
});
