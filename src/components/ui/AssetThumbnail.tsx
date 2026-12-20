import React, { useState } from 'react';

interface AssetThumbnailProps {
  /** Asset spec ID or terrain tile ID ('grass' | 'concrete' | 'paving' | 'dirt_path') */
  id: string;
  label: string;
  /** Fallback emoji/glyph if no PNG or isometric SVG exists */
  fallbackIcon?: string;
}

/**
 * Crisp isometric SVG icons for the 4 terrain tiles (matching the cozy mockup style)
 * plus automatic 256×256 Blender-rendered isometric PNG loading for all 3D models.
 */
const TerrainIsoSvg: React.FC<{ tileId: string }> = ({ tileId }) => {
  if (tileId === 'grass') {
    return (
      <svg viewBox="0 0 80 80" className="h-full w-full drop-shadow-sm" aria-hidden="true">
        {/* Left soil side */}
        <polygon points="10,36 40,52 40,66 10,50" fill="#8b6240" />
        {/* Right soil side */}
        <polygon points="70,36 40,52 40,66 70,50" fill="#6f4c30" />
        {/* Grass top */}
        <polygon points="40,20 70,36 40,52 10,36" fill="#86b75e" stroke="#6c9a47" strokeWidth="1.5" />
        {/* Cozy grass tufts & tiny daisies */}
        <circle cx="30" cy="34" r="2.2" fill="#fffdf7" />
        <circle cx="30" cy="34" r="0.9" fill="#e5b84b" />
        <circle cx="49" cy="38" r="2.2" fill="#fffdf7" />
        <circle cx="49" cy="38" r="0.9" fill="#e5b84b" />
        <circle cx="40" cy="29" r="1.8" fill="#fffdf7" />
        <path d="M22,38 l2,-4 l2,4 M52,32 l2,-4 l2,4 M38,43 l2,-4 l2,4" stroke="#608d3d" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  if (tileId === 'concrete') {
    return (
      <svg viewBox="0 0 80 80" className="h-full w-full drop-shadow-sm" aria-hidden="true">
        <polygon points="10,38 40,54 40,63 10,47" fill="#c7bfb1" />
        <polygon points="70,38 40,54 40,63 70,47" fill="#afa697" />
        <polygon points="40,22 70,38 40,54 10,38" fill="#e6dfd2" stroke="#cfc6b6" strokeWidth="1.5" />
        <line x1="25" y1="30" x2="55" y2="46" stroke="#d4cbbd" strokeWidth="1" />
        <circle cx="47" cy="34" r="1.2" fill="#c4bba9" />
        <circle cx="31" cy="40" r="1" fill="#c4bba9" />
      </svg>
    );
  }
  if (tileId === 'paving') {
    return (
      <svg viewBox="0 0 80 80" className="h-full w-full drop-shadow-sm" aria-hidden="true">
        <polygon points="10,38 40,54 40,63 10,47" fill="#b49e84" />
        <polygon points="70,38 40,54 40,63 70,47" fill="#9a856d" />
        <polygon points="40,22 70,38 40,54 10,38" fill="#d9c6af" stroke="#b9a48b" strokeWidth="1.5" />
        {/* Herringbone paver lines */}
        <path
          d="M25,30 L55,46 M32,26 L62,42 M18,34 L48,50 M25,46 L55,30 M18,42 L48,26 M32,50 L62,34"
          stroke="#b39c82"
          strokeWidth="1.15"
          opacity="0.85"
        />
      </svg>
    );
  }
  // dirt_path
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full drop-shadow-sm" aria-hidden="true">
      <polygon points="10,36 40,52 40,65 10,49" fill="#9a6e47" />
      <polygon points="70,36 40,52 40,65 70,49" fill="#7d5634" />
      <polygon points="40,20 70,36 40,52 10,36" fill="#c59767" stroke="#a6794d" strokeWidth="1.5" />
      {/* Grass edge specks & pebbles */}
      <circle cx="29" cy="35" r="2.2" fill="#9e734a" />
      <circle cx="48" cy="39" r="1.8" fill="#8b623c" />
      <circle cx="41" cy="31" r="1.5" fill="#d9b288" />
      <path d="M16,36 l3,-2 l2,3 M60,36 l-3,-2 l-2,3" stroke="#7aa854" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
};

const TERRAIN_IDS = new Set(['grass', 'concrete', 'paving', 'dirt_path']);

export const AssetThumbnail: React.FC<AssetThumbnailProps> = ({ id, label, fallbackIcon = '📦' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (TERRAIN_IDS.has(id)) {
    return (
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg p-1">
        <TerrainIsoSvg tileId={id} />
      </div>
    );
  }

  if (!imgFailed) {
    return (
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg p-1">
        <img
          src={`/thumbnails/assets/${id}.png`}
          alt={label}
          loading="lazy"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain drop-shadow-[0_2px_3px_rgba(74,59,44,0.22)]"
        />
      </div>
    );
  }

  return (
    <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-[#f2e8d7]/70 text-2xl">
      <span aria-hidden="true">{fallbackIcon}</span>
    </div>
  );
};
