import React from 'react';
import { FurnitureType } from '../../types/architecture';

interface FurnitureThumbnailProps {
  type: FurnitureType | string;
  color: string;
  size?: number;
}

/**
 * Renders a crisp, cozy miniature demo illustration for every buildable object
 * in the Decorate menu and Shop catalog (zero WebGL overhead, sharp at 1440p).
 */
export const FurnitureThumbnail: React.FC<FurnitureThumbnailProps> = ({
  type,
  color,
  size = 44,
}) => {
  const brass = '#d4a037';
  const wood = '#9c6e49';
  const cream = '#faf4ea';
  const ink = '#3c2f2f';

  const renderShape = () => {
    switch (type) {
      // === COUCHES & SEATING ===
      case 'sofa':
      case 'loveseat': {
        const isLove = type === 'loveseat';
        return (
          <g>
            {/* Legs */}
            <rect x={isLove ? 14 : 10} y="44" width="3" height="6" rx="1" fill={isLove ? brass : wood} />
            <rect x={isLove ? 47 : 51} y="44" width="3" height="6" rx="1" fill={isLove ? brass : wood} />
            {/* Backrest */}
            <rect x={isLove ? 12 : 8} y="18" width={isLove ? 40 : 48} height="16" rx="5" fill={color} stroke={ink} strokeOpacity="0.18" strokeWidth="1.2" />
            {/* Seat cushions */}
            <rect x={isLove ? 12 : 8} y="32" width={isLove ? 40 : 48} height="12" rx="3.5" fill={color} stroke={ink} strokeOpacity="0.22" strokeWidth="1.2" />
            {/* Cushion divider lines */}
            <line x1="32" y1="20" x2="32" y2="44" stroke={ink} strokeOpacity="0.16" strokeWidth="1.2" />
            {!isLove && (
              <>
                <line x1="22" y1="32" x2="22" y2="44" stroke={ink} strokeOpacity="0.14" strokeWidth="1" />
                <line x1="42" y1="32" x2="42" y2="44" stroke={ink} strokeOpacity="0.14" strokeWidth="1" />
              </>
            )}
            {/* Armrests */}
            <rect x={isLove ? 10 : 6} y="26" width="7" height="18" rx="3" fill={color} stroke={ink} strokeOpacity="0.24" strokeWidth="1.2" />
            <rect x={isLove ? 47 : 51} y="26" width="7" height="18" rx="3" fill={color} stroke={ink} strokeOpacity="0.24" strokeWidth="1.2" />
            {/* Cozy throw pillows */}
            <rect x={isLove ? 17 : 14} y="24" width="7" height="7" rx="2" fill={cream} transform="rotate(-10 20 27)" />
            <rect x={isLove ? 40 : 43} y="24" width="7" height="7" rx="2" fill="#f2d388" transform="rotate(10 46 27)" />
          </g>
        );
      }

      case 'sectional':
        return (
          <g>
            <rect x="8" y="16" width="46" height="14" rx="4" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="8" y="28" width="46" height="12" rx="3" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="8" y="28" width="16" height="22" rx="3.5" fill={color} stroke={ink} strokeOpacity="0.24" />
            <rect x="13" y="21" width="7" height="7" rx="2" fill={cream} />
            <rect x="38" y="21" width="7" height="7" rx="2" fill="#e894a6" />
          </g>
        );

      case 'accentchair':
      case 'rocker':
      case 'officechair':
        return (
          <g>
            {type === 'rocker' && (
              <path d="M14 48 Q32 56 50 48" fill="none" stroke={wood} strokeWidth="2.8" strokeLinecap="round" />
            )}
            {type === 'officechair' ? (
              <>
                <line x1="32" y1="40" x2="32" y2="50" stroke="#475569" strokeWidth="3" />
                <line x1="20" y1="50" x2="44" y2="50" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
              </>
            ) : (
              <>
                <line x1="20" y1="41" x2="18" y2="50" stroke={wood} strokeWidth="2.6" strokeLinecap="round" />
                <line x1="44" y1="41" x2="46" y2="50" stroke={wood} strokeWidth="2.6" strokeLinecap="round" />
              </>
            )}
            <rect x="18" y="16" width="28" height="18" rx="6" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="16" y="32" width="32" height="10" rx="4" fill={color} stroke={ink} strokeOpacity="0.25" />
            <rect x="24" y="22" width="16" height="9" rx="3" fill={cream} fillOpacity="0.55" />
          </g>
        );

      case 'barstool':
        return (
          <g>
            <line x1="22" y1="24" x2="18" y2="52" stroke={wood} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="42" y1="24" x2="46" y2="52" stroke={wood} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="20" y1="40" x2="44" y2="40" stroke={wood} strokeWidth="2" />
            <ellipse cx="32" cy="22" rx="14" ry="5" fill={color} stroke={ink} strokeOpacity="0.22" />
          </g>
        );

      case 'parkbench':
        return (
          <g>
            <rect x="12" y="40" width="3" height="11" fill="#3b4252" />
            <rect x="49" y="40" width="3" height="11" fill="#3b4252" />
            <rect x="8" y="20" width="48" height="5" rx="1.5" fill={color} />
            <rect x="8" y="27" width="48" height="5" rx="1.5" fill={color} />
            <rect x="7" y="35" width="50" height="6" rx="2" fill={color} stroke={ink} strokeOpacity="0.2" />
          </g>
        );

      // === BEDS & LOFTS ===
      case 'daybed':
        return (
          <g>
            <rect x="10" y="44" width="2.8" height="7" fill={brass} />
            <rect x="51" y="44" width="2.8" height="7" fill={brass} />
            <rect x="8" y="20" width="48" height="14" rx="4" fill={color} stroke={ink} strokeOpacity="0.18" />
            <rect x="8" y="32" width="48" height="11" rx="3" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="8" y="41" width="48" height="3.5" rx="1" fill={brass} />
            <rect x="11" y="26" width="8" height="9" rx="4" fill={cream} />
            <rect x="45" y="26" width="8" height="9" rx="4" fill={cream} />
            <rect x="25" y="25" width="14" height="8" rx="2.5" fill="#f2d388" />
          </g>
        );

      case 'murphybed':
        return (
          <g>
            {/* Tall Walnut Built-in Cabinet */}
            <rect x="12" y="8" width="40" height="34" rx="3" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="17" y="13" width="30" height="22" rx="2" fill={cream} />
            {/* Brass Sconces */}
            <circle cx="21" cy="19" r="2.8" fill="#ffd166" stroke={brass} strokeWidth="1.2" />
            <circle cx="43" cy="19" r="2.8" fill="#ffd166" stroke={brass} strokeWidth="1.2" />
            {/* Fold-down Mattress */}
            <rect x="15" y="35" width="34" height="16" rx="3" fill="#9ab4c7" stroke={ink} strokeOpacity="0.2" />
            <rect x="18" y="31" width="12" height="6" rx="2" fill="#ffffff" />
            <rect x="34" y="31" width="12" height="6" rx="2" fill="#ffffff" />
          </g>
        );

      case 'bed':
      case 'twinbed': {
        const isTwin = type === 'twinbed';
        return (
          <g>
            <rect x={isTwin ? 16 : 9} y="16" width={isTwin ? 32 : 46} height="14" rx="3" fill={wood} />
            <rect x={isTwin ? 14 : 7} y="28" width={isTwin ? 36 : 50} height="18" rx="3.5" fill={cream} stroke={ink} strokeOpacity="0.2" />
            <rect x={isTwin ? 14 : 7} y="34" width={isTwin ? 36 : 50} height="12" rx="2.5" fill={color} />
            <rect x={isTwin ? 22 : 12} y="25" width={isTwin ? 20 : 17} height="7" rx="2.5" fill="#ffffff" stroke={ink} strokeOpacity="0.14" />
            {!isTwin && <rect x="35" y="25" width="17" height="7" rx="2.5" fill="#ffffff" stroke={ink} strokeOpacity="0.14" />}
            <rect x={isTwin ? 15 : 9} y="46" width="3.5" height="6" fill={wood} />
            <rect x={isTwin ? 45 : 51} y="46" width="3.5" height="6" fill={wood} />
          </g>
        );
      }

      case 'bunkbed':
      case 'loftdeck':
        return (
          <g>
            <rect x="10" y="10" width="3.5" height="44" fill={wood} />
            <rect x="50" y="10" width="3.5" height="44" fill={wood} />
            <rect x="12" y="20" width="40" height="7" rx="2" fill={color} />
            <rect x="12" y="38" width="40" height="8" rx="2" fill={type === 'bunkbed' ? '#9ab4c7' : wood} />
            {/* Ladder */}
            <line x1="42" y1="20" x2="42" y2="52" stroke={wood} strokeWidth="2" />
            <line x1="48" y1="20" x2="48" y2="52" stroke={wood} strokeWidth="2" />
            <line x1="42" y1="28" x2="48" y2="28" stroke={wood} strokeWidth="1.8" />
            <line x1="42" y1="36" x2="48" y2="36" stroke={wood} strokeWidth="1.8" />
            <line x1="42" y1="44" x2="48" y2="44" stroke={wood} strokeWidth="1.8" />
          </g>
        );

      // === TABLES, BISTRO & VANITY ===
      case 'bistrotable':
        return (
          <g>
            {/* Left & Right petite chairs */}
            <rect x="7" y="28" width="10" height="18" rx="2" fill="#6b8e82" />
            <rect x="47" y="28" width="10" height="18" rx="2" fill="#6b8e82" />
            {/* Brass pedestal */}
            <rect x="30.5" y="28" width="3" height="20" fill={brass} />
            <ellipse cx="32" cy="49" rx="8" ry="2.5" fill={brass} />
            {/* Marble tabletop */}
            <ellipse cx="32" cy="27" rx="15" ry="5" fill={cream} stroke={brass} strokeWidth="1.3" />
            {/* Flower bud centerpiece */}
            <rect x="30.5" y="19" width="3" height="6" rx="1" fill={brass} />
            <circle cx="32" cy="17" r="3.5" fill="#e894a6" />
          </g>
        );

      case 'dining':
      case 'table':
      case 'desk':
      case 'studydesk':
        return (
          <g>
            <rect x="14" y="28" width="3.5" height="22" fill={wood} />
            <rect x="46" y="28" width="3.5" height="22" fill={wood} />
            <rect x="9" y="22" width="46" height="7" rx="2.5" fill={color} stroke={ink} strokeOpacity="0.22" />
            {(type === 'desk' || type === 'studydesk') && (
              <rect x="38" y="29" width="12" height="14" rx="1.5" fill={color} stroke={ink} strokeOpacity="0.2" />
            )}
            {type === 'dining' && (
              <>
                <rect x="19" y="14" width="9" height="8" rx="2" fill={wood} fillOpacity="0.7" />
                <rect x="36" y="14" width="9" height="8" rx="2" fill={wood} fillOpacity="0.7" />
              </>
            )}
          </g>
        );

      case 'vanity':
        return (
          <g>
            {/* Arched gold mirror */}
            <circle cx="32" cy="20" r="10" fill="#d8ecfa" stroke={brass} strokeWidth="2.6" />
            {/* Vanity desk */}
            <rect x="12" y="31" width="40" height="7" rx="2" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="11" y="29" width="42" height="3" rx="1" fill={cream} />
            <line x1="15" y1="38" x2="15" y2="51" stroke={brass} strokeWidth="2.2" />
            <line x1="49" y1="38" x2="49" y2="51" stroke={brass} strokeWidth="2.2" />
            {/* Velvet ottoman */}
            <rect x="25" y="42" width="14" height="10" rx="4" fill="#d89aa4" />
          </g>
        );

      // === KITCHEN & BATHROOM ===
      case 'compactkitchen':
      case 'counter':
        return (
          <g>
            <rect x="8" y="24" width="48" height="26" rx="2.5" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="7" y="21" width="50" height="4.5" rx="1.5" fill={cream} stroke={ink} strokeOpacity="0.16" />
            {/* Mini-fridge door on left */}
            <rect x="11" y="27" width="15" height="20" rx="1.5" fill={cream} />
            {/* Cooktop / Sink accents */}
            <rect x="12" y="18" width="14" height="3" rx="1" fill="#1e293b" />
            <path d="M44 21 L44 13 Q44 10 40 10 L38 10" fill="none" stroke={brass} strokeWidth="2.2" strokeLinecap="round" />
            <rect x="34" y="32" width="14" height="2" rx="1" fill={brass} />
          </g>
        );

      case 'fridge':
        return (
          <g>
            <rect x="17" y="9" width="30" height="44" rx="5" fill={color} stroke={ink} strokeOpacity="0.22" />
            <line x1="17" y1="25" x2="47" y2="25" stroke={ink} strokeOpacity="0.2" strokeWidth="1.5" />
            <rect x="41" y="15" width="2.4" height="7" rx="1" fill="#e2e8f0" />
            <rect x="41" y="29" width="2.4" height="10" rx="1" fill="#e2e8f0" />
          </g>
        );

      case 'stove':
      case 'washer':
        return (
          <g>
            <rect x="14" y="16" width="36" height="36" rx="3" fill={color} stroke={ink} strokeOpacity="0.22" />
            {type === 'washer' ? (
              <circle cx="32" cy="36" r="10" fill="#bae6fd" stroke="#64748b" strokeWidth="3" />
            ) : (
              <>
                <rect x="19" y="28" width="26" height="18" rx="2" fill="#334155" />
                <circle cx="22" cy="21" r="2.2" fill="#475569" />
                <circle cx="32" cy="21" r="2.2" fill="#475569" />
                <circle cx="42" cy="21" r="2.2" fill="#475569" />
              </>
            )}
          </g>
        );

      case 'clawfootmini':
      case 'bathtub':
        return (
          <g>
            <rect x="10" y="25" width="44" height="18" rx="7" fill={color} stroke={ink} strokeOpacity="0.22" />
            <ellipse cx="32" cy="26" rx="18" ry="3.5" fill="#93d8f0" />
            <circle cx="17" cy="45" r="3" fill={type === 'clawfootmini' ? brass : '#cbd5e1'} />
            <circle cx="47" cy="45" r="3" fill={type === 'clawfootmini' ? brass : '#cbd5e1'} />
            <path d="M51 26 L51 15 Q51 12 47 12" fill="none" stroke={brass} strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );

      case 'shower':
        return (
          <g>
            <rect x="16" y="10" width="32" height="42" rx="2" fill="#dff4ea" stroke="#94a3b8" strokeWidth="2" />
            <path d="M22 14 L22 18 L28 18" fill="none" stroke="#64748b" strokeWidth="2.2" />
            <line x1="27" y1="22" x2="31" y2="30" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2 2" />
            <line x1="33" y1="22" x2="37" y2="30" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2 2" />
          </g>
        );

      case 'bsink':
      case 'toilet':
        return (
          <g>
            {type === 'toilet' ? (
              <>
                <rect x="22" y="12" width="20" height="16" rx="3" fill={color} stroke={ink} strokeOpacity="0.22" />
                <ellipse cx="32" cy="34" rx="12" ry="7" fill={color} stroke={ink} strokeOpacity="0.22" />
                <rect x="26" y="39" width="12" height="12" rx="2" fill={color} stroke={ink} strokeOpacity="0.22" />
              </>
            ) : (
              <>
                <rect x="16" y="28" width="32" height="22" rx="2" fill={wood} />
                <rect x="14" y="24" width="36" height="5" rx="2" fill={color} stroke={ink} strokeOpacity="0.2" />
                <path d="M32 24 L32 16 Q32 14 29 14" fill="none" stroke="#94a3b8" strokeWidth="2.2" />
              </>
            )}
          </g>
        );

      // === LIGHTING & LIVING ===
      case 'goldlamp':
      case 'lamp':
      case 'patiolight':
      case 'paperlantern':
        return (
          <g>
            <ellipse cx="32" cy="51" rx="9" ry="2.8" fill={type === 'goldlamp' ? cream : wood} />
            <line x1="32" y1="24" x2="32" y2="50" stroke={type === 'goldlamp' ? brass : '#475569'} strokeWidth="2.8" />
            <circle cx="32" cy="19" r="11" fill="#ffd166" fillOpacity="0.32" />
            {type === 'goldlamp' ? (
              <polygon points="32,9 40,19 32,29 24,19" fill="#fff7d6" stroke={brass} strokeWidth="1.5" />
            ) : (
              <polygon points="22,25 42,25 38,12 26,12" fill={color} stroke={ink} strokeOpacity="0.2" />
            )}
          </g>
        );

      case 'chandelier':
        return (
          <g>
            <line x1="32" y1="6" x2="32" y2="22" stroke={brass} strokeWidth="2.2" />
            <path d="M14 32 Q32 42 50 32" fill="none" stroke={brass} strokeWidth="2.4" />
            {[16, 32, 48].map((cx) => (
              <circle key={cx} cx={cx} cy="28" r="4.5" fill="#fff3b0" stroke={brass} strokeWidth="1.2" />
            ))}
          </g>
        );

      case 'fireplace':
        return (
          <g>
            <rect x="10" y="14" width="44" height="38" rx="2.5" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="7" y="12" width="50" height="5" rx="1.5" fill={wood} />
            <rect x="20" y="28" width="24" height="24" rx="3" fill="#2c241f" />
            <path d="M32 33 C27 40 27 47 32 49 C37 47 37 40 32 33 Z" fill="#f97316" />
            <path d="M32 39 C29 43 29 47 32 49 C35 47 35 43 32 39 Z" fill="#fde047" />
          </g>
        );

      case 'tvconsole':
        return (
          <g>
            <rect x="14" y="12" width="36" height="21" rx="2.5" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
            <rect x="29" y="33" width="6" height="4" fill="#334155" />
            <rect x="10" y="37" width="44" height="12" rx="2" fill={color} stroke={ink} strokeOpacity="0.2" />
          </g>
        );

      case 'mirror':
        return (
          <g>
            <ellipse cx="32" cy="31" rx="14" ry="20" fill="#d8ecfa" stroke={color} strokeWidth="3.5" />
            <line x1="25" y1="22" x2="31" y2="16" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        );

      case 'rug':
      case 'roundrug':
        return type === 'roundrug' ? (
          <g>
            <circle cx="32" cy="32" r="21" fill={color} stroke={ink} strokeOpacity="0.18" strokeWidth="1.5" />
            <circle cx="32" cy="32" r="14" fill="none" stroke={cream} strokeWidth="2.2" strokeDasharray="4 3" />
          </g>
        ) : (
          <g>
            <rect x="8" y="16" width="48" height="32" rx="3" fill={color} stroke={ink} strokeOpacity="0.18" strokeWidth="1.5" />
            <rect x="13" y="21" width="38" height="22" rx="1.5" fill="none" stroke={cream} strokeWidth="2" />
          </g>
        );

      case 'curtains':
        return (
          <g>
            <line x1="10" y1="12" x2="54" y2="12" stroke={wood} strokeWidth="3" strokeLinecap="round" />
            <path d="M14 14 Q22 30 16 52 L11 52 L11 14 Z" fill={color} stroke={ink} strokeOpacity="0.2" />
            <path d="M50 14 Q42 30 48 52 L53 52 L53 14 Z" fill={color} stroke={ink} strokeOpacity="0.2" />
          </g>
        );

      // === STORAGE & BOOKCASES ===
      case 'bookshelf':
      case 'bookcasebooks':
        return (
          <g>
            <rect x="14" y="10" width="36" height="44" rx="2.5" fill={color} stroke={ink} strokeOpacity="0.22" />
            {[20, 32, 44].map((y) => (
              <g key={y}>
                <line x1="16" y1={y} x2="48" y2={y} stroke={ink} strokeOpacity="0.25" strokeWidth="1.8" />
                <rect x="18" y={y - 8} width="5" height="7" fill="#c8714e" />
                <rect x="24" y={y - 7} width="5" height="6" fill="#5c7c66" />
                <rect x="30" y={y - 9} width="5" height="8" fill="#486581" />
                <rect x="37" y={y - 7} width="6" height="6" fill="#e6b85c" />
              </g>
            ))}
          </g>
        );

      case 'wardrobe':
      case 'shortcloset':
      case 'dresser':
      case 'nightstand':
        return (
          <g>
            <rect
              x={type === 'nightstand' ? 18 : 13}
              y={type === 'wardrobe' ? 10 : 20}
              width={type === 'nightstand' ? 28 : 38}
              height={type === 'wardrobe' ? 42 : 30}
              rx="2.5"
              fill={color}
              stroke={ink}
              strokeOpacity="0.22"
            />
            {type === 'wardrobe' ? (
              <>
                <line x1="32" y1="10" x2="32" y2="52" stroke={ink} strokeOpacity="0.25" strokeWidth="1.5" />
                <circle cx="29" cy="31" r="1.8" fill={brass} />
                <circle cx="35" cy="31" r="1.8" fill={brass} />
              </>
            ) : (
              <>
                <line x1="18" y1="30" x2="46" y2="30" stroke={ink} strokeOpacity="0.2" strokeWidth="1.5" />
                <line x1="18" y1="40" x2="46" y2="40" stroke={ink} strokeOpacity="0.2" strokeWidth="1.5" />
                <circle cx="32" cy="25" r="1.6" fill={brass} />
                <circle cx="32" cy="35" r="1.6" fill={brass} />
                <circle cx="32" cy="45" r="1.6" fill={brass} />
              </>
            )}
          </g>
        );

      // === TREES, GARDEN & FENCES ===
      case 'mapletree':
      case 'birchtree':
      case 'sakuratree':
      case 'bamboo':
        return (
          <g>
            <rect x="29" y="34" width="6" height="18" rx="1.5" fill={type === 'birchtree' ? '#e2e8f0' : wood} />
            <circle cx="32" cy="22" r="14" fill={color} />
            <circle cx="22" cy="28" r="9" fill={color} />
            <circle cx="42" cy="28" r="9" fill={color} />
          </g>
        );

      case 'plant':
      case 'planter':
      case 'flowerbush':
      case 'flowerclump':
        return (
          <g>
            <polygon points="22,34 42,34 39,50 25,50" fill="#c8714e" />
            <circle cx="32" cy="24" r="11" fill="#639360" />
            <circle cx="26" cy="21" r="3.5" fill={color} />
            <circle cx="37" cy="20" r="3.5" fill={color} />
            <circle cx="32" cy="27" r="3" fill="#f4d35e" />
          </g>
        );

      case 'picketfence':
      case 'fence':
        return (
          <g>
            <rect x="8" y="26" width="48" height="3.5" fill={color} />
            <rect x="8" y="39" width="48" height="3.5" fill={color} />
            {[12, 22, 32, 42, 52].map((x) => (
              <polygon
                key={x}
                points={`${x - 3},50 ${x - 3},20 ${x},14 ${x + 3},20 ${x + 3},50`}
                fill={color}
                stroke={ink}
                strokeOpacity="0.18"
              />
            ))}
          </g>
        );

      case 'walkway':
        return (
          <g>
            <rect x="14" y="10" width="36" height="12" rx="3" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="14" y="26" width="36" height="12" rx="3" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="14" y="42" width="36" height="12" rx="3" fill={color} stroke={ink} strokeOpacity="0.2" />
          </g>
        );

      // === STREET & SIGNS ===
      case 'stopsign':
      case 'yieldsign':
      case 'noparkingsign':
        return (
          <g>
            <rect x="30.5" y="28" width="3" height="25" fill="#94a3b8" />
            {type === 'stopsign' ? (
              <polygon points="24,10 40,10 47,17 47,29 40,36 24,36 17,29 17,17" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
            ) : type === 'yieldsign' ? (
              <polygon points="32,10 48,36 16,36" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
            ) : (
              <rect x="20" y="10" width="24" height="26" rx="3" fill="#ffffff" stroke="#dc2626" strokeWidth="2.5" />
            )}
          </g>
        );

      case 'streetlight':
      case 'doublestreetlight':
        return (
          <g>
            <rect x="30.5" y="14" width="3" height="39" fill="#3b4252" />
            <line x1="32" y1="16" x2="46" y2="16" stroke="#3b4252" strokeWidth="2.5" />
            <circle cx="46" cy="19" r="4.5" fill="#ffd166" />
            {type === 'doublestreetlight' && (
              <>
                <line x1="32" y1="16" x2="18" y2="16" stroke="#3b4252" strokeWidth="2.5" />
                <circle cx="18" cy="19" r="4.5" fill="#ffd166" />
              </>
            )}
          </g>
        );

      case 'mailbox':
        return (
          <g>
            <rect x="30" y="30" width="4" height="22" fill={wood} />
            <rect x="18" y="16" width="28" height="16" rx="7" fill={color} stroke={ink} strokeOpacity="0.22" />
            <rect x="36" y="12" width="3" height="10" fill="#dc2626" />
          </g>
        );

      case 'firehydrant':
        return (
          <g>
            <rect x="24" y="20" width="16" height="28" rx="4" fill="#dc2626" />
            <circle cx="32" cy="18" r="8" fill="#dc2626" />
            <rect x="18" y="27" width="28" height="6" rx="2" fill="#b91c1c" />
          </g>
        );

      // === FOOD, PETS & DEFAULT ===
      case 'cake':
      case 'cupcake':
      case 'donut':
      case 'milkshake':
      case 'icecream':
      case 'burger':
      case 'ramen':
      case 'sushi':
      case 'dango':
        return (
          <g>
            <ellipse cx="32" cy="46" rx="18" ry="5" fill={cream} stroke={ink} strokeOpacity="0.18" />
            <rect x="18" y="26" width="28" height="18" rx="6" fill={color} stroke={ink} strokeOpacity="0.18" />
            <path d="M18 30 Q25 36 32 30 Q39 36 46 30" fill="none" stroke={cream} strokeWidth="4" strokeLinecap="round" />
            <circle cx="32" cy="22" r="4" fill="#e11d48" />
          </g>
        );

      case 'pug':
      case 'horse':
      case 'llama':
      case 'sheep':
      case 'pig':
      case 'cow':
      case 'zebra':
        return (
          <g>
            <ellipse cx="32" cy="36" rx="15" ry="10" fill={color} stroke={ink} strokeOpacity="0.2" />
            <circle cx="44" cy="24" r="8.5" fill={color} stroke={ink} strokeOpacity="0.2" />
            <circle cx="47" cy="23" r="1.5" fill={ink} />
            <rect x="21" y="42" width="4" height="9" rx="1.5" fill={color} />
            <rect x="37" y="42" width="4" height="9" rx="1.5" fill={color} />
          </g>
        );

      // === WALL FIXTURES & ARCHITECTURAL DETAILS ===
      case 'lightswitch':
        return (
          <g>
            <rect x="21" y="13" width="22" height="36" rx="3" fill={cream} stroke={ink} strokeOpacity="0.25" strokeWidth="1.5" />
            <rect x="28" y="23" width="8" height="16" rx="1.5" fill="#e5ddd0" stroke={ink} strokeOpacity="0.2" />
            <rect x="30" y="25" width="4" height="7" rx="1" fill="#fffaf2" stroke={ink} strokeOpacity="0.35" />
            <circle cx="32" cy="17" r="1.2" fill="#b0a496" />
            <circle cx="32" cy="45" r="1.2" fill="#b0a496" />
          </g>
        );
      case 'outlet':
        return (
          <g>
            <rect x="21" y="13" width="22" height="36" rx="3" fill={cream} stroke={ink} strokeOpacity="0.25" strokeWidth="1.5" />
            {[22, 37].map((cy) => (
              <g key={cy}>
                <rect x="25" y={cy - 4} width="14" height="9" rx="2" fill="#e5ddd0" />
                <rect x="28" y={cy - 2} width="1.8" height="4" fill={ink} />
                <rect x="34" y={cy - 2} width="1.8" height="4" fill={ink} />
                <circle cx="32" cy={cy + 3.2} r="1.2" fill={ink} />
              </g>
            ))}
          </g>
        );
      case 'thermostat':
        return (
          <g>
            <circle cx="32" cy="31" r="15" fill="#d8d4ce" stroke={ink} strokeOpacity="0.25" strokeWidth="1.5" />
            <circle cx="32" cy="31" r="11" fill="#1f2937" />
            <text x="32" y="34" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#38bdf8">72°</text>
          </g>
        );
      case 'wallclock':
        return (
          <g>
            <circle cx="32" cy="31" r="16" fill={cream} stroke={brass} strokeWidth="3.5" />
            <line x1="32" y1="31" x2="32" y2="20" stroke={ink} strokeWidth="2" strokeLinecap="round" />
            <line x1="32" y1="31" x2="40" y2="31" stroke={ink} strokeWidth="2" strokeLinecap="round" />
            <circle cx="32" cy="31" r="2" fill={brass} />
          </g>
        );
      case 'framedart':
      case 'chalkboard':
        return (
          <g>
            <rect x="12" y="16" width="40" height="30" rx="2.5" fill={type === 'chalkboard' ? wood : '#8a5a3c'} stroke={ink} strokeOpacity="0.25" strokeWidth="1.5" />
            <rect x="16" y="20" width="32" height="22" rx="1" fill={type === 'chalkboard' ? '#2b3330' : color} />
            {type === 'framedart' && <circle cx="38" cy="26" r="3.5" fill="#f6d58e" />}
          </g>
        );
      case 'wallshelf':
        return (
          <g>
            <rect x="10" y="26" width="44" height="6" rx="2" fill={color} stroke={ink} strokeOpacity="0.22" />
            <path d="M18 32 L18 42 M18 35 L25 32 M46 32 L46 42 M46 35 L39 32" stroke={brass} strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'wallsconce':
        return (
          <g>
            <circle cx="32" cy="39" r="5" fill={brass} />
            <path d="M23 30 L27 16 L37 16 L41 30 Z" fill="#fff5dd" stroke={brass} strokeWidth="1.5" />
            <circle cx="32" cy="24" r="4" fill="#ffd166" fillOpacity="0.5" />
          </g>
        );
      case 'coathooks':
      case 'towelrack':
        return (
          <g>
            <rect x="11" y="22" width="42" height="7" rx="2" fill={type === 'towelrack' ? brass : color} />
            {type === 'towelrack' ? (
              <rect x="20" y="27" width="24" height="19" rx="2.5" fill={color} stroke={ink} strokeOpacity="0.2" />
            ) : (
              [18, 27, 37, 46].map((hx) => <circle key={hx} cx={hx} cy="31" r="2.3" fill={brass} />)
            )}
          </g>
        );

      // === TINY TABLETOP & NOOK ITEMS ===
      case 'coffeemaker':
      case 'toaster':
      case 'minifridge':
        return (
          <g>
            <rect x="18" y="16" width="28" height="32" rx="4" fill={color} stroke={ink} strokeOpacity="0.22" strokeWidth="1.5" />
            {type === 'coffeemaker' && <rect x="24" y="30" width="14" height="14" rx="2" fill="#3c2415" />}
            {type === 'toaster' && <rect x="22" y="11" width="20" height="7" rx="2" fill="#d49b57" />}
            {type === 'minifridge' && <rect x="39" y="22" width="3" height="10" rx="1" fill="#e2e8f0" />}
          </g>
        );
      case 'succulent':
      case 'flowervase':
        return (
          <g>
            <path d="M23 32 L41 32 L38 48 L26 48 Z" fill={type === 'succulent' ? '#c8714e' : cream} stroke={ink} strokeOpacity="0.2" />
            <circle cx="32" cy="24" r="8" fill={type === 'succulent' ? '#6b9e78' : color} />
            {type === 'flowervase' && <circle cx="26" cy="27" r="5" fill="#f2d388" />}
          </g>
        );
      case 'desklamp':
      case 'candle':
      case 'alarmclock':
      case 'bookstack':
        return (
          <g>
            <rect x="18" y="22" width="28" height="24" rx="5" fill={color} stroke={ink} strokeOpacity="0.2" strokeWidth="1.4" />
            {type === 'candle' && <ellipse cx="32" cy="17" rx="3.5" ry="6" fill="#ffcf5c" />}
            {type === 'alarmclock' && <circle cx="32" cy="34" r="8" fill={cream} />}
            {type === 'bookstack' && (
              <>
                <rect x="16" y="37" width="32" height="7" rx="1.5" fill="#c8714e" />
                <rect x="18" y="29" width="30" height="7" rx="1.5" fill="#5c7c66" />
                <rect x="17" y="21" width="28" height="7" rx="1.5" fill="#486581" />
              </>
            )}
          </g>
        );
      case 'pouf':
      case 'petbed':
        return (
          <g>
            <ellipse cx="32" cy="35" rx="18" ry="11" fill={color} stroke={ink} strokeOpacity="0.2" strokeWidth="1.5" />
            {type === 'petbed' && <ellipse cx="32" cy="34" rx="12" ry="7" fill="#fff8ee" />}
          </g>
        );
      case 'sidetable':
      case 'shoerack':
      case 'stepstool':
      case 'laundrybasket':
      case 'coatstand':
        return (
          <g>
            <rect x="15" y="20" width="34" height="6" rx="2" fill={color} stroke={ink} strokeOpacity="0.2" />
            <rect x="18" y="26" width="4" height="22" rx="1" fill={wood} />
            <rect x="42" y="26" width="4" height="22" rx="1" fill={wood} />
            {type === 'shoerack' && <rect x="18" y="38" width="28" height="4" rx="1" fill="#b08968" />}
          </g>
        );

      default:
        return (
          <g>
            <rect x="16" y="18" width="32" height="28" rx="6" fill={color} stroke={ink} strokeOpacity="0.22" strokeWidth="1.5" />
            <rect x="22" y="24" width="20" height="10" rx="3" fill={cream} fillOpacity="0.65" />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className="shrink-0 select-none"
      aria-hidden="true"
    >
      {/* Subtle warm studio card backdrop */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#fffaf2" stroke="#eadcc8" strokeWidth="1.5" />
      {/* Soft floor shadow */}
      <ellipse cx="32" cy="52" rx="19" ry="4" fill="#3c2f2f" fillOpacity="0.1" />
      {renderShape()}
    </svg>
  );
};
