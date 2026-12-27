import type { Direction } from '../../shared/types';

/**
 * Hand-ink character sheets.
 *
 * Layout per sheet: 6 columns × 4 rows. Columns 0–3 are the walk cycle,
 * columns 4–5 are idle breathing frames. Rows follow manifest.layout.directions.
 */
export interface CharacterSprite {
  id: string;
  src: string;
  image: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  walkFrames: number;
  idleFrames: number;
  directions: Direction[];
  walkFramesPerSecond: number;
  idleFramesPerSecond: number;
  displayWidth: number;
  displayHeight: number;
  nameOffset: number;
}

interface SpriteManifest {
  version: number;
  frame: { width: number; height: number };
  layout: {
    columns: number;
    rows: number;
    walkFrames: number;
    idleFrames: number;
    directions: Direction[];
    walkFramesPerSecond: number;
    idleFramesPerSecond: number;
  };
  characters: Record<
    string,
    {
      src: string;
      displayWidth?: number;
      displayHeight?: number;
      nameOffset?: number;
    }
  >;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Sprite failed to load: ${src}`));
    image.src = src;
  });
}

function isManifest(value: unknown): value is SpriteManifest {
  if (!value || typeof value !== 'object') return false;
  const m = value as SpriteManifest;
  return (
    m.version === 1 &&
    m.frame?.width > 0 &&
    m.frame?.height > 0 &&
    m.layout?.columns > 0 &&
    m.layout?.rows > 0 &&
    m.layout?.walkFrames > 0 &&
    m.layout?.idleFrames > 0 &&
    m.layout.walkFrames + m.layout.idleFrames <= m.layout.columns &&
    Array.isArray(m.layout.directions) &&
    m.layout.directions.length === m.layout.rows &&
    m.characters != null &&
    typeof m.characters === 'object'
  );
}

/**
 * Load every character sheet listed in /sprites/manifest.json.
 * Missing or invalid art never breaks the game: callers keep the procedural
 * renderer as a fallback for anyone not in the returned Map.
 */
export async function loadCharacterSprites(): Promise<Map<string, CharacterSprite>> {
  const result = new Map<string, CharacterSprite>();
  try {
    const response = await fetch('/sprites/manifest.json', { cache: 'no-cache' });
    if (!response.ok) return result;
    const manifest: unknown = await response.json();
    if (!isManifest(manifest)) return result;
    const jobs = Object.entries(manifest.characters).map(async ([id, entry]) => {
      try {
        const image = await loadImage(entry.src);
        result.set(id, {
          id,
          src: entry.src,
          image,
          frameWidth: manifest.frame.width,
          frameHeight: manifest.frame.height,
          columns: manifest.layout.columns,
          rows: manifest.layout.rows,
          walkFrames: manifest.layout.walkFrames,
          idleFrames: manifest.layout.idleFrames,
          directions: manifest.layout.directions,
          walkFramesPerSecond: manifest.layout.walkFramesPerSecond || 9,
          idleFramesPerSecond: manifest.layout.idleFramesPerSecond || 1.6,
          displayWidth: entry.displayWidth ?? 36,
          displayHeight: entry.displayHeight ?? 48,
          nameOffset: entry.nameOffset ?? 51,
        });
      } catch (error) {
        console.warn(`[sprites] ${id} falls back to the procedural painter:`, error);
      }
    });
    await Promise.all(jobs);
  } catch (error) {
    console.warn('[sprites] manifest unavailable; using the procedural painter:', error);
  }
  return result;
}

interface BuildingSpriteManifest {
  version: number;
  buildings: Record<string, { src: string; width?: number; height?: number }>;
}

/**
 * Load hand-ink building facades. Each sheet is drawn into the building's
 * existing map footprint, so collision, doors and labels stay untouched.
 */
export async function loadBuildingSprites(): Promise<Map<string, HTMLImageElement>> {
  const result = new Map<string, HTMLImageElement>();
  try {
    const response = await fetch('/sprites/buildings/manifest.json', { cache: 'no-cache' });
    if (!response.ok) return result;
    const manifest = (await response.json()) as BuildingSpriteManifest;
    if (manifest?.version !== 1 || !manifest.buildings || typeof manifest.buildings !== 'object') return result;
    await Promise.all(
      Object.entries(manifest.buildings).map(async ([id, entry]) => {
        try {
          result.set(id, await loadImage(entry.src));
        } catch (error) {
          console.warn(`[sprites] building ${id} falls back to the procedural painter:`, error);
        }
      }),
    );
  } catch (error) {
    console.warn('[sprites] building manifest unavailable; using the procedural painter:', error);
  }
  return result;
}

/** Pick the source frame for a character's current state. Pure and testable. */
export function pickCharacterSpriteFrame(
  sprite: Pick<
    CharacterSprite,
    | 'frameWidth'
    | 'frameHeight'
    | 'columns'
    | 'walkFrames'
    | 'idleFrames'
    | 'directions'
    | 'walkFramesPerSecond'
    | 'idleFramesPerSecond'
  >,
  facing: Direction,
  moving: boolean,
  timeSeconds: number,
  phase = 0,
): { sx: number; sy: number } {
  const direction = sprite.directions.includes(facing) ? facing : 'down';
  const row = Math.max(0, sprite.directions.indexOf(direction));
  let column: number;
  if (moving) {
    const frame = Math.floor(timeSeconds * sprite.walkFramesPerSecond + phase) % sprite.walkFrames;
    column = (frame + sprite.walkFrames) % sprite.walkFrames;
  } else {
    const frame = Math.floor(timeSeconds * sprite.idleFramesPerSecond + phase) % sprite.idleFrames;
    column = sprite.walkFrames + ((frame + sprite.idleFrames) % sprite.idleFrames);
  }
  column = Math.min(column, Math.max(0, sprite.columns - 1));
  return { sx: column * sprite.frameWidth, sy: row * sprite.frameHeight };
}

/** A stable per-character offset so neighbours do not step in lockstep. */
export function spritePhase(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 97;
  return hash % 4;
}
