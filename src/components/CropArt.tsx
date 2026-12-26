import type { CropId } from '../../shared/types';
import { CROP_BY_ID } from '../../shared/farming';

/**
 * Small, hand-built SVG crop illustrations. They are shared by the garden
 * planner, the seed shop and the harvest basket so every icon speaks the
 * same warm, slightly storybook visual language as the portraits.
 */
export function CropArt({
  cropId,
  stage,
  className = '',
}: {
  cropId: CropId;
  stage?: number;
  className?: string;
}) {
  const crop = CROP_BY_ID[cropId];
  const s = stage == null ? crop.growDays : Math.max(0, Math.min(crop.growDays, Math.round(stage)));
  const ripe = s >= crop.growDays;
  return (
    <div className={`crop-art crop-art-${cropId} ${ripe ? 'is-ripe' : ''} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <ellipse cx="32" cy="56" rx={cropId === 'pumpkin' && ripe ? 23 : 16} ry="5" fill="rgba(27,20,15,.18)" />
        {cropId === 'radish' && <Radish stage={s} ripe={ripe} />}
        {cropId === 'marigold' && <Marigold stage={s} ripe={ripe} />}
        {cropId === 'tomato' && <Tomato stage={s} ripe={ripe} />}
        {cropId === 'pumpkin' && <Pumpkin stage={s} ripe={ripe} />}
      </svg>
    </div>
  );
}

function Sprout({ x = 32, y = 50 }: { x?: number; y?: number }) {
  return (
    <g className="crop-sway">
      <path d={`M${x} ${y} Q${x - 1} ${y - 8} ${x + 1} ${y - 15}`} fill="none" stroke="#6b9f56" strokeWidth="2.2" strokeLinecap="round" />
      <path d={`M${x} ${y - 11} Q${x - 10} ${y - 17} ${x - 8} ${y - 8} Q${x - 2} ${y - 7} ${x} ${y - 11}Z`} fill="#8abd6a" />
      <path d={`M${x + 1} ${y - 12} Q${x + 11} ${y - 20} ${x + 9} ${y - 10} Q${x + 3} ${y - 8} ${x + 1} ${y - 12}Z`} fill="#76ad5b" />
    </g>
  );
}

function Radish({ stage, ripe }: { stage: number; ripe: boolean }) {
  if (!ripe) return <Sprout y={52} />;
  return (
    <g className="crop-sway">
      <g fill="#77ad60">
        <path d="M32 37 C24 35 15 29 14 24 C23 21 30 27 32 37Z" />
        <path d="M32 37 C40 33 48 27 50 21 C42 20 34 27 32 37Z" fill="#6ba354" />
        <path d="M32 38 C25 28 21 20 23 14 C31 18 34 27 32 38Z" fill="#8abd6a" />
        <path d="M32 38 C38 28 42 19 40 12 C33 17 30 28 32 38Z" fill="#7eb663" />
      </g>
      <path d="M32 37 L29 48" stroke="#7eb663" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="32" cy="43" rx="11" ry="11.5" fill="#f3cbbd" />
      <path d="M22 42 Q32 47 42 42 Q41 55 32 57 Q23 54 22 42Z" fill="#f8dfd1" />
      <ellipse cx="27" cy="40" rx="2.3" ry="4.2" fill="#fff4ea" opacity=".55" />
      <path d="M32 53 Q32 59 29 61" fill="none" stroke="#e6b7ad" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M24 38 Q32 34 40 38" fill="none" stroke="#d99386" strokeWidth="1.3" strokeLinecap="round" opacity=".65" />
      {stage >= 1 && <circle cx="45" cy="19" r="1.4" fill="#ffe3a2" className="crop-sparkle" />}
    </g>
  );
}

function FlowerHead({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return <ellipse key={i} cx={Math.cos(a) * r * 0.58} cy={Math.sin(a) * r * 0.58} rx={r * 0.48} ry={r * 0.34} fill={i % 2 ? '#f7bf4d' : '#ffd36b'} transform={`rotate(${(a * 180) / Math.PI} ${Math.cos(a) * r * 0.58} ${Math.sin(a) * r * 0.58})`} />;
      })}
      <circle r={r * 0.42} fill="#bd6c22" />
      <circle cx={-r * 0.12} cy={-r * 0.14} r={r * 0.15} fill="#f4d27a" opacity=".8" />
    </g>
  );
}

function Marigold({ stage, ripe }: { stage: number; ripe: boolean }) {
  if (stage <= 0) return <Sprout y={52} />;
  return (
    <g className="crop-sway">
      <path d="M31 55 Q30 42 32 28" fill="none" stroke="#5f9650" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M31 44 Q21 41 19 33 Q28 33 31 44Z" fill="#76ab5c" />
      <path d="M31 47 Q42 43 44 36 Q35 36 31 47Z" fill="#689f56" />
      {ripe ? (
        <>
          <FlowerHead x={32} y={24} r={10} />
          <path d="M31 50 Q36 43 41 39" fill="none" stroke="#6ea255" strokeWidth="1.8" strokeLinecap="round" />
          <FlowerHead x={42} y={36} r={7} />
          <circle cx="47" cy="17" r="1.4" fill="#ffe3a2" className="crop-sparkle" />
        </>
      ) : (
        <>
          <ellipse cx="32" cy="27" rx="4.6" ry="6" fill="#d7913c" />
          <ellipse cx="31" cy="25" rx="2.5" ry="3.6" fill="#f5bd55" />
          <path d="M27 29 Q32 24 37 29" fill="none" stroke="#6d9b54" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

function Tomato({ stage, ripe }: { stage: number; ripe: boolean }) {
  if (stage <= 0) return <Sprout y={52} />;
  const big = stage >= 2;
  return (
    <g className="crop-sway">
      <path d="M32 54 Q29 42 32 29" fill="none" stroke="#5c9150" strokeWidth="2.8" strokeLinecap="round" />
      <g fill="#719f58">
        <ellipse cx="22" cy="42" rx="11" ry="6" fill="#6c9c55" transform="rotate(-24 22 42)" />
        <ellipse cx="42" cy="40" rx="11" ry="6" fill="#77a85e" transform="rotate(22 42 40)" />
        {big && <ellipse cx="23" cy="31" rx="10" ry="5.5" fill="#80b065" transform="rotate(-25 23 31)" />}
        {big && <ellipse cx="41" cy="29" rx="10" ry="5.5" fill="#6ea057" transform="rotate(20 41 29)" />}
      </g>
      {ripe ? (
        <>
          <circle cx="22" cy="42" r="5.2" fill="#e55843" />
          <circle cx="20.5" cy="40.5" r="1.4" fill="#ff9e7f" />
          <circle cx="42" cy="38" r="5.8" fill="#ed654b" />
          <circle cx="40.4" cy="36.4" r="1.5" fill="#ffad8f" />
          <circle cx="33" cy="29" r="4.6" fill="#d94a3d" />
          <circle cx="31.8" cy="27.7" r="1.2" fill="#ff9c80" />
          <path d="M20 37 L22 34 L24 37 M40 32.5 L42 29.5 L44 32.5" fill="none" stroke="#557c43" strokeWidth="1.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="22" cy="42" r="4" fill="#9ec16f" />
          <circle cx="42" cy="38" r="4.2" fill="#8bb563" />
          {big && <circle cx="33" cy="29" r="3.6" fill="#a6c776" />}
        </>
      )}
      {ripe && <circle cx="47" cy="20" r="1.4" fill="#ffe3a2" className="crop-sparkle" />}
    </g>
  );
}

function Pumpkin({ stage, ripe }: { stage: number; ripe: boolean }) {
  if (stage <= 0) return <Sprout y={52} />;
  if (!ripe) {
    return (
      <g className="crop-sway">
        <path d="M32 54 Q26 46 30 35" fill="none" stroke="#5e9552" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="23" cy="44" rx="10" ry="6" fill="#6fa258" transform="rotate(-22 23 44)" />
        <ellipse cx="42" cy="40" rx="11" ry="6.5" fill="#7aae60" transform="rotate(20 42 40)" />
        {stage >= 2 && <ellipse cx="26" cy="32" rx="10" ry="5.5" fill="#83b369" transform="rotate(-18 26 32)" />}
        {stage >= 3 ? (
          <g>
            <ellipse cx="38" cy="48" rx="8.5" ry="7.5" fill="#87a959" />
            <path d="M38 41 Q38 48 38 55 M32 45 Q35 51 33 55 M44 45 Q41 51 43 55" fill="none" stroke="#678746" strokeWidth="1.2" />
            <path d="M38 41 Q36 36 40 37" fill="none" stroke="#5b8645" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        ) : (
          <ellipse cx="34" cy="47" rx="4" ry="3.2" fill="#d5b24a" />
        )}
      </g>
    );
  }
  return (
    <g className="crop-sway">
      <ellipse cx="20" cy="46" rx="11" ry="6" fill="#6a9d54" transform="rotate(-24 20 46)" />
      <ellipse cx="46" cy="41" rx="12" ry="6.5" fill="#78ab5e" transform="rotate(18 46 41)" />
      <ellipse cx="31" cy="43" rx="18" ry="13.5" fill="#e58b3e" />
      <path d="M31 30 Q31 43 31 56 M23 31 Q19 44 25 55 M39 31 Q44 44 37 55 M27 30 Q29 42 28 55 M35 30 Q33 42 34 55" fill="none" stroke="#bf6e2d" strokeWidth="1.4" strokeLinecap="round" opacity=".75" />
      <ellipse cx="24" cy="38" rx="4" ry="6" fill="#ffae5a" opacity=".45" transform="rotate(-15 24 38)" />
      <path d="M31 31 Q28 25 32 25 Q33 21 35 27" fill="none" stroke="#5c8848" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M35 27 Q40 24 39 29 Q35 31 35 27Z" fill="#79a65c" />
      <circle cx="48" cy="23" r="1.5" fill="#ffe3a2" className="crop-sparkle" />
    </g>
  );
}
