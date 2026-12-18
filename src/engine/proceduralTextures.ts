import * as THREE from 'three';

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

class ProceduralTextureLibrary {
  private cache = new Map<string, THREE.CanvasTexture>();

  private getOrBuild(key: string, builder: () => THREE.CanvasTexture): THREE.CanvasTexture {
    const existing = this.cache.get(key);
    if (existing) return existing;
    const tex = builder();
    this.cache.set(key, tex);
    return tex;
  }

  /** Warm pine lumber grain for 2x4 studs, headers, rafters */
  getLumberTexture(): THREE.CanvasTexture {
    return this.getOrBuild('lumber', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#deb98a';
          ctx.fillRect(0, 0, w, h);

          // Soft vertical grain streaks
          for (let i = 0; i < 60; i++) {
            const x = (i / 60) * w;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(150, 98, 48, 0.14)' : 'rgba(255, 240, 210, 0.12)';
            ctx.fillRect(x, 0, 2 + (i % 4), h);
          }

          // Subtle wood knots
          ctx.strokeStyle = 'rgba(130, 82, 38, 0.25)';
          ctx.lineWidth = 2;
          for (const [kx, ky, kr] of [
            [70, 90, 12],
            [190, 180, 10],
          ]) {
            ctx.beginPath();
            ctx.ellipse(kx, ky, kr * 0.6, kr * 1.4, 0.1, 0, Math.PI * 2);
            ctx.stroke();
          }
        },
        1,
        2
      )
    );
  }

  /** Warm oak staggered hardwood floor planks */
  getHardwoodTexture(): THREE.CanvasTexture {
    return this.getOrBuild('hardwood', () =>
      makeCanvasTexture(
        512,
        512,
        (ctx, w, h) => {
          ctx.fillStyle = '#d6b082';
          ctx.fillRect(0, 0, w, h);

          const rows = 8;
          const rowH = h / rows;
          const shades = ['#d9b487', '#cfa676', '#dec096', '#c99e6e', '#d5ae80'];

          for (let r = 0; r < rows; r++) {
            const y = r * rowH;
            const offset = (r % 2) * 128 + ((r * 53) % 90);
            for (let p = -1; p < 4; p++) {
              const x = p * 256 + offset;
              ctx.fillStyle = shades[(r * 3 + p + 10) % shades.length];
              ctx.fillRect(x, y, 254, rowH - 2);

              // Fine grain inside plank
              ctx.fillStyle = 'rgba(120, 78, 40, 0.08)';
              for (let g = 0; g < 5; g++) {
                ctx.fillRect(x + 4, y + 8 + g * 11, 246, 2);
              }
            }

            // Plank groove line
            ctx.fillStyle = 'rgba(92, 58, 30, 0.35)';
            ctx.fillRect(0, y + rowH - 2, w, 2);
          }
        },
        4,
        4
      )
    );
  }

  /** Realistic OSB (Oriented Strand Board) structural wood-flake sheathing */
  getOsbTexture(): THREE.CanvasTexture {
    return this.getOrBuild('osb', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#c8a36f';
          ctx.fillRect(0, 0, w, h);

          const flakeColors = ['#b68e58', '#d7b785', '#a9814c', '#dfc293', '#be9761'];
          let seed = 42;
          const rand = () => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
          };

          for (let i = 0; i < 320; i++) {
            const x = rand() * w;
            const y = rand() * h;
            const fw = 10 + rand() * 22;
            const fh = 4 + rand() * 9;
            const rot = (rand() - 0.5) * Math.PI;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.fillStyle = flakeColors[Math.floor(rand() * flakeColors.length)];
            ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            ctx.restore();
          }

          // Subtle 4x8 sheet grid markings
          ctx.strokeStyle = 'rgba(70, 50, 30, 0.22)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, w - 2, h - 2);
        },
        3,
        2
      )
    );
  }

  /** Horizontal overlapping clapboard siding shadow map (tints cleanly with material color) */
  getClapboardTexture(): THREE.CanvasTexture {
    return this.getOrBuild('clapboard', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);

          const boards = 8;
          const bh = h / boards;
          for (let i = 0; i < boards; i++) {
            const y = i * bh;
            const grad = ctx.createLinearGradient(0, y, 0, y + bh);
            grad.addColorStop(0, '#f4f4f4');
            grad.addColorStop(0.82, '#ffffff');
            grad.addColorStop(0.92, '#d8d8d8');
            grad.addColorStop(1, '#bdbdbd');
            ctx.fillStyle = grad;
            ctx.fillRect(0, y, w, bh);
          }
        },
        2,
        2
      )
    );
  }

  /** Architectural overlapping roof shingles (tints cleanly with roof color) */
  getShingleTexture(): THREE.CanvasTexture {
    return this.getOrBuild('shingle', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#eaeaea';
          ctx.fillRect(0, 0, w, h);

          const rows = 8;
          const cols = 4;
          const rh = h / rows;
          const cw = w / cols;

          for (let r = 0; r < rows; r++) {
            const offset = (r % 2) * (cw / 2);
            for (let c = -1; c <= cols; c++) {
              const x = c * cw + offset;
              const y = r * rh;
              const shade = 215 + ((r * 17 + c * 31 + 100) % 30);
              ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
              ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
            }
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(0, (r + 1) * rh - 2, w, 2);
          }
        },
        4,
        4
      )
    );
  }

  /** Speckled poured concrete slab */
  getConcreteTexture(): THREE.CanvasTexture {
    return this.getOrBuild('concrete', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#c8c3ba';
          ctx.fillRect(0, 0, w, h);

          let seed = 1337;
          const rand = () => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
          };

          for (let i = 0; i < 650; i++) {
            const x = rand() * w;
            const y = rand() * h;
            const s = 1 + rand() * 3;
            ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(80,75,70,0.12)';
            ctx.fillRect(x, y, s, s);
          }
        },
        5,
        5
      )
    );
  }

  /** Cozy sunlit grass lawn */
  getLawnTexture(): THREE.CanvasTexture {
    return this.getOrBuild('lawn', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#9ec086';
          ctx.fillRect(0, 0, w, h);

          let seed = 99;
          const rand = () => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
          };

          for (let i = 0; i < 900; i++) {
            const x = rand() * w;
            const y = rand() * h;
            ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 175, 105, 0.28)' : 'rgba(182, 212, 145, 0.22)';
            ctx.fillRect(x, y, 3, 5);
          }
        },
        18,
        18
      )
    );
  }

  /** PBR Grayscale Bump Map for Horizontal Clapboard Siding Relief */
  getClapboardBump(): THREE.CanvasTexture {
    return this.getOrBuild('clapboard_bump', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          const boards = 8;
          const bh = h / boards;
          for (let i = 0; i < boards; i++) {
            const y = i * bh;
            const grad = ctx.createLinearGradient(0, y, 0, y + bh);
            grad.addColorStop(0, '#404040');
            grad.addColorStop(0.88, '#ffffff');
            grad.addColorStop(0.94, '#181818');
            grad.addColorStop(1, '#101010');
            ctx.fillStyle = grad;
            ctx.fillRect(0, y, w, bh);
          }
        },
        2,
        2
      )
    );
  }

  /** PBR Grayscale Bump Map for Roof Shingle Overlapping Tabs */
  getShingleBump(): THREE.CanvasTexture {
    return this.getOrBuild('shingle_bump', () =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#202020';
          ctx.fillRect(0, 0, w, h);
          const rows = 8;
          const cols = 4;
          const rh = h / rows;
          const cw = w / cols;
          for (let r = 0; r < rows; r++) {
            const offset = (r % 2) * (cw / 2);
            for (let c = -1; c <= cols; c++) {
              ctx.fillStyle = '#d8d8d8';
              ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
            }
          }
        },
        4,
        4
      )
    );
  }

  /** PBR Grayscale Bump Map for Hardwood Plank Grooves */
  getHardwoodBump(): THREE.CanvasTexture {
    return this.getOrBuild('hardwood_bump', () =>
      makeCanvasTexture(
        512,
        512,
        (ctx, w, h) => {
          ctx.fillStyle = '#e0e0e0';
          ctx.fillRect(0, 0, w, h);
          const rows = 8;
          const rowH = h / rows;
          ctx.fillStyle = '#202020';
          for (let r = 0; r < rows; r++) {
            const y = r * rowH;
            ctx.fillRect(0, y + rowH - 3, w, 3);
            const offset = (r % 2) * 128 + ((r * 53) % 90);
            for (let p = -1; p < 4; p++) {
              ctx.fillRect(p * 256 + offset, y, 2, rowH);
            }
          }
        },
        4,
        4
      )
    );
  }
}

export const textureLib = new ProceduralTextureLibrary();
