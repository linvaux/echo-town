import { useEffect, useRef, useState } from 'react';
import type { MapData, Resident, Snapshot } from '../../shared/types';
import { TownRenderer } from '../game/renderer';
import { loadBuildingSprites, loadCharacterSprites } from '../game/sprites';
import { moodInfo } from '../utils';

interface Props {
  map: MapData;
  snapshot: Snapshot;
  selectedId: string | null;
  cameraMode: 'player' | 'town';
  onSelect: (id: string) => void;
}

interface HoverState {
  id: string;
  left: number;
  top: number;
}

export function TownCanvas({ map, snapshot, selectedId, cameraMode, onSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<TownRenderer | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);
  const [spriteCount, setSpriteCount] = useState(0);
  const [buildingSpriteCount, setBuildingSpriteCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const renderer = new TownRenderer(canvas, map);
    rendererRef.current = renderer;
    let alive = true;
    void loadCharacterSprites().then((sprites) => {
      if (!alive) return;
      renderer.setCharacterSprites(sprites);
      setSpriteCount(sprites.size);
    });
    void loadBuildingSprites().then((sprites) => {
      if (!alive) return;
      renderer.setBuildingSprites(sprites);
      setBuildingSpriteCount(sprites.size);
    });
    let raf = 0;
    const tick = (time: number) => {
      renderer.draw(time);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      rendererRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    rendererRef.current?.setSnapshot(snapshot);
  }, [snapshot]);

  useEffect(() => {
    rendererRef.current?.setSelected(selectedId);
  }, [selectedId]);

  useEffect(() => {
    rendererRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  const locate = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const id = renderer.hitTest(x, y);
    return { id, x, y, rect };
  };

  const handleMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!renderer || !canvas || !shell) return;
    const located = locate(event.clientX, event.clientY);
    if (!located) return;
    const { id, rect } = located;
    renderer.setHover(id);
    canvas.style.cursor = id ? 'pointer' : 'default';
    if (!id) {
      if (hover) setHover(null);
      return;
    }
    const p = renderer.getHoverPoint(id);
    if (!p) return;
    const shellRect = shell.getBoundingClientRect();
    const left = rect.left - shellRect.left + (p.x / canvas.width) * rect.width;
    const top = rect.top - shellRect.top + (p.y / canvas.height) * rect.height;
    setHover({ id, left, top });
  };

  const handleLeave = () => {
    rendererRef.current?.setHover(null);
    if (canvasRef.current) canvasRef.current.style.cursor = 'default';
    setHover(null);
  };

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const located = locate(event.clientX, event.clientY);
    if (located?.id) onSelect(located.id);
  };

  let hoverResident: Resident | undefined;
  if (hover) hoverResident = snapshot.residents.find((r) => r.id === hover.id);

  return (
    <div className="canvas-shell" ref={shellRef}>
      <div className="scene-frame">
        <canvas
          ref={canvasRef}
          className="town-canvas"
          data-sprite-count={spriteCount}
          data-building-sprite-count={buildingSpriteCount}
          aria-label="回声镇 2D 小镇地图。点击居民查看详情。"
          onMouseMove={handleMove}
          onMouseLeave={handleLeave}
          onClick={handleClick}
        />
      </div>
      {hover && hoverResident && (
        <div className="map-tooltip" style={{ left: hover.left, top: hover.top }}>
          <div className="map-tooltip-head">
            <span
              className="map-tooltip-avatar"
              style={{ background: `linear-gradient(145deg, ${hoverResident.color}, ${hoverResident.colorDark})` }}
            >
              {hoverResident.icon}
            </span>
            <div>
              <strong>{hoverResident.name}</strong>
              <div className="map-tooltip-role">
                {hoverResident.role} · {moodInfo(hoverResident.mood).label}
              </div>
            </div>
          </div>
          <div className="map-tooltip-status">
            <span>{hoverResident.status.icon}</span> {hoverResident.status.label}
          </div>
          <div className="map-tooltip-hint">点击查看居民档案 →</div>
        </div>
      )}
    </div>
  );
}
