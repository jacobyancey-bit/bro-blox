/**
 * Node file access for vitest files without pulling @types/node into the browser tsconfig.
 * Only test files import this.
 */
export interface NodeFs {
  existsSync: (p: string) => boolean;
  readFileSync: { (p: string): Uint8Array; (p: string, enc: string): string };
  writeFileSync: (p: string, data: Uint8Array | string) => void;
  mkdirSync: (p: string, opts: { recursive: true }) => void;
  statSync: (p: string) => { size: number };
}
export interface NodePath {
  join: (...parts: string[]) => string;
}

export async function loadNodeFs(): Promise<{ fs: NodeFs; path: NodePath; root: string }> {
  const fsMod = 'node:fs';
  const pathMod = 'node:path';
  const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFs;
  const path = (await import(/* @vite-ignore */ pathMod)) as NodePath;
  const root = nodeProcess()?.cwd() ?? '.';
  return { fs, path, root };
}

export function nodeEnv(name: string): string | undefined {
  return nodeProcess()?.env[name];
}

function nodeProcess(): { cwd: () => string; env: Record<string, string | undefined> } | undefined {
  return (globalThis as unknown as { process?: { cwd: () => string; env: Record<string, string | undefined> } })
    .process;
}

/**
 * Decodes the shipped heightmap and installs it as the live terrain (what the game does at
 * startup), then the shipped splat map when it exists and `withSplat` is left on.
 */
export async function installShippedHeightmap(withSplat = true): Promise<void> {
  const { decodePng } = await import('../world/heightmapPng');
  const { codesToHeights, checkHeightmapMeta, splatPngToRgba } = await import('../world/heightmapFormat');
  const { installHeightmap, installSplatMap } = await import('../world/terrain');
  const { fs, path, root } = await loadNodeFs();
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'public', 'terrain', 'maple_creek.json'), 'utf8'));
  const png = await decodePng(fs.readFileSync(path.join(root, 'public', 'terrain', 'maple_creek_height.png')));
  checkHeightmapMeta(meta, png.width, png.height);
  installHeightmap(codesToHeights(png.values, meta), 'heightmap');
  const splatPath = path.join(root, 'public', 'terrain', 'maple_creek_splat.png');
  if (withSplat && fs.existsSync(splatPath)) {
    installSplatMap(splatPngToRgba(await decodePng(fs.readFileSync(splatPath))));
  }
}
