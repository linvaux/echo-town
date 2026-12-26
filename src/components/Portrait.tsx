import { useId } from 'react';

export interface PortraitFigure {
  color: string;
  colorDark: string;
  hair: string;
  skin: string;
  hat?: string;
  icon?: string;
  name?: string;
}

export type PortraitExpression = 'neutral' | 'happy' | 'thinking' | 'sad' | 'annoyed';

/**
 * Hand-built SVG bust portrait: every villager gets a consistent warm portrait
 * from just their palette + accessory. No external image assets are required,
 * so a new resident or a newly-created save always looks like part of the town.
 */
export function Portrait({
  figure,
  className = '',
  expression = 'neutral',
}: {
  figure: PortraitFigure;
  className?: string;
  expression?: PortraitExpression;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const bg = `portrait-bg-${uid}`;
  const coat = `portrait-coat-${uid}`;
  const skin = figure.skin || '#edc2a0';
  const hair = figure.hair || '#3d2b24';
  const hat = figure.hat;
  const dark = '#322b31';
  const light = '#fff4dd';

  return (
    <div className={`portrait ${className}`} aria-hidden="true">
      <svg viewBox="0 0 120 120" className="portrait-svg">
        <defs>
          <radialGradient id={bg} cx="35%" cy="22%" r="95%">
            <stop offset="0" stopColor={figure.color} />
            <stop offset="1" stopColor={figure.colorDark} />
          </radialGradient>
          <linearGradient id={coat} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={figure.color} />
            <stop offset="1" stopColor={figure.colorDark} />
          </linearGradient>
        </defs>
        <rect width="120" height="120" rx="24" fill={`url(#${bg})`} />
        <circle cx="97" cy="23" r="18" fill="rgba(255,238,188,.16)" />
        <circle cx="20" cy="94" r="25" fill="rgba(20,18,30,.12)" />
        <circle cx="101" cy="42" r="2" fill="rgba(255,244,205,.45)" />
        <circle cx="16" cy="36" r="1.5" fill="rgba(255,244,205,.35)" />
        <circle cx="104" cy="88" r="1.6" fill="rgba(255,244,205,.25)" />

        {/* coat / shoulders */}
        <path d="M14 121 C17 96 34 87 47 85 L73 85 C87 88 103 98 106 121 Z" fill={`url(#${coat})`} stroke="rgba(38,26,27,.35)" strokeWidth="2" />
        <path d="M47 85 L60 99 L73 85 L68 82 L60 90 L52 82 Z" fill={light} opacity=".86" />
        <path d="M60 99 L55 121 L65 121 Z" fill={figure.colorDark} opacity=".55" />
        <circle cx="60" cy="105" r="2" fill="#f6d58c" />

        {/* neck and face */}
        <rect x="52" y="72" width="16" height="18" rx="6" fill={skin} />
        <ellipse cx="37" cy="57" rx="5" ry="7" fill={skin} />
        <ellipse cx="83" cy="57" rx="5" ry="7" fill={skin} />
        <ellipse cx="60" cy="57" rx="23.5" ry="27" fill={skin} />

        {/* hair back + fringe */}
        <path d="M35 58 C34 33 46 23 60 23 C77 23 87 36 85 62 L80 52 C77 42 67 36 58 36 C48 36 40 43 39 54 Z" fill={hair} />
        <path d="M43 38 C50 28 69 26 79 38 C73 31 63 29 56 32 C50 34 47 38 44 44 Z" fill="rgba(255,255,255,.10)" />
        <path d="M44 38 C48 31 55 28 63 29 C54 31 49 36 47 43 Z" fill={hair} />

        {/* cheeks and face */}
        <ellipse cx="46" cy="65" rx="4.8" ry="2.7" fill="#e79791" opacity=".26" />
        <ellipse cx="74" cy="65" rx="4.8" ry="2.7" fill="#e79791" opacity=".26" />
        {expression === 'happy' ? (
          <g fill="none" stroke={dark} strokeWidth="2" strokeLinecap="round">
            <path d="M48.6 58 Q51.5 54.8 54.4 58" />
            <path d="M65.6 58 Q68.5 54.8 71.4 58" />
          </g>
        ) : (
          <g opacity={expression === 'sad' ? 0.86 : 1}>
            <ellipse
              cx={51.5 + (expression === 'thinking' ? 0.9 : 0)}
              cy={expression === 'sad' ? 58.2 : 57.5}
              rx="2.1"
              ry={expression === 'sad' ? 2.2 : 2.8}
              fill={dark}
            />
            <ellipse
              cx={68.5 + (expression === 'thinking' ? 0.9 : 0)}
              cy={expression === 'sad' ? 58.2 : 57.5}
              rx="2.1"
              ry={expression === 'sad' ? 2.2 : 2.8}
              fill={dark}
            />
            <circle cx="52.1" cy="56.6" r="0.75" fill="#fff7e9" />
            <circle cx="69.1" cy="56.6" r="0.75" fill="#fff7e9" />
          </g>
        )}
        {expression === 'annoyed' ? (
          <g fill="none" stroke={hair} strokeWidth="1.5" strokeLinecap="round">
            <path d="M46.3 51.4 L55.2 53.5" />
            <path d="M64.8 53.5 L73.7 51.4" />
          </g>
        ) : expression === 'sad' ? (
          <g fill="none" stroke={hair} strokeWidth="1.3" strokeLinecap="round">
            <path d="M46.8 51.4 Q51 51.9 55 53.1" />
            <path d="M65 53.1 Q69 51.9 73.2 51.4" />
          </g>
        ) : expression === 'thinking' ? (
          <g fill="none" stroke={hair} strokeWidth="1.3" strokeLinecap="round">
            <path d="M46.5 50.6 Q51 48.7 55.2 50.5" />
            <path d="M64.8 51 Q69 49.4 73.5 51" />
          </g>
        ) : (
          <>
            <path d="M46.5 51.8 Q51 50.1 55.1 52" fill="none" stroke={hair} strokeWidth="1.4" strokeLinecap="round" />
            <path d="M64.9 52 Q69 50.1 73.5 51.8" fill="none" stroke={hair} strokeWidth="1.4" strokeLinecap="round" />
          </>
        )}
        <path d="M59 61.5 Q60.4 63 61.7 61.6" fill="none" stroke="rgba(120,70,56,.4)" strokeWidth="1.1" strokeLinecap="round" />
        {expression === 'happy' ? (
          <g>
            <path d="M53.5 67 Q60 74.4 66.5 67 Q60 69.3 53.5 67Z" fill="#7d4742" />
            <path d="M55.2 68.2 Q60 71.4 64.8 68.2" fill="none" stroke="#f7c9b7" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        ) : expression === 'thinking' ? (
          <path d="M57.4 69 Q60 70.8 62.8 69" fill="none" stroke="#7d4742" strokeWidth="1.6" strokeLinecap="round" />
        ) : expression === 'sad' ? (
          <path d="M55.3 70.2 Q60 66.2 64.7 70.2" fill="none" stroke="#7d4742" strokeWidth="1.7" strokeLinecap="round" />
        ) : expression === 'annoyed' ? (
          <path d="M55.4 69.5 L64.6 69.5" fill="none" stroke="#7d4742" strokeWidth="1.6" strokeLinecap="round" />
        ) : (
          <path d="M55.2 68.1 Q60 72.5 64.9 68" fill="none" stroke="#7d4742" strokeWidth="1.7" strokeLinecap="round" />
        )}
        {expression === 'happy' && (
          <g fill="#ffd983">
            <path d="M91 39 l1.4 3.1 3.3.4 -2.5 2.3 .7 3.3 -2.9 -1.7 -3 1.7 .7 -3.3 -2.4 -2.3 3.2 -.4Z" opacity=".8" />
            <circle cx="25" cy="37" r="1.5" opacity=".65" />
          </g>
        )}

        {/* per-character accessories */}
        {hat === 'glasses' && (
          <g fill="none" stroke="#43352d" strokeWidth="1.7">
            <circle cx="51.5" cy="57.5" r="6.2" />
            <circle cx="68.5" cy="57.5" r="6.2" />
            <path d="M57.7 57 Q60 55.6 62.3 57" />
            <path d="M45.4 56.6 L40.8 55.4 M74.6 56.6 L79.2 55.4" />
          </g>
        )}
        {hat === 'flower' && (
          <g>
            <circle cx="81" cy="43" r="5" fill="#f2b7c7" />
            <circle cx="86" cy="40" r="4.4" fill="#f6c4d2" />
            <circle cx="86.5" cy="46" r="4.2" fill="#eaa6bc" />
            <circle cx="82.5" cy="39" r="3.8" fill="#f6c4d2" />
            <circle cx="84" cy="43" r="2.4" fill="#f2d586" />
          </g>
        )}
        {hat === 'bandana' && (
          <g>
            <path d="M36 48 C37 28 52 22 61 22 C73 22 84 30 85 48 L80 45 C76 34 66 30 59 30 C48 30 42 36 40 47 Z" fill="#f4ead7" />
            <path d="M47 29 Q60 24 73 29" fill="none" stroke="#e5ae60" strokeWidth="2" />
            <path d="M84 45 L92 39 L88 50 Z" fill="#f4ead7" />
            <circle cx="84" cy="45" r="2.7" fill="#f4ead7" />
          </g>
        )}
        {hat === 'cap' && (
          <g>
            <path d="M37 45 C38 26 50 20 61 20 C73 20 83 29 84 45 Z" fill={figure.colorDark} />
            <path d="M38 43 Q60 35 84 43 L95 47 Q92 52 81 48 Q59 41 38 48 Z" fill={figure.colorDark} />
            <path d="M52 26 Q63 22 74 27" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="1.6" />
            <circle cx="61" cy="24" r="2.2" fill="#f2cc7c" />
          </g>
        )}
        {hat === 'strawhat' && (
          <g>
            <ellipse cx="60" cy="37" rx="39" ry="11" fill="#d9b766" />
            <path d="M37 36 C37 20 48 15 60 15 C72 15 83 20 83 36 Z" fill="#e0be6d" />
            <path d="M38 33 Q60 42 82 33" fill="none" stroke="#b18047" strokeWidth="4.5" />
            <path d="M45 23 Q60 17 75 23" fill="none" stroke="rgba(255,247,205,.32)" strokeWidth="2" />
          </g>
        )}
        {hat === 'tophat' && (
          <g>
            <rect x="45" y="10" width="30" height="27" rx="3" fill="#34323f" />
            <ellipse cx="60" cy="37" rx="24" ry="6.5" fill="#34323f" />
            <rect x="45" y="28" width="30" height="5" fill={figure.color} />
            <path d="M51 15 Q57 12 62 13" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="1.7" strokeLinecap="round" />
          </g>
        )}
        {hat === 'goggles' && (
          <g>
            <path d="M41 32 Q60 23 79 32" fill="none" stroke="#5e4c3a" strokeWidth="5" />
            <circle cx="52" cy="31" r="7" fill="#b18b57" />
            <circle cx="69" cy="31" r="7" fill="#b18b57" />
            <circle cx="52" cy="31" r="4.6" fill="#a9d4d4" />
            <circle cx="69" cy="31" r="4.6" fill="#a9d4d4" />
            <circle cx="50.4" cy="29.5" r="1.5" fill="#fff" opacity=".55" />
            <circle cx="67.4" cy="29.5" r="1.5" fill="#fff" opacity=".55" />
          </g>
        )}
        {hat === 'scarf' && (
          <g>
            <path d="M42 83 Q60 93 78 83 L80 92 Q60 103 40 92 Z" fill={figure.colorDark} />
            <path d="M47 86 Q60 94 73 86" fill="none" stroke={figure.color} strokeWidth="2.2" />
            <path d="M75 89 L84 105 L76 103 Z" fill={figure.colorDark} />
          </g>
        )}
        {hat === 'beret' && (
          <g>
            <ellipse cx="58" cy="22" rx="27" ry="13" fill="#3f6663" transform="rotate(-8 58 22)" />
            <path d="M38 29 Q56 23 76 22" fill="none" stroke="#5d8d84" strokeWidth="2.3" strokeLinecap="round" />
            <rect x="60" y="7" width="3" height="6" rx="1.5" fill="#e7be72" />
          </g>
        )}
      </svg>
      {figure.icon && <span className="portrait-role">{figure.icon}</span>}
    </div>
  );
}
