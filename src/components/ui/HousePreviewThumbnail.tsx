import React from 'react';
import { HouseBlueprint } from '../../types/architecture';

interface HousePreviewThumbnailProps {
  blueprint: HouseBlueprint;
  className?: string;
}

/**
 * Automatic architectural elevation image preview generated directly from any HouseBlueprint.
 * Reflects real roof style (gable/flat/aframe), roof color, siding color & clapboard lines,
 * bare-stud framing state, windows, front door, porch columns, and yard landscaping!
 */
export const HousePreviewThumbnail: React.FC<HousePreviewThumbnailProps> = ({
  blueprint,
  className = 'w-full h-[96px]',
}) => {
  const frontWall = blueprint.walls.find((w) => w.isExterior) ?? blueprint.walls[0];
  const isBareFrame =
    frontWall && !frontWall.layers.hasExteriorSiding && !frontWall.layers.hasSheathing;
  const wallColor = isBareFrame ? '#e3c08d' : frontWall?.exteriorColor ?? '#f2e8da';
  const sidingStyle = frontWall?.sidingStyle ?? 'clapboard';
  const roof = blueprint.roof;
  const roofStyle = roof?.style ?? 'gable';
  const roofColor = roof?.color ?? '#6b5344';
  const isShingled = roof ? roof.hasShingles : true;
  const hasPorch = (blueprint.foundation.porchDepthFt ?? 0) > 0;
  const hasSakura = blueprint.furniture.some((f) => f.type === 'sakuratree');
  const hasBamboo = blueprint.furniture.some((f) => f.type === 'bamboo');
  const hasPicket = blueprint.furniture.some((f) => f.type === 'picketfence');
  const windowCount = Math.max(
    1,
    Math.min(3, (frontWall?.openings ?? []).filter((o) => o.type === 'window').length)
  );

  // Subtle sky palette tuned to architectural mood
  const skyTop = hasSakura ? '#fde8ee' : roofStyle === 'flat' ? '#d9ecf7' : '#cfe9f7';
  const skyBot = hasSakura ? '#fff6e8' : '#fef5e4';

  const gradId = `sky-${blueprint.id.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <svg
      viewBox="0 0 240 100"
      className={`${className} rounded-xl border border-[#e8dac6] overflow-hidden select-none`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="100%" stopColor={skyBot} />
        </linearGradient>
      </defs>

      {/* Sky */}
      <rect x="0" y="0" width="240" height="100" fill={`url(#${gradId})`} />
      {/* Warm Sun */}
      <circle cx="206" cy="20" r="10" fill="#fde68a" opacity="0.9" />

      {/* Rolling Lawn */}
      <ellipse cx="120" cy="100" rx="145" ry="28" fill="#8bb882" />
      <rect x="0" y="82" width="240" height="18" fill="#7ba973" />

      {/* Left & Right Accent Trees */}
      <g>
        <rect x="26" y="64" width="5" height="18" rx="1.5" fill="#7c553a" />
        {hasBamboo ? (
          <>
            <rect x="23" y="42" width="3" height="40" rx="1" fill="#5c8a62" />
            <rect x="30" y="46" width="3" height="36" rx="1" fill="#74a57f" />
          </>
        ) : (
          <circle cx="28.5" cy="54" r="14" fill={hasSakura ? '#f2b5c4' : '#6c9c72'} />
        )}
        <rect x="208" y="66" width="5" height="16" rx="1.5" fill="#7c553a" />
        <circle cx="210.5" cy="56" r="12" fill={hasSakura ? '#f5cad5' : '#7ba87f'} />
      </g>

      {/* Main House Wall Body */}
      <g>
        <rect
          x="62"
          y="42"
          width="116"
          height="42"
          rx="1.5"
          fill={wallColor}
          stroke="#5c4838"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />

        {/* Bare 2x4 Studs or Clapboard Siding Lines */}
        {isBareFrame ? (
          Array.from({ length: 11 }).map((_, i) => (
            <line
              key={i}
              x1={70 + i * 10}
              y1="42"
              x2={70 + i * 10}
              y2="84"
              stroke="#a67442"
              strokeWidth="1.6"
              opacity="0.7"
            />
          ))
        ) : sidingStyle === 'clapboard' ? (
          Array.from({ length: 7 }).map((_, i) => (
            <line
              key={i}
              x1="63"
              y1={48 + i * 5.2}
              x2="177"
              y2={48 + i * 5.2}
              stroke="#3c2f2f"
              strokeOpacity="0.1"
              strokeWidth="0.9"
            />
          ))
        ) : null}

        {/* Front Door */}
        <rect
          x="111"
          y="58"
          width="18"
          height="26"
          rx="1.5"
          fill="#8a5a3c"
          stroke="#faf6f0"
          strokeWidth="1.4"
        />
        <circle cx="125" cy="72" r="1.4" fill="#f2c94c" />

        {/* Front Windows */}
        {windowCount >= 1 && (
          <g>
            <rect x="74" y="53" width="22" height="17" rx="1.5" fill="#bae0f2" stroke="#faf6f0" strokeWidth="1.8" />
            <line x1="85" y1="53" x2="85" y2="70" stroke="#faf6f0" strokeWidth="1.2" />
            <line x1="74" y1="61.5" x2="96" y2="61.5" stroke="#faf6f0" strokeWidth="1.2" />
          </g>
        )}
        {windowCount >= 2 && (
          <g>
            <rect x="144" y="53" width="22" height="17" rx="1.5" fill="#bae0f2" stroke="#faf6f0" strokeWidth="1.8" />
            <line x1="155" y1="53" x2="155" y2="70" stroke="#faf6f0" strokeWidth="1.2" />
            <line x1="144" y1="61.5" x2="166" y2="61.5" stroke="#faf6f0" strokeWidth="1.2" />
          </g>
        )}

        {/* Front Porch Columns & Deck */}
        {hasPorch && (
          <g>
            <rect x="58" y="82" width="124" height="4" rx="1" fill="#c69c72" />
            <rect x="64" y="44" width="3.5" height="38" fill="#faf6f0" />
            <rect x="172.5" y="44" width="3.5" height="38" fill="#faf6f0" />
          </g>
        )}

        {/* Roof Shape (Flat / A-Frame / Gable + Open Rafters support) */}
        {roofStyle === 'flat' ? (
          <rect
            x="56"
            y="36"
            width="128"
            height="7"
            rx="1.5"
            fill={roofColor}
            stroke="#2f251e"
            strokeOpacity="0.25"
          />
        ) : roofStyle === 'aframe' ? (
          <polygon
            points="120,10 52,84 188,84"
            fill="none"
            stroke={roofColor}
            strokeWidth="6"
            strokeLinejoin="round"
          />
        ) : isShingled ? (
          <polygon
            points="120,15 54,44 186,44"
            fill={roofColor}
            stroke="#2f251e"
            strokeOpacity="0.25"
            strokeWidth="1.2"
          />
        ) : (
          /* Open Rafters for Starter Phase 1 */
          <g stroke="#c4945a" strokeWidth="2.2" fill="none">
            <polyline points="56,44 120,17 184,44" />
            <line x1="76" y1="36" x2="164" y2="36" strokeWidth="1.4" />
            <line x1="94" y1="28" x2="146" y2="28" strokeWidth="1.4" />
          </g>
        )}
      </g>

      {/* Optional White Picket Fence accent */}
      {hasPicket && (
        <g fill="#faf6f0" stroke="#3c2f2f" strokeOpacity="0.14" strokeWidth="0.6">
          <rect x="4" y="81" width="48" height="2" />
          {Array.from({ length: 8 }).map((_, i) => (
            <rect key={i} x={6 + i * 6} y="75" width="3.2" height="11" rx="1" />
          ))}
        </g>
      )}
    </svg>
  );
};
